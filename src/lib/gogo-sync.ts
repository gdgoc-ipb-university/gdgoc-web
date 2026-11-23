import { factSources, isSnowflake, type FactSource } from "./gogo";

/**
 * The bodies Gogo's sync API accepts (docs/GOGO.md), parsed field by field into exactly what the mutations apply, or
 * the first field that's wrong. A whole request is refused for a wrong shape; a fact that fails `checkFact` is refused
 * on its own later, so one bad fact doesn't stop the rest.
 */

export type Parsed<T> = { ok: true; value: T } | { ok: false; message: string };

class Wrong extends Error {}
const wrong = (path: string, what: string): never => { throw new Wrong(`${path} ${what}`); };

export function parsing<T>(read: () => T): Parsed<T> {
  try { return { ok: true, value: read() }; } catch (error) {
    if (error instanceof Wrong) return { ok: false, message: error.message };
    throw error;
  }
}

export function record(value: unknown, path: string) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) wrong(path, "must be an object");
  return value as Record<string, unknown>;
}
export function list(value: unknown, path: string, max: number) {
  if (!Array.isArray(value)) wrong(path, "must be an array");
  if ((value as unknown[]).length > max) wrong(path, `holds at most ${max}`);
  return value as unknown[];
}
export function text(value: unknown, path: string, max: number) {
  if (typeof value !== "string") wrong(path, "must be a string");
  if ((value as string).length > max) wrong(path, `is longer than ${max} characters`);
  return value as string;
}
export function whole(value: unknown, path: string, max = Number.MAX_SAFE_INTEGER) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0 || value > max) wrong(path, `must be a whole number from 0 to ${max}`);
  return value as number;
}
export function flag(value: unknown, path: string) {
  if (typeof value !== "boolean") wrong(path, "must be true or false");
  return value as boolean;
}
export function choice<T extends string>(value: unknown, path: string, options: readonly T[]) {
  if (typeof value !== "string" || !options.includes(value as T)) wrong(path, `must be one of ${options.join(", ")}`);
  return value as T;
}
export function snowflake(value: unknown, path: string) {
  if (typeof value !== "string" || !isSnowflake(value)) wrong(path, "must be a Discord id");
  return value as string;
}
export function snowflakeOrNull(value: unknown, path: string) {
  return value === null ? null : snowflake(value, path);
}

/** A fact as the bot sends it. Its content is checked later by `checkFact`; only the shape is checked here. */
export type FactBody = { text: string; topic: string; source: FactSource; teacherId: string | null; triggers: string[]; pinned: boolean };
export type DatedFactBody = FactBody & { createdAt: number; lastUsedAt: number };

function fact(value: unknown, path: string): FactBody {
  const body = record(value, path);
  const teacherId = body.teacherId === null ? null : text(body.teacherId, `${path}.teacherId`, 32);
  return {
    text: text(body.text, `${path}.text`, 2_000), topic: text(body.topic, `${path}.topic`, 200), source: choice(body.source, `${path}.source`, factSources),
    teacherId, triggers: list(body.triggers, `${path}.triggers`, 32).map((trigger, index) => text(trigger, `${path}.triggers[${index}]`, 200)),
    pinned: flag(body.pinned, `${path}.pinned`),
  };
}
export function datedFact(value: unknown, path: string): DatedFactBody {
  const body = record(value, path);
  return { ...fact(body, path), createdAt: whole(body.createdAt, `${path}.createdAt`), lastUsedAt: whole(body.lastUsedAt, `${path}.lastUsedAt`) };
}

/** A UUID-like ref the bot made for a fact it created. */
export function ref(value: unknown, path: string) {
  if (typeof value !== "string" || !/^[A-Za-z0-9-]{8,64}$/.test(value)) wrong(path, "must be the fact's ref, 8 to 64 letters, digits or hyphens");
  return value as string;
}
const factId = (value: unknown, path: string) => text(value, path, 64);

export const byKinds = ["chat", "gogo", "staff", "teacher"] as const;
/** Who caused a change in Discord: a staff member or teacher by id; the chat and the bot itself never name anyone. */
export type By = { kind: (typeof byKinds)[number]; discordId: string | null };
function by(value: unknown, path: string): By {
  const body = record(value, path);
  const kind = choice(body.kind, `${path}.kind`, byKinds);
  if (kind === "chat" || kind === "gogo") {
    if (body.discordId !== null) wrong(`${path}.discordId`, `must be null for ${kind}`);
    return { kind, discordId: null };
  }
  return { kind, discordId: snowflake(body.discordId, `${path}.discordId`) };
}

export const deleteReasons = ["removed", "expired", "full"] as const;
export type FactChange =
  | { op: "create"; ref: string; fact: DatedFactBody; by: By }
  | { op: "update"; id: string; baseVersion: number; fact: FactBody; by: By }
  | { op: "delete"; id: string; baseVersion: number; reason: (typeof deleteReasons)[number]; by: By }
  | { op: "touch"; id: string; lastUsedAt: number };

/** `POST facts`: at most 100 changes, in order. */
export function parseFactPush(body: unknown): Parsed<FactChange[]> {
  return parsing(() => list(record(body, "body").changes, "changes", 100).map((value, index): FactChange => {
    const path = `changes[${index}]`, change = record(value, path);
    const op = choice(change.op, `${path}.op`, ["create", "update", "delete", "touch"] as const);
    if (op === "create") return { op, ref: ref(change.ref, `${path}.ref`), fact: datedFact(change.fact, `${path}.fact`), by: by(change.by, `${path}.by`) };
    const id = factId(change.id, `${path}.id`);
    if (op === "touch") return { op, id, lastUsedAt: whole(change.lastUsedAt, `${path}.lastUsedAt`) };
    const baseVersion = whole(change.baseVersion, `${path}.baseVersion`);
    if (op === "update") return { op, id, baseVersion, fact: fact(change.fact, `${path}.fact`), by: by(change.by, `${path}.by`) };
    return { op, id, baseVersion, reason: choice(change.reason, `${path}.reason`, deleteReasons), by: by(change.by, `${path}.by`) };
  }));
}

export type TeacherChange = { op: "allow"; discordId: string; name: string | null; by: string } | { op: "remove"; discordId: string; by: string };

/** `POST teachers`: at most 50 changes, in order; `by` is the Administrator. */
export function parseTeacherPush(body: unknown): Parsed<TeacherChange[]> {
  return parsing(() => list(record(body, "body").changes, "changes", 50).map((value, index): TeacherChange => {
    const path = `changes[${index}]`, change = record(value, path);
    const op = choice(change.op, `${path}.op`, ["allow", "remove"] as const);
    const discordId = snowflake(change.discordId, `${path}.discordId`), admin = snowflake(change.by, `${path}.by`);
    if (op === "remove") return { op, discordId, by: admin };
    const name = change.name === undefined || change.name === null ? null : text(change.name, `${path}.name`, 100).trim() || null;
    return { op, discordId, name, by: admin };
  }));
}
