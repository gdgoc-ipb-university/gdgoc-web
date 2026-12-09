/// <reference types="vite/client" />
/**
 * Read-only while viewing as someone (#803, ADR 0024). Every public mutation and action must come from the builders in
 * `functions.ts`, and each one is called here as an owner viewing a member's account, with arguments made from its own
 * validator, and must be refused before its handler runs. Only `viewAs.stop` may write during a view, and the downloads
 * in `fileOpens` may open a file (#810).
 */
import { convexTest } from "convex-test";
import betterAuthTest from "@convex-dev/better-auth/test";
import { anyApi } from "convex/server";
import { readdirSync, readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, components, internal } from "./_generated/api";
import schema from "./schema";
import { withSeededRoles } from "./roles.testing";
import { fileOpens } from "../src/lib/view-as";

const modules = import.meta.glob("./**/*.ts");
const sources = readdirSync(__dirname).filter((file) => /^[^.]+\.ts$/.test(file)).map((file) => ({ file, text: readFileSync(`${__dirname}/${file}`, "utf8") }));
const READ_ONLY = /Hanya baca/;
const opens: string[] = fileOpens.map((name) => name.replace(":", "."));

type Validator = { type: string; value?: unknown; tableName?: string; keys?: unknown };
type Field = { fieldType: Validator; optional: boolean };

/** A value its validator accepts: the first branch of a union, an empty list, and an ID of the right table. */
function sample(validator: Validator): unknown {
  switch (validator.type) {
    case "object": return Object.fromEntries(Object.entries(validator.value as Record<string, Field>).filter(([, field]) => !field.optional).map(([key, field]) => [key, sample(field.fieldType)]));
    case "union": return sample((validator.value as Validator[])[0]);
    case "literal": return validator.value;
    case "id": return `1${validator.tableName}`;
    case "string": return "x";
    case "number": case "float64": return 1;
    case "int64": case "bigint": return BigInt(1);
    case "boolean": return false;
    case "array": return [];
    case "record": return {};
    case "null": case "any": return null;
    case "bytes": return new ArrayBuffer(0);
    default: throw new Error(`No sample for a ${validator.type} validator`);
  }
}

type Registered = { isPublic?: boolean; isMutation?: boolean; isAction?: boolean; exportArgs?: () => string };

/** Every public mutation and action, as "module.name" with arguments its validator accepts. */
async function publicWrites() {
  const found: [string, unknown, "mutation" | "action"][] = [];
  for (const { file } of sources) {
    const loaded = (await modules[`./${file}`]()) as Record<string, Registered>;
    for (const [name, value] of Object.entries(loaded)) {
      if (!value?.isPublic || !(value.isMutation || value.isAction)) continue;
      found.push([`${file.slice(0, -3)}.${name}`, sample(JSON.parse(value.exportArgs!())), value.isAction ? "action" : "mutation"]);
    }
  }
  return found;
}

function setup() { const t = convexTest(schema, modules); betterAuthTest.register(t); return withSeededRoles(t); }
type Test = ReturnType<typeof setup>;

async function account(t: Test, email: string, name: string) {
  const user = await t.mutation(components.betterAuth.adapter.create, { input: { model: "user", data: { name, email, emailVerified: true, createdAt: Date.now(), updatedAt: Date.now() } } });
  const session = await t.mutation(components.betterAuth.adapter.create, { input: { model: "session", data: { userId: user._id, token: crypto.randomUUID(), expiresAt: Date.now() + 3600000, createdAt: Date.now(), updatedAt: Date.now() } } });
  await t.run((ctx) => ctx.db.insert("memberProfiles", { ownerId: user._id, fullName: name, campus: "IPB University", studyProgram: "Ilmu Komputer", nextStep: 4, revision: 4, updatedAt: Date.now(), memberType: "member", completedAt: Date.now() }));
  return Object.assign(t.withIdentity({ subject: user._id, sessionId: session._id, email }), { id: user._id as string });
}

