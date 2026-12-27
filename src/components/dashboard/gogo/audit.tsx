"use client";

import { usePaginatedQuery } from "@/lib/backend/hooks";
import type { FunctionReturnType } from "convex/server";
import { api } from "@/lib/backend/api";
import { elysia } from "@/lib/backend/config";
import { useDmAudit, type DmAuditEntry } from "@/lib/backend/gogo-dms";
import { readableError } from "@/lib/draft-session";
import { auditAreaLabels, auditAreas, livelinessLabels, type AuditArea, type Liveliness } from "@/lib/gogo";
import type { ListSpec } from "@/lib/list-params";
import { dateLabel, LoadingPanel } from "../../appreciation/shared";
import { ListEmpty, useListParams } from "../list-tools";
import { Select } from "../../select";
import { can, useDashboardViewer } from "../viewer";

type Entry = FunctionReturnType<typeof api.gogo.auditLog>["page"][number];
type AuditEntry = Pick<Entry, "via" | "action" | "target" | "detail" | "subject" | "actor" | "discord">;

const fieldLabels: Record<string, string> = { kind: "jenis", text: "isi", topic: "topik", source: "sumber", teacherId: "pengajar", triggers: "kata pemicu", pinned: "sematan" };

/** Who made a change: an account on the page, someone in Discord, or Gogo itself. Learned facts name no one. */
export function auditActor(entry: Pick<AuditEntry, "via" | "actor" | "discord">) {
  if (entry.via === "dashboard") return entry.actor ?? "Akun yang sudah dihapus";
  if (entry.via === "discord") return entry.discord ? `${entry.discord.name ?? `ID Discord ${entry.discord.id}`} di Discord` : "Administrator di Discord";
  return entry.via === "chat" ? "Gogo, dari obrolan" : "Gogo";
}

/** One channel setting from the log's detail, such as `liveliness=lively`, in words. */
function channelChange(part: string) {
  const [field, value] = part.split("=");
  if (field === "configured") return "pengaturan situs mulai berlaku";
  if (field === "reads") return value === "on" ? "dibaca" : "tidak dibaca";
  if (field === "chimes") return value === "on" ? "ikut nimbrung" : "tidak ikut nimbrung";
  if (field === "liveliness") return `keramaian ${livelinessLabels[value as Liveliness]?.toLowerCase() ?? value}`;
  if (field === "paused") return value === "off" ? "jeda dilepas" : value === "on" ? "dijeda sampai dilanjutkan" : `dijeda sampai ${dateLabel(Number(value))}`;
  return part;
}

/** What changed, in a sentence after the actor. A fact's text shows only while the fact exists; the log never kept it. */
export function auditSentence(entry: AuditEntry) {
  // The log keeps which fact, not its text: the text shown is the fact's now, and a fact deleted since has none.
  const now = entry.subject ? ` (isi sekarang: "${entry.subject}")` : " yang kini sudah dihapus";
  const [kind, flag] = (entry.detail ?? "").split(",");
  const noun = kind === "rule" ? "aturan" : kind === "fact" ? "fakta" : "ingatan";
  switch (entry.action) {
    case "factAdded": return `${entry.via === "chat" ? "mempelajari" : "menambahkan"} ${noun}${flag === "pinned" ? " yang disematkan" : ""}${now}`;
    case "factEdited": return `mengubah ${(entry.detail ?? "").split(",").filter(Boolean).map((field) => fieldLabels[field] ?? field).join(", ") || "isi"} sebuah ingatan${now}`;
    case "factPinned": return `menyematkan sebuah ingatan${now}`;
    case "factUnpinned": return `melepas sematan sebuah ingatan${now}`;
    case "factDeleted":
      if (entry.detail === "expired") return "melupakan sebuah ingatan yang 90 hari tidak dipakai";
      if (entry.detail === "full") return "melupakan sebuah ingatan dari member untuk memberi ruang";
      return "menghapus sebuah ingatan";
    case "teacherAllowed": return `mengizinkan ${entry.subject ?? `ID Discord ${entry.target}`} mengajari Gogo`;
    case "teacherRemoved": return `menghapus ${entry.subject ?? `ID Discord ${entry.target}`} dari pengajar${entry.detail === "left" ? " karena keluar dari server" : ""}`;
    case "channelChanged": return `mengubah #${entry.subject ?? entry.target}: ${(entry.detail ?? "").split(",").filter(Boolean).map(channelChange).join(", ")}`;
    case "channelsReset": return "mengembalikan pilihan channel ke CHAT_CHANNEL_IDS";
    case "imported": {
      const counts = Object.fromEntries((entry.detail ?? "").split(",").map((part) => part.split("=")));
      return `mengimpor ${counts.facts ?? 0} ingatan dan ${counts.teachers ?? 0} pengajar yang sudah dimilikinya`;
    }
  }
}

