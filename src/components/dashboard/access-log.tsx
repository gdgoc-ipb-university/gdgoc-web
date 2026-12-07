"use client";

import Link from "next/link";
import { usePaginatedQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { accessSentence } from "@/lib/access-log";
import { assignmentPath } from "@/lib/assignment";
import { programPath } from "@/lib/cohort";
import { LoadingPanel, dateLabel } from "../appreciation/shared";
import { PixelIcon } from "../pixel-icons";
import { can, useDashboardViewer } from "./viewer";
import { ListEmpty } from "./list-tools";
import { NoAccess } from "./no-access";

/** Access changes, newest first: everyone's, or one member's when `ownerId` is set. Owners only (the server checks too). */
export function AccessLogList({ ownerId, pageSize = 25 }: { ownerId?: string; pageSize?: number }) {
  const log = usePaginatedQuery(api.dashboard.accessLog, ownerId ? { ownerId } : {}, { initialNumItems: pageSize });
  if (log.status === "LoadingFirstPage") return <LoadingPanel label="Memuat riwayat akses…" />;
  if (!log.results.length) return ownerId ? <p className="app-small">Belum ada perubahan akses untuk anggota ini.</p>
    : <ListEmpty title="Belum ada perubahan akses yang tercatat." />;
  return <>
    <ul className="dash-member-activity dash-access-log">{log.results.map((entry) => <li key={entry._id}>
      <div><span>{accessSentence(entry)}</span><span className="app-small">{dateLabel(entry.at)}</span></div>
      <span className="app-inline-badges">
        {entry.assignment?.title && <Link className="text-button" href={assignmentPath({ _id: entry.assignment._id, slug: entry.assignment.slug })}>Tugas</Link>}
        {entry.cohort?.slug && <Link className="text-button" href={programPath(entry.cohort.slug)}>Program</Link>}
        {!ownerId && entry.targetId && entry.target && entry.change !== "deleted" && <Link className="text-button" href={`/dashboard/anggota/${encodeURIComponent(entry.targetId)}`}>Anggota</Link>}
      </span>
    </li>)}</ul>
    {log.status === "CanLoadMore" && <button className="button button-quiet app-load-more" onClick={() => log.loadMore(pageSize)}>Muat riwayat lainnya</button>}
    {log.status === "LoadingMore" && <p role="status">Memuat riwayat…</p>}
  </>;
}

export function AccessLogPage() {
  const viewer = useDashboardViewer();
  const back = <Link className="text-button app-back" href="/dashboard/anggota"><PixelIcon name="arrow-left" size={24} />Semua anggota</Link>;
  if (!can(viewer, "accessLog.view")) return <>{back}<NoAccess permission="accessLog.view" /></>;
  return <>
    {back}
    <div className="dash-intro"><p className="eyebrow">AKSES · ANGGOTA</p><h1>Riwayat akses.</h1>
      <p>Setiap perubahan peran admin, peninjau apresiasi, status akun, peran komunitas, penilai tugas, peserta program, koreksi profil oleh pengurus, penghapusan akun, dan buka-tutup oprec member di dashboard, beserta siapa yang mengubahnya. Akun yang sudah dihapus tidak lagi bernama.</p></div>
    <AccessLogList />
  </>;
}