beforeEach(() => vi.stubEnv("APPRECIATION_ADMIN_EMAILS", "owner@example.com"));
afterEach(() => vi.unstubAllEnvs());

describe("the builders every public write comes from (#803)", () => {
  it("are the guarded ones from functions.ts in every module", () => {
    const builders = (text: string) => [...text.matchAll(/import \{([^}]*)\} from "\.\/_generated\/server"/g)].flatMap((match) => match[1].split(",").map((name) => name.trim()));
    const raw = sources.filter(({ file, text }) => file !== "functions.ts" && builders(text).some((name) => name === "mutation" || name === "action"));
    expect(raw.map(({ file }) => file), "import mutation and action from ./functions").toEqual([]);
  });

  it("leave Convex's own builders to ending a view and opening a file, and nothing else", () => {
    const uses = (builder: string) => sources.flatMap(({ file, text }) => [...text.matchAll(new RegExp(`^export const (\\w+) = ${builder}\\(`, "gm"))].map((match) => `${file.slice(0, -3)}.${match[1]}`));
    expect(uses("endViewMutation")).toEqual(["viewAs.stop"]);
    expect(uses("fileOpenAction").sort()).toEqual([...opens].sort());
    // Only those downloads' access mutations may resolve a view inside a mutation (#810).
    expect(sources.filter(({ text }) => text.includes("{ opening: true }")).map(({ file }) => file)).toEqual(["leagueDocuments.ts", "leagueUploads.ts", "leagueWithdrawals.ts"]);
  });

  it("find every public write, actions included", async () => {
    const names = (await publicWrites()).map(([name]) => name);
    expect(names.length).toBeGreaterThan(90);
    expect(names).toEqual(expect.arrayContaining(["leaguePayments.pay", "leagueUploads.request", "leagueDocuments.download", "photos.set", "members.saveStep", "roles.assign", "viewAs.start", "viewAs.stop"]));
  });
});

describe("while viewing as someone (#803)", () => {
  async function viewing() {
    const t = setup();
    const owner = await account(t, "owner@example.com", "Aldio");
    const member = await account(t, "member@example.com", "Rania Putri");
    await owner.mutation(api.viewAs.start, { target: { kind: "user", ownerId: member.id }, reason: "Tiket #12: pembayaran gagal" });
    return { t, owner, member };
  }

  it("refuses every public mutation and action but ending the view and opening a file", async () => {
    const writes = (await publicWrites()).filter(([name]) => name !== "viewAs.stop" && !opens.includes(name));
    const { owner } = await viewing();
    const passed: string[] = [];
    for (const [name, args, kind] of writes) {
      const [module, fn] = name.split(".");
      const ref = anyApi[module][fn];
      const call = kind === "action" ? owner.action(ref, args as never) : owner.mutation(ref, args as never);
      const outcome = await call.then(() => "resolved", (error: Error) => error.message);
      if (!READ_ONLY.test(outcome)) passed.push(`${name}: ${outcome}`);
    }
    expect(passed).toEqual([]);
  });

  it("refuses an internal mutation an action calls with the caller's identity", async () => {
    const { owner } = await viewing();
    await expect(owner.mutation(internal.leagueUploads.claim, { field: "x", name: "x", type: "x", size: 1 })).rejects.toThrow(READ_ONLY);
  });

  it("lets the member, and the viewer's other sessions, write as usual", async () => {
    const { t, owner, member } = await viewing();
    await expect(member.mutation(api.cards.ensure, {})).resolves.not.toThrow();
    const elsewhere = t.withIdentity({ subject: owner.id, sessionId: "another-session", email: "owner@example.com" });
    await expect(elsewhere.mutation(api.cohorts.claimMine, {})).resolves.not.toThrow();
  });

  it("writes again once the view ends", async () => {
    const { owner } = await viewing();
    await expect(owner.mutation(api.cards.ensure, {})).rejects.toThrow(READ_ONLY);
    await owner.mutation(api.viewAs.stop, {});
    await expect(owner.mutation(api.cards.ensure, {})).resolves.not.toThrow();
  });
});
