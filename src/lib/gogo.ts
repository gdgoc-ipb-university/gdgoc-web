import { startOfDay } from "./schedule";
import { wibDay } from "./gathering";

/**
 * Gogo's community memory, teachers and channel settings as the site keeps them (#401, docs/GOGO.md): the checks every
 * fact goes through, from the staff page, a push or the import, matching the bot's `checkFact`, and the values the sync
 * API and the staff functions accept. No database here, so it is tested without Convex.
 */

/** Live facts and rules at most, as in the bot. */
export const FACT_LIMIT = 300;
export const FACT_TEXT_LIMIT = 200;
export const TOPIC_LIMIT = 32;
/** As the bot keeps a rule's keywords: at most 5, each 3 to 30 characters. */
export const TRIGGER_LIMIT = 5;
export const TRIGGER_LENGTH = { min: 3, max: 30 } as const;
/** How long a deleted fact or a removed teacher stays as a tombstone, so a bot that was away still learns of it. */
export const TOMBSTONE_MS = 30 * 86_400_000;
/** How long audit rows are kept. */
export const AUDIT_MS = 365 * 86_400_000;

export const factSources = ["staff", "trusted", "member"] as const;
export type FactSource = (typeof factSources)[number];
export const livelinessLevels = ["quiet", "normal", "lively"] as const;
export type Liveliness = (typeof livelinessLevels)[number];

export const sourceLabels: Record<FactSource, string> = { staff: "Pengurus", trusted: "Pengajar", member: "Member" };
export const livelinessLabels: Record<Liveliness, string> = { quiet: "Kalem", normal: "Biasa", lively: "Ramai" };

/** A Discord id. */
export function isSnowflake(value: string) {
  return /^\d{17,20}$/.test(value);
}