// The area lives in the URL (#685): `?area=`.
const listSpec: ListSpec<{ area: AuditArea | "dms" }> = { area: [...auditAreas, "dms"] };
const areaOptions = auditAreas.map((value) => ({ value, label: value === "all" ? "Semua bagian" : auditAreaLabels[value] }));
const emptyAreas: Record<AuditArea, string> = {
  all: "Setiap perubahan dari dashboard, dari Discord, atau yang dipelajari Gogo tercatat di sini.",
  memory: "Fakta dan aturan yang ditambah, diubah, disematkan, dihapus, atau dipelajari Gogo tercatat di sini.",
  teachers: "Pengajar yang diizinkan atau dihapus, di dashboard atau di Discord, tercatat di sini.",
  channels: "Perubahan pengaturan channel tercatat di sini.",
};

/** What someone did with a DM, in a sentence after their name; never what was in it (#929). */
export function dmSentence({ action, person }: Pick<DmAuditEntry, "action" | "person">) {
  const who = person.name ?? `ID Discord ${person.discordId}`;
  switch (action) {
    case "opened": return `membuka DM dengan ${who}`;
    case "started": return `memulai DM dengan ${who} sebagai Gogo`;
    case "replied": return `membalas DM ${who} sebagai Gogo`;
    case "takenOver": return `mengambil alih DM dengan ${who} dari Gogo`;
    case "handedBack": return `mengembalikan DM dengan ${who} ke Gogo`;
    case "deleted": return `menghapus DM dengan ${who} dari situs`;
  }
}

function DmAudit() {
  const log = useDmAudit();
  if (!log.entries) return log.isError ? <ListEmpty title="Riwayat DM tidak bisa dimuat.">{readableError(log.error)}</ListEmpty> : <LoadingPanel label="Memuat riwayat DM…" />;
  if (!log.entries.length) return <ListEmpty title="Belum ada DM yang dibuka.">Siapa yang membuka, memulai, membalas, mengambil alih, mengembalikan, atau menghapus DM tercatat di sini.</ListEmpty>;
  return <>
    <ul className="dash-member-activity dash-access-log">{log.entries.map((entry) => <li key={entry.id}>
      <div><span><strong>{entry.actor ?? "Akun yang sudah dihapus"}</strong> {dmSentence(entry)}</span><span className="app-small">{dateLabel(entry.at)}</span></div>
    </li>)}</ul>
    {log.hasNextPage && <button type="button" className="button button-quiet app-load-more" disabled={log.isFetchingNextPage} onClick={() => void log.fetchNextPage()}>{log.isFetchingNextPage ? "Memuat…" : "Muat riwayat lainnya"}</button>}
  </>;
}

/** Every change to Gogo's memory, teachers and channels, newest first, with who made it, by area. */
export function GogoAudit({ pageSize = 25 }: { pageSize?: number }) {
  const list = useListParams(listSpec);
  const viewer = useDashboardViewer();
  // DMs have a log of their own, for those who may read them (#929); it isn't part of "Semua bagian".
  const dms = elysia && can(viewer, "gogo.dms");
  const picked = list.state.filters.area, area = picked === "dms" ? "all" : picked, showDms = dms && picked === "dms";
  const log = usePaginatedQuery(api.gogo.auditLog, showDms ? "skip" : { area }, { initialNumItems: pageSize });
  return <>
    <p className="dash-gogo-lead">Riwayat menyimpan apa yang diubah dan oleh siapa, bukan isi ingatannya: yang tampil adalah isinya sekarang, selama ingatannya masih ada. Fakta yang dipelajari dari obrolan tidak mencatat siapa yang mengatakannya. Riwayat disimpan setahun.</p>
    {/* A select rather than a second row of tabs, whose names would repeat the page's own tabs above. */}
    <div className="dash-toolbar"><Select variant="inline" id="gogo-audit-area" label="Perubahan di" value={showDms ? "dms" : area} onChange={(value) => list.filter("area", value)} options={dms ? [...areaOptions, { value: "dms" as const, label: "DM" }] : areaOptions} /></div>
    {showDms ? <DmAudit /> : log.status === "LoadingFirstPage" ? <LoadingPanel label="Memuat riwayat Gogo…" />
      : !log.results.length ? <ListEmpty title={area === "all" ? "Belum ada perubahan." : `Belum ada perubahan di ${auditAreaLabels[area]}.`}>{emptyAreas[area]}</ListEmpty> : <>
      <ul className="dash-member-activity dash-access-log">{log.results.map((entry) => <li key={entry._id}>
        <div><span><strong>{auditActor(entry)}</strong> {auditSentence(entry)}</span><span className="app-small">{dateLabel(entry.at)}</span></div>
      </li>)}</ul>
      {log.status === "CanLoadMore" && <button type="button" className="button button-quiet app-load-more" onClick={() => log.loadMore(pageSize)}>Muat riwayat lainnya</button>}
      {log.status === "LoadingMore" && <p role="status">Memuat riwayat…</p>}
    </>}
  </>;
}
