"use client";

import { usePaginatedQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../../../convex/_generated/api";
import { livelinessLabels, type Liveliness } from "@/lib/gogo";
import { dateLabel, LoadingPanel } from "../../appreciation/shared";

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

/** Every change to Gogo's memory, teachers and channels, newest first, with who made it. */
export function GogoAudit({ pageSize = 25 }: { pageSize?: number }) {
  const log = usePaginatedQuery(api.gogo.auditLog, {}, { initialNumItems: pageSize });
  if (log.status === "LoadingFirstPage") return <LoadingPanel label="Memuat riwayat Gogo…" />;
  return <>
    <p className="dash-gogo-lead">Riwayat menyimpan apa yang diubah dan oleh siapa, bukan isi ingatannya: yang tampil adalah isinya sekarang, selama ingatannya masih ada. Fakta yang dipelajari dari obrolan tidak mencatat siapa yang mengatakannya. Riwayat disimpan setahun.</p>
    {!log.results.length ? <div className="app-empty"><h2>Belum ada perubahan.</h2><p>Setiap perubahan dari dashboard, dari Discord, atau yang dipelajari Gogo tercatat di sini.</p></div> : <>
      <ul className="dash-member-activity dash-access-log">{log.results.map((entry) => <li key={entry._id}>
        <div><span><strong>{auditActor(entry)}</strong> {auditSentence(entry)}</span><span className="app-small">{dateLabel(entry.at)}</span></div>
      </li>)}</ul>
      {log.status === "CanLoadMore" && <button type="button" className="button button-quiet app-load-more" onClick={() => log.loadMore(pageSize)}>Muat riwayat lainnya</button>}
      {log.status === "LoadingMore" && <p role="status">Memuat riwayat…</p>}
    </>}
  </>;
}
