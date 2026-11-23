"use client";

import { usePaginatedQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../../../convex/_generated/api";
import { livelinessLabels, type Liveliness } from "@/lib/gogo";
import { dateLabel, LoadingPanel } from "../../appreciation/shared";

type Entry = FunctionReturnType<typeof api.gogo.auditLog>["page"][number];
type AuditEntry = Pick<Entry, "via" | "action" | "target" | "detail" | "subject" | "actor" | "discord">;

const fieldLabels: Record<string, string> = { text: "isi", topic: "topik", source: "sumber", teacherId: "pengajar", triggers: "kata pemicu", pinned: "sematan" };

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
  // A fact deleted since keeps no text, here or in the log.
  const fact = entry.subject ? `"${entry.subject}"` : "sebuah ingatan yang kini sudah dihapus";
  const removed = entry.subject ? fact : "sebuah ingatan";
  switch (entry.action) {
    case "factAdded": return entry.via === "chat" ? `mempelajari ${fact}` : `menambahkan ${entry.detail === "rule" ? "aturan" : "fakta"} ${fact}`;
    case "factEdited": return `mengubah ${(entry.detail ?? "").split(",").filter(Boolean).map((field) => fieldLabels[field] ?? field).join(", ") || "ingatan"} ${fact}`;
    case "factPinned": return `menyematkan ${fact}`;
    case "factUnpinned": return `melepas sematan ${fact}`;
    case "factDeleted":
      if (entry.detail === "expired") return `melupakan ${removed} yang 90 hari tidak dipakai`;
      if (entry.detail === "full") return `melupakan ${removed} untuk memberi ruang`;
      return `menghapus ${removed}`;
    case "teacherAllowed": return `mengizinkan ${entry.subject ?? `ID Discord ${entry.target}`} mengajari Gogo`;
    case "teacherRemoved": return `menghapus ${entry.subject ?? `ID Discord ${entry.target}`} dari pengajar`;
    case "channelChanged": return `mengubah #${entry.subject ?? entry.target}: ${(entry.detail ?? "").split(",").filter(Boolean).map(channelChange).join(", ")}`;
    case "channelsReset": return "mengembalikan pilihan channel ke CHAT_CHANNEL_IDS";
    case "imported": {
      const counts = Object.fromEntries((entry.detail ?? "").split(",").map((part) => part.split("=")));
      return `mengimpor ${counts.facts ?? 0} ingatan dan ${counts.teachers ?? 0} pengajar yang sudah dimilikinya`;
    }
  }
}

/** Every change to Gogo's memory, teachers and channels, newest first, with who made it. */
export function GogoAudit({ pageSize = 25 }: { pageSize?: number }) {
  const log = usePaginatedQuery(api.gogo.auditLog, {}, { initialNumItems: pageSize });
  if (log.status === "LoadingFirstPage") return <LoadingPanel label="Memuat riwayat Gogo…" />;
  return <>
    <p className="dash-gogo-lead">Riwayat menyimpan apa yang diubah dan oleh siapa, bukan isi ingatannya: isi tampil selama ingatannya masih ada. Fakta yang dipelajari dari obrolan tidak mencatat siapa yang mengatakannya. Riwayat disimpan setahun.</p>
    {!log.results.length ? <div className="app-empty"><h2>Belum ada perubahan.</h2><p>Setiap perubahan dari dashboard, dari Discord, atau yang dipelajari Gogo tercatat di sini.</p></div> : <>
      <ul className="dash-member-activity dash-access-log">{log.results.map((entry) => <li key={entry._id}>
        <div><span><strong>{auditActor(entry)}</strong> {auditSentence(entry)}</span><span className="app-small">{dateLabel(entry.at)}</span></div>
      </li>)}</ul>
      {log.status === "CanLoadMore" && <button type="button" className="button button-quiet app-load-more" onClick={() => log.loadMore(pageSize)}>Muat riwayat lainnya</button>}
      {log.status === "LoadingMore" && <p role="status">Memuat riwayat…</p>}
    </>}
  </>;
}
