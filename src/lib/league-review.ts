import { leagueDocuments, type DocumentReview } from "./league-document";

// Reviewing Tech League registration documents team by team (#681): where each team's documents stand, which list a
// team belongs in, and how the list is ordered. `convex/leagueDocuments.ts` builds the rows; the dashboard reads them.

/**
 * Where a team's documents stand for a reviewer, the most pressing first: something waits for a reviewer; a reviewer
 * asked again and the team has not uploaded a new file; files are missing; every document is accepted. A team the
 * committee confirmed as withdrawn (#589) needs no review and has a state of its own.
 */
export const reviewStates = ["waiting", "again", "missing", "accepted"] as const;
export type ReviewState = (typeof reviewStates)[number] | "withdrawn";

export const reviewStateLabels: Record<ReviewState, string> = {
  waiting: "Perlu diperiksa", again: "Diminta ulang", missing: "Belum lengkap", accepted: "Dokumen lengkap", withdrawn: "Mengundurkan diri",
};

/** One team's documents in numbers: every current member's three kinds, by review state. */
export type DocumentCounts = { needed: number; accepted: number; waiting: number; again: number; missing: number };

export function reviewStateOf(counts: DocumentCounts, withdrawn: boolean): ReviewState {
  if (withdrawn) return "withdrawn";
  if (counts.waiting) return "waiting";
  if (counts.again) return "again";
  if (counts.missing || !counts.needed) return "missing";
  return "accepted";
}

/** A stored document as the list needs it. */
export type StoredDocument = { teamId: string; ownerId: string; review: DocumentReview; at: number };

/**
 * Each team's counts from its current members and the season's stored documents, and since when its oldest waiting
 * document has waited. A document of someone no longer in the team does not count.
 */
export function countDocuments(members: readonly { teamId: string; ownerId: string }[], documents: readonly StoredDocument[]) {
  const kinds = leagueDocuments.kinds.length;
  const current = new Set(members.map((member) => `${member.teamId}:${member.ownerId}`));
  const teams = new Map<string, DocumentCounts & { waitingSince: number | null; lastUploadAt: number | null }>();
  const of = (teamId: string) => {
    let row = teams.get(teamId);
    if (!row) teams.set(teamId, row = { needed: 0, accepted: 0, waiting: 0, again: 0, missing: 0, waitingSince: null, lastUploadAt: null });
    return row;
  };
  for (const member of members) of(member.teamId).needed += kinds;
  for (const document of documents) {
    if (!current.has(`${document.teamId}:${document.ownerId}`)) continue;
    const row = of(document.teamId);
    row[document.review]++;
    row.lastUploadAt = Math.max(row.lastUploadAt ?? 0, document.at);
    if (document.review === "waiting") row.waitingSince = Math.min(row.waitingSince ?? Infinity, document.at);
  }
  for (const row of teams.values()) row.missing = Math.max(0, row.needed - row.accepted - row.waiting - row.again);
  return teams;
}

/** The list's order: what waits longest first; within a state without a wait, by team name. */
export function compareReviewRows(a: { name: string; waitingSince: number | null }, b: { name: string; waitingSince: number | null }) {
  if (a.waitingSince !== null || b.waitingSince !== null) return (a.waitingSince ?? Infinity) - (b.waitingSince ?? Infinity);
  return a.name.localeCompare(b.name, "id", { numeric: true });
}

/** Whether a team matches what a reviewer typed: its name, its code, or a member's name, ignoring case. */
export function matchesTeamSearch(term: string, team: { name: string; code: string }, memberNames: readonly string[] = []) {
  const needle = term.trim().toLowerCase();
  if (!needle) return true;
  return [team.name, team.code, ...memberNames].some((value) => value.toLowerCase().includes(needle));
}

/** The filter the list opens on, and the ones a reviewer can pick: a state, or every team. */
export const reviewFilters = [...reviewStates, "all"] as const;
export type ReviewFilter = (typeof reviewFilters)[number];
export const reviewFilterLabels: Record<ReviewFilter, string> = { ...reviewStateLabels, all: "Semua tim" };

/**
 * Reasons a reviewer can pick when asking for a document again, from what each kind's hint asks for
 * (`leagueDocuments.kinds`); the reviewer can still edit one before sending. The team reads it in Dokumen.
 */
export const presetReasons: Record<string, readonly string[]> = {
  pelajar: [
    "Foto atau pindaian tidak terbaca. Unggah ulang yang jelas dan tidak terpotong.",
    "Bukan kartu pelajar, KTM, atau surat keterangan aktif.",
    "Nama di dokumen tidak sama dengan nama anggota ini.",
  ],
  instagram: [
    "Tangkapan layar tidak menunjukkan akun ini mengikuti @gdgoc.ipb.",
    "Nama akun Instagram anggota tidak terlihat di tangkapan layar.",
  ],
  twibbon: [
    "Unggahan twibbon tidak terlihat di tangkapan layar.",
    "@gdgoc.ipb belum ditandai di unggahan twibbon.",
    "Twibbon yang dipakai bukan twibbon Tech League.",
  ],
};

/** How long something has waited, for the list: "baru saja", "12 menit", "3 jam", "2 hari". */
export function waitedLabel(since: number, now: number) {
  const minutes = Math.floor(Math.max(0, now - since) / 60_000);
  if (minutes < 1) return "baru saja";
  if (minutes < 60) return `${minutes} menit`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours} jam` : `${Math.floor(hours / 24)} hari`;
}
