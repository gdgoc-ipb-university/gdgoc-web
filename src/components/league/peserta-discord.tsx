"use client";

import { useState } from "react";
import { discordJoinLabels, discordLinkedDate } from "gdgoc-api/packages/shared/src/lib/discord";
import { mainHref } from "gdgoc-api/packages/shared/src/lib/league";
import { Feedback, joinLine, serverLink, useDiscord } from "@/components/discord-link";
import { PixelIcon } from "@/components/pixel-icons";

/**
 * "Discord" on Dashboard Peserta's Status Tim (#630): the same link, server join, "Coba lagi", "Buka server" and
 * "Putuskan" as Profil (`useDiscord`), for any participant, member or not. While unlinked it nudges toward the
 * category's channels; once the site gives the Tech League roles (`leagueRoles`), the linked state says which
 * category's channels are open. "Putuskan" asks once more in place, since the league pages carry no dialog.
 */
export function PesertaDiscord({ trackName }: { trackName: string | null }) {
  const { state, notice, error, busy, connect, connectLabel, unlink, retry } = useDiscord();
  const [confirm, setConfirm] = useState(false);
  const link = state?.link ?? null;
  // A notice that follows the join status already says what the "Server" row's line would (#261).
  const told = !error && notice?.live;
  // Signed out in another tab: the shell sends the page to Daftar.
  if (state === null) return null;
  const channels = !state?.leagueRoles ? null : !trackName ? "Kanal cabang lomba terbuka setelah kamu bergabung ke tim."
    : link?.joinStatus === "joined" ? `Kanal ${trackName} sudah terbuka untukmu di server.` : `Kanal ${trackName} terbuka begitu kamu masuk server.`;
  return <section className="app-panel league-peserta-discord" aria-labelledby="peserta-discord-title" aria-busy={state === undefined}>
    <h2 id="peserta-discord-title"><span className="league-peserta-discord-mark" aria-hidden="true"><PixelIcon name="discord" size={20} /></span>Discord</h2>
    <p>Server Discord GDGoC IPB punya kanal pengumuman dan diskusi untuk tiap cabang lomba Tech League, yang hanya bisa dibuka pesertanya.</p>
    <Feedback notice={notice} error={error} />
    {state === undefined ? <p className="field-hint" role="status">Memuat Discord…</p>
      : link ? <>
        <dl className="league-peserta-discord-facts">
          <div><dt>Akun Discord</dt><dd>{link.username ?? "Menunggu nama dari Discord…"}</dd></div>
          <div><dt>Terhubung</dt><dd>{discordLinkedDate(link.linkedAt)}</dd></div>
          <div><dt>Server</dt><dd><span className="league-peserta-discord-status" data-status={link.joinStatus}>{discordJoinLabels[link.joinStatus]}</span>{link.joinStatus !== "joined" && !told && <span>{joinLine(link)}</span>}</dd></div>
        </dl>
        {channels && <p>{channels}</p>}
        {confirm ? <div className="league-peserta-discord-confirm" role="group" aria-labelledby="peserta-discord-confirm">
          <p id="peserta-discord-confirm">Putuskan Discord? Kamu tetap di server sampai keluar sendiri, tapi kanal cabang lomba tertutup lagi. Kamu bisa menghubungkannya lagi kapan saja.</p>
          <div className="league-actions">
            <button type="button" className="button" disabled={busy !== null} onClick={async () => { if (await unlink()) setConfirm(false); }}>{busy === "unlink" ? "Memutus…" : "Ya, putuskan"}</button>
            <button type="button" className="button button-quiet" disabled={busy !== null} onClick={() => setConfirm(false)}>Batal</button>
          </div>
        </div> : <div className="league-actions">
          {link.joinStatus === "joined" && state.serverUrl && serverLink(state.serverUrl, "button")}
          {link.joinStatus === "failed" && <button type="button" className="button" disabled={busy !== null} onClick={() => void retry()}>{busy === "retry" ? "Mencoba…" : "Coba lagi"}</button>}
          <button type="button" className="button button-quiet" disabled={busy !== null} onClick={() => setConfirm(true)}>Putuskan</button>
        </div>}
      </>
      : !state.configured ? <p className="app-notice" role="status">Discord belum disiapkan panitia. Bagian ini aktif begitu servernya siap.</p>
      : <>
        <p className="league-peserta-discord-nudge"><strong>Hubungkan Discord supaya kamu masuk kanal cabang lombamu.</strong> Kamu juga langsung ditambahkan ke server.</p>
        <div className="league-actions">
          <button type="button" data-write className="button" disabled={busy !== null} onClick={() => void connect()}><PixelIcon name="discord" size={18} />{connectLabel}</button>
        </div>
        <p className="field-hint">Kami hanya meminta nama akun Discord-mu dan izin menambahkanmu ke server, tanpa email. Rinciannya ada di <a href={mainHref("/privasi")}>Kebijakan Privasi</a>.</p>
      </>}
  </section>;
}