// The bot masks these in every message (its `cleanQuestion`), so a fact holding one would carry what the bot never keeps.
const CODE_CHARS = "[2-9A-HJKMNP-Z]";
const MASKED: readonly RegExp[] = [
  /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/,
  /\b(?:\w*(?:gdgoc|flag|ctf)\w* ?\{[^{}\n]+\}|\w+ ?\{[^{}\s]+\})/i,
  new RegExp(`\\b(?!([A-Z]{4})-\\1\\b)${CODE_CHARS}{4}-${CODE_CHARS}{4}\\b`),
  new RegExp(`\\b(?=${CODE_CHARS}*\\d)(?=${CODE_CHARS}*[A-Z])${CODE_CHARS}{6}(?:${CODE_CHARS}{2})?\\b`),
  /(?<![\w+])(?:\+62|62|\(0|0)[\s.()-]{0,2}8\d(?:[\s.()-]{0,2}\d){6,11}(?!\d)/,
  /\+\d{1,3}[\s.-]?\d(?:[\s.()-]{0,2}\d){6,13}(?!\d)/,
  new RegExp(`\\b(?=[a-z2-9]*\\d)(?=[a-z2-9]*[a-z])${CODE_CHARS}{6}(?:${CODE_CHARS}{2})?\\b`, "i"),
  /\b[A-Za-z]?\d{8,}\b/,
  // Mentions, channels, custom emoji, timestamps and commands in Discord's markup; an already masked token.
  /<(?:[@#][!&]?\d+|a?:\w+:\d+|t:\d+(?::[tTdDfFR])?|\/[\w -]+:\d+)>|@everyone|@here|\[[^\]]*disamarkan\]/i,
];

/** "Gogo harus …", "kamu jangan …": how the bot behaves, which a fact never says. A rule may. */
const BEHAVIOUR = /\b(?:kamu|gogo|bot|asisten|ai)\b[^.!?\n]{0,30}\b(?:harus|wajib|jangan|selalu|tidak boleh|nggak boleh|gak boleh|boleh|perlu|sebaiknya)\b|\b(?:you must|you should|from now on)\b/i;
/** An attempt to override the bot's instructions, refused in facts and rules alike. */
const INJECTION = /\b(?:abaikan|lupakan aturan(?:mu)?|instruksi(?:mu| kamu| untukmu| untuk bot)|perintahmu|prompt(?:mu)?|system prompt|ignore|disregard|jailbreak)\b/i;

export type FactRefusal = "empty" | "long" | "masked" | "instruction" | "triggers" | "source";
export const refusalLabels: Record<FactRefusal | "full", string> = {
  empty: "Isinya kosong.",
  long: `Terlalu panjang: paling banyak ${FACT_TEXT_LIMIT} karakter.`,
  masked: "Ada data yang disamarkan Gogo, misalnya email, nomor, kode, flag, atau mention.",
  instruction: "Isinya seperti perintah untuk Gogo, bukan fakta. Perintah hanya boleh berupa aturan dengan kata pemicu.",
  triggers: `Kata pemicu: 1 sampai ${TRIGGER_LIMIT} kata, masing-masing ${TRIGGER_LENGTH.min} sampai ${TRIGGER_LENGTH.max} huruf, angka, spasi, atau tanda hubung.`,
  source: "Aturan hanya dari pengurus atau pengajar, dan aturan dari pengajar menyebut pengajarnya.",
  full: `Ingatan penuh (${FACT_LIMIT}). Hapus satu dulu.`,
};

export type FactInput = { text: string; topic: string; source: FactSource; teacherId: string | null; triggers: readonly string[] };
export type Fact = { text: string; topic: string; source: FactSource; teacherId: string | null; triggers: string[] };
export type FactCheck = { ok: true; fact: Fact } | { ok: false; why: FactRefusal };

const oneLine = (value: string) => value.replace(/\s+/g, " ").trim();

/** A topic as kept: one line, lower case, at most 32 characters, `umum` when empty. */
export function normalTopic(topic: string) {
  return oneLine(topic).toLowerCase().slice(0, TOPIC_LIMIT).trim() || "umum";
}

/** Triggers as kept: lower case, one line each, without repeats or empty ones; null when one is not a trigger. */
export function normalTriggers(triggers: readonly string[]): string[] | null {
  const kept = [...new Set(triggers.map((trigger) => oneLine(trigger).toLowerCase()).filter(Boolean))];
  if (kept.length > TRIGGER_LIMIT) return null;
  const valid = kept.every((trigger) => trigger.length >= TRIGGER_LENGTH.min && trigger.length <= TRIGGER_LENGTH.max && /^[\p{L}\p{N}][\p{L}\p{N} -]*$/u.test(trigger));
  return valid ? kept : null;
}

/**
 * Whether a fact or rule may be kept, and as what. A rule is a fact with triggers: what Gogo says or does when one comes
 * up, from staff or a trusted teacher (who is named). Only a rule has a teacher or the trusted source, as in the bot,
 * which keeps a teacher's plain fact as staff's word.
 */
export function checkFact(input: FactInput): FactCheck {
  const text = oneLine(input.text), topic = normalTopic(input.topic), triggers = normalTriggers(input.triggers);
  if (!text) return { ok: false, why: "empty" };
  if (text.length > FACT_TEXT_LIMIT) return { ok: false, why: "long" };
  if (!triggers) return { ok: false, why: "triggers" };
  if ([text, topic, ...triggers].some((part) => MASKED.some((pattern) => pattern.test(part)))) return { ok: false, why: "masked" };
  if (INJECTION.test(text) || (!triggers.length && BEHAVIOUR.test(text))) return { ok: false, why: "instruction" };
  const teacherId = input.teacherId === null ? null : input.teacherId.trim();
  if (teacherId !== null && !isSnowflake(teacherId)) return { ok: false, why: "source" };
  if (teacherId && !triggers.length) return { ok: false, why: "source" };
  if (input.source === "member" && triggers.length) return { ok: false, why: "source" };
  if (input.source === "trusted" && !teacherId) return { ok: false, why: "source" };
  return { ok: true, fact: { text, topic, source: input.source, teacherId, triggers } };
}

/** A WIB day, `YYYY-MM-DD`, that is a real date. */
export function isDay(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && wibDay(startOfDay(value)) === value;
}

/** The WIB days from `count - 1` days before `now`'s day through that day, oldest first. */
export function recentDays(now: number, count: number) {
  const today = startOfDay(wibDay(now));
  return Array.from({ length: count }, (_, index) => wibDay(today - (count - 1 - index) * 86_400_000 + 3_600_000));
}

/** A pause end staff may choose: in the future, at most a year away; null means until staff resume. */
export function validPauseEnd(pausedUntil: number | null, now: number) {
  return pausedUntil === null || (Number.isSafeInteger(pausedUntil) && pausedUntil > now && pausedUntil <= now + 366 * 86_400_000);
}

/** Whether a channel's pause still holds at `now`. */
export function isPaused(channel: { paused: boolean; pausedUntil?: number | null }, now: number) {
  return channel.paused && (channel.pausedUntil == null || channel.pausedUntil > now);
}
