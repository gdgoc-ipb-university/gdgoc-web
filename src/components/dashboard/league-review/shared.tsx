"use client";

import { useSyncExternalStore } from "react";
import { reviewStateLabels, type ReviewState } from "@/lib/league-review";
import type { DocumentReview } from "@/lib/league-document";

// What the team list and a team's page share (#681): the badges, the paths, and the way back to the list as it was left.

/** The badge colour of each state; "missing" and "again" both ask the team to act. */
const tones: Record<ReviewState, string> = { waiting: "submitted", again: "revision", missing: "missing", accepted: "done", withdrawn: "closed" };
export function ReviewStateBadge({ state, label = reviewStateLabels[state] }: { state: ReviewState; label?: string }) {
  return <span className="app-status dash-status" data-status={tones[state]}>{label}</span>;
}
/** One document's badge: where it stands, or that it is not uploaded yet. */
export const documentTone: Record<DocumentReview | "missing", string> = { waiting: "submitted", again: "revision", accepted: "done", missing: "missing" };

export const reviewListPath = "/dashboard/tech-league/dokumen";
export const reviewTeamPath = (code: string) => `${reviewListPath}/${encodeURIComponent(code)}`;

// The list's query string, kept for the tab, so "Semua tim" on a team's page returns to the same tab, search and page.
const LIST_KEY = "dashboard:dokumen:list";
export function rememberReviewList(query: string) { try { sessionStorage.setItem(LIST_KEY, query); } catch { /* storage blocked: back to the plain list */ } }
const readList = () => { try { return sessionStorage.getItem(LIST_KEY) ?? ""; } catch { return ""; } };
const noStore = () => () => {};
export function useReviewListHref() { return `${reviewListPath}${useSyncExternalStore(noStore, readList, () => "")}`; }

export function ReviewersOnly() {
  return <div className="app-empty"><h1>Khusus pemeriksa dokumen Tech League.</h1><p>Halaman ini dibuka untuk admin dan anggota yang ditunjuk pemilik sebagai pemeriksa dokumen.</p></div>;
}
