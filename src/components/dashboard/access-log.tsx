"use client";

import Link from "next/link";
import { usePaginatedQuery } from "@/lib/backend/hooks";
import { api } from "@/lib/backend/api";
import { accessAreaLabels, accessAreas, accessSentence, type AccessArea } from "gdgoc-api/packages/shared/src/lib/access-log";
import { assignmentPath } from "gdgoc-api/packages/shared/src/lib/assignment";
import { programPath } from "gdgoc-api/packages/shared/src/lib/cohort";
import { LoadingPanel, dateLabel } from "../appreciation/shared";
import { can, useDashboardViewer } from "./viewer";
import type { ListSpec } from "gdgoc-api/packages/shared/src/lib/list-params";
import { ListEmpty, StateTabs, useListParams } from "./list-tools";
import { NoAccess } from "./no-access";
import { Breadcrumbs } from "./breadcrumbs";
import { reviewTeamPath } from "./league-review/shared";

const emptyAreas: Record<AccessArea, string | null> = {
  all: null,
  access: "Peran yang dibuat, diubah, diberikan atau dicabut, dan akses seperti peninjau, penilai tugas, atau penjaga pintu tercatat di sini.",
  members: "Status akun, peran komunitas, koreksi profil, foto, kartu anggota, dan buka-tutup oprec member tercatat di sini.",
  programs: "Peran dan status peserta program, email pendaftaran yang diperbaiki, dan mentor tercatat di sini.",
  league: "Tandai lunas lewat transfer, batas bayar yang diperpanjang, unduhan berkas dan CSV, serta keputusan dokumen dan pengunduran diri Tech League tercatat di sini.",
};

/**
 * Access changes, newest first: everyone's in one area, or one member's when `ownerId` is set. Holders of
 * `accessLog.view` only (the server checks too). A row links to its target where staff see them (#818): a member's page,
 * or for a Tech League participant who is not a member, their team's page; anyone else gets no link.
 */
export function AccessLogList({ ownerId, area = "all", pageSize = 25 }: { ownerId?: string; area?: AccessArea; pageSize?: number }) {
  const viewer = useDashboardViewer();
  const log = usePaginatedQuery(api.dashboard.accessLog, ownerId ? { ownerId } : { area }, { initialNumItems: pageSize });
  if (log.status === "LoadingFirstPage") return <LoadingPanel label="Memuat riwayat akses…" />;
  if (!log.results.length) return ownerId ? <p className="app-small">Belum ada perubahan akses untuk anggota ini.</p>
    : <ListEmpty title={area === "all" ? "Belum ada perubahan akses yang tercatat." : `Belum ada perubahan di ${accessAreaLabels[area]}.`}>{emptyAreas[area]}</ListEmpty>;
  return <>
    <ul className="dash-member-activity dash-access-log">{log.results.map((entry) => <li key={entry.id}>
      <div><span>{accessSentence(entry)}</span><span className="app-small">{dateLabel(entry.at)}</span></div>
      <span className="app-inline-badges">
        {entry.assignment?.title && <Link className="text-button" href={assignmentPath({ id: entry.assignment.id, slug: entry.assignment.slug })}>Tugas</Link>}
        {entry.cohort?.slug && <Link className="text-button" href={programPath(entry.cohort.slug)}>Program</Link>}
        {!ownerId && entry.targetMember && <Link className="text-button" href={`/dashboard/anggota/${encodeURIComponent(entry.targetId)}`}>Anggota</Link>}
        {!ownerId && entry.targetTeamCode && can(viewer, "league.documents.review") && <Link className="text-button" href={reviewTeamPath(entry.targetTeamCode)}>Tim</Link>}
      </span>
    </li>)}</ul>
    {log.status === "CanLoadMore" && <button className="button button-quiet app-load-more" onClick={() => log.loadMore(pageSize)}>Muat riwayat lainnya</button>}
    {log.status === "LoadingMore" && <p role="status">Memuat riwayat…</p>}
  </>;
}

// The area lives in the URL (#685): `?area=`.
const listSpec: ListSpec<{ area: AccessArea }> = { area: accessAreas };
const areaTabs = accessAreas.map((value) => ({ value, label: accessAreaLabels[value] }));

export function AccessLogPage() {
  const viewer = useDashboardViewer();
  const list = useListParams(listSpec);
  const { area } = list.state.filters;
  const back = <Breadcrumbs trail={[{ label: "Anggota", href: "/dashboard/anggota" }, { label: "Riwayat akses" }]} />;
  if (!can(viewer, "accessLog.view")) return <>{back}<NoAccess permission="accessLog.view" /></>;
  return <>
    {back}
    <div className="dash-intro"><h1>Riwayat akses.</h1>
      <p>Setiap perubahan peran dan izin, akun anggota, dan peserta program di dashboard, serta unduhan dan keputusan Tech League, beserta siapa yang melakukannya. Akun yang sudah dihapus tidak lagi bernama.</p></div>
    <StateTabs label="Bagian riwayat" tabs={areaTabs} value={area} onChange={(value) => list.filter("area", value)} />
    <AccessLogList area={area} />
  </>;
}
