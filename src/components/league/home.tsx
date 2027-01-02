"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useMutation } from "@/lib/backend/hooks";
import { api, type Answer } from "@/lib/backend/api";
import { useNow } from "@/components/dashboard/shared";
import { Arrow } from "@/components/icons";
import { readableError } from "@/lib/draft-session";
import { leagueHref, mainHref } from "gdgoc-api/packages/shared/src/lib/league";
import { documentsWindow } from "gdgoc-api/packages/shared/src/lib/league-document";
import { guidebookFor } from "gdgoc-api/packages/shared/src/lib/league-guidebook";
import { amountDue, testAmount } from "gdgoc-api/packages/shared/src/lib/league-payment";
import { withdrawnLabel } from "gdgoc-api/packages/shared/src/lib/league-withdrawal";
import { pesertaHref } from "@/lib/league-peserta";
import { paymentReady } from "gdgoc-api/packages/shared/src/lib/league-registration";
import { submissionOpensAt, submissionWindow } from "gdgoc-api/packages/shared/src/lib/league-submission";
import { leagueTeamSize, priceLabel, registrationLabels, registrationState } from "gdgoc-api/packages/shared/src/lib/league-team";
import { countdownLabel, deviceLabel, endOfDay, wibLabel, wibTimeLabel } from "gdgoc-api/packages/shared/src/lib/league-time";
import { dayLabel, opensAtTime, startOfDay } from "gdgoc-api/packages/shared/src/lib/schedule";
import { teamRegistrationClosed, techLeague, techLeagueFees, waveAt, waveBreakAt, waveBreakMessage, waveOf, type teamRegistrationState } from "gdgoc-api/packages/shared/src/lib/tech-league";
import { PixelIcon } from "../pixel-icons";
import { leagueArt, type LeagueArt } from "@/lib/league-art";
import { LeagueLinkRow } from "./links";
import { amountLabel, LeaguePaid, LeaguePayment } from "./payment";
import { gogoMoods, PesertaArt, type GogoMood } from "./peserta-art";
import { ParticipantProfileForm } from "./profile";
import { LeagueTeamArea } from "./team";
import { LeagueWaveEnds } from "./wave-break";

type Mine = Extract<Answer<typeof api.league.mine>, { eligible: true }>;
type Team = NonNullable<Mine["team"]>;
type Forming = ReturnType<typeof teamRegistrationState>;
type StepKey = "profil" | "tim" | "pendaftaran" | "dokumen" | "karya";
/** The one next action (PRD 8.5): its step, what to do, and the moment it opens or is due. */
export type Next = { step: StepKey; title: string; text: string; at?: number; opens?: boolean; action?: string };

const paymentOpens = startOfDay(techLeagueFees.payment.opensAt);
const registrationCloses = endOfDay(techLeague.registration.closesAt);
/** The Pendaftaran section of Dashboard Peserta, where the step itself is. */
const pendaftaranHref = leagueHref("/peserta/pendaftaran");

/** Each step's standing and the next action, from the server's data read on this browser's clock. Dashboard Peserta's
 * rail shows the same next action, so the two never disagree. */
export function teamHome(mine: Mine, forming: Forming, now: number) {
  const team = mine.team;
  const verification = team && "verification" in team.works ? team.works.verification : null;
  const missing = team?.members.filter((member) => !member.profile).map((member) => member.name) ?? [];
  const ready = Boolean(team && team.members.length >= leagueTeamSize.min && !missing.length);
  const registration = team ? registrationState(team, now) : "none";
  const wave = waveAt(now, mine.openEarly);
  const canPay = paymentReady(mine.paymentConfigured, now, mine.paymentTest);
  let next: Next;
  if (!team && mine.removal) {
    // A captain removed them (#672): who, from which team and when, then forming or joining another while teams still form.
    const { teamName, captainName, at } = mine.removal;
    const who = `${captainName}, kapten ${teamName}, mengeluarkanmu dari tim ${wibLabel(at)}. Dokumen pendaftaranmu di tim itu ikut terhapus.`;
    next = forming === "closed" ? { step: "tim", title: `Kamu dikeluarkan dari ${teamName}`, text: `${who} Pendaftaran tim sudah ditutup, jadi kamu tidak bisa bergabung ke tim lain musim ini.` }
      : { step: "tim", title: `Kamu dikeluarkan dari ${teamName}`, text: `${who} Kamu masih bisa membentuk tim baru atau bergabung ke tim lain dengan kode undangan dari kaptennya.`, at: registrationCloses, action: "Bentuk tim" };
  } else if (!team) {
    next = forming === "upcoming" ? { step: "tim", title: "Bentuk tim mulai 7 Desember", text: "Formulir tim dan kotak kode undangan dibuka di sini. Sambil menunggu, ajak calon anggota timmu melengkapi profil peserta.", at: opensAtTime(techLeague.registration), opens: true }
      : forming === "open" ? { step: "tim", title: "Bentuk tim atau gabung ke tim", text: "Buat tim sebagai kapten, atau masukkan kode undangan dari kaptenmu.", at: registrationCloses, action: "Bentuk tim" }
        : { step: "tim", title: "Pendaftaran tim sudah ditutup", text: teamRegistrationClosed.closed };
  } else if (!ready) {
    next = team.members.length < leagueTeamSize.min
      ? { step: "tim", title: team.captain ? "Ajak anggota timmu" : "Tunggu anggota lain bergabung", text: `Tim perlu minimal ${leagueTeamSize.min} orang untuk mendaftar.${team.captain ? " Bagikan kode atau tautan undangan di langkah Tim." : " Kaptenmu bisa membagikan kode undangan."}`, at: registrationCloses }
      : { step: "tim", title: "Tunggu profil anggota timmu", text: `${missing.join(", ")} belum melengkapi profil peserta. Tim bisa didaftarkan setelah semua profil lengkap.`, at: registrationCloses };
  } else if (registration === "none" || registration === "lapsed") {
    // In the break between waves (#825) Daftar waits for the next one, counted down; everything else carries on.
    const gap = wave ? null : waveBreakAt(now);
    const price = gap && `${priceLabel(gap.wave.price)} per tim${gap.wave.price === null ? "" : ", belum termasuk biaya layanan pembayaran"}`;
    next = gap ? { step: "pendaftaran", opens: true, at: gap.opensAt,
      ...(team.captain ? { title: `Daftarkan timmu mulai ${wibTimeLabel(gap.opensAt, now)}`, text: `${gap.last.label} sudah ditutup. Daftar lalu mengunci ${gap.wave.label.toLowerCase()} dan harganya untuk timmu: ${price}.` }
        : { title: `Kaptenmu mendaftarkan tim mulai ${wibTimeLabel(gap.opensAt, now)}`, text: `${gap.last.label} sudah ditutup. Ingatkan kaptenmu menekan Daftar saat ${gap.wave.label.toLowerCase()} dibuka: ${price}.` }) }
      : !wave ? { step: "pendaftaran", title: "Pendaftaran sudah ditutup", text: teamRegistrationClosed.closed }
      : team.captain ? { step: "pendaftaran", title: registration === "lapsed" ? "Daftarkan timmu lagi" : "Daftarkan timmu", text: `Daftar mengunci ${wave.label.toLowerCase()} dan harganya untuk timmu. Pembayaran menyusul.`, at: endOfDay(wave.end), action: "Daftarkan tim" }
        : { step: "pendaftaran", title: "Kapten timmu yang mendaftarkan tim", text: `Timmu sudah siap. Ingatkan kaptenmu menekan Daftar sebelum ${wave.label.toLowerCase()} berakhir.`, at: endOfDay(wave.end) };
  } else if (registration === "pending" && team.lock) {
    const amount = amountDue(team.lock, mine.paymentTest) === null ? null : amountLabel(team.lock, mine.paymentTest);
    const at = team.lock.payBy;
    next = !canPay ? { step: "pendaftaran", title: "Bayar pendaftaran", at,
      text: `${now < paymentOpens ? `Pembayaran dibuka ${dayLabel(techLeagueFees.payment.opensAt)} di menu Pendaftaran.` : "Tombol bayar muncul di menu Pendaftaran begitu pembayaran dibuka."}${team.captain ? "" : " Kapten timmu yang membayar."}` }
      : amount === null ? { step: "pendaftaran", title: "Menunggu harga pendaftaran", at, text: "Panitia belum menetapkan harga gelombang timmu. Tombol bayar muncul di menu Pendaftaran begitu harganya diumumkan." }
        : team.captain ? { step: "pendaftaran", title: "Bayar pendaftaran", at, text: `Bayar biaya pendaftaran ${amount} dan biaya layanan pembayarannya dengan QRIS atau virtual account untuk menyelesaikan pendaftaran timmu.`, action: "Bayar pendaftaran" }
          : { step: "pendaftaran", title: "Kapten timmu yang membayar pendaftaran", at, text: `Ingatkan kaptenmu membayar biaya pendaftaran ${amount} dan biaya layanan pembayarannya sebelum batasnya. Status timmu berubah menjadi Terdaftar begitu pembayaran diterima.` };
  } else if (documentsWindow(now, mine.openEarly, mine.documentsClosesAt) === "open" && team.documents.missing + team.documents.again > 0) {
    // A paid team's documents come next (#520): "Diterima" needs them accepted, and "Kumpulkan" needs them uploaded.
    const { missing, again } = team.documents;
    const what = [missing ? `${missing} dokumen belum diunggah` : "", again ? `${again} dokumen diminta ulang panitia` : ""].filter(Boolean).join(" dan ");
    next = { step: "dokumen", title: again ? "Unggah ulang dokumen yang diminta" : "Lengkapi dokumen timmu", at: mine.documentsClosesAt, action: team.captain ? "Buka Dokumen" : "Lihat dokumen tim",
      text: `${what[0].toUpperCase()}${what.slice(1)}. ${team.captain ? "Unggah di menu Dokumen; karya baru bisa dikumpulkan setelah semua dokumen diunggah." : "Kapten timmu yang mengunggahnya di menu Dokumen."}` };
  } else {
    // Handing in opens on 21 December and closes at the works deadline, or as staging's switches move them (#180).
    const submissionClosesAt = mine.submissionsClosesAt;
    const works = submissionWindow(now, mine.submissionsOpenEarly, submissionClosesAt);
    const handIn = team.captain ? "Kumpulkan karya" : "Lihat karya tim";
    next = verification === "checking" ? { step: "karya", title: "Karya timmu sedang diperiksa", text: "Formulir sudah diterima. Hasil pemeriksaan akan muncul di menu Karya.", action: "Lihat karya tim" }
      : verification === "failed" ? { step: "karya", title: "Karya timmu tidak lolos pemeriksaan", text: `Lihat alasannya di menu Karya.${team.works.submittedAt !== null ? " Karya sebelumnya tetap berlaku." : ""}`, action: "Lihat karya tim" }
      : works === "upcoming" ? { step: "karya", title: "Timmu terdaftar", text: "Pengumpulan karya dibuka di menu Karya. Sambil menunggu, kerjakan karya timmu.", at: submissionOpensAt, opens: true }
      : team.trackLocked ? { step: "karya", title: "Karya timmu sudah terkumpul", text: works === "open" ? (team.captain ? "Kamu" : "Kapten timmu") + " masih bisa mengubahnya di menu Karya sampai batas waktu." : "Tanda terimanya ada di menu Karya.", ...(works === "open" ? { at: submissionClosesAt } : {}), action: "Lihat karya tim" }
        : works === "open" ? { step: "karya", title: "Kumpulkan karya timmu", text: team.captain ? "Isi tautan dan unggah berkas karya timmu di menu Karya, lalu tekan Kumpulkan." : "Kapten timmu yang mengumpulkan karya di menu Karya. Setelah terkumpul, kamu bisa melihatnya di sana.", at: submissionClosesAt, action: handIn }
          : { step: "karya", title: "Pengumpulan karya sudah ditutup", text: "Timmu tidak mengumpulkan karya sampai batas waktu." };
  }
  // Gogo beside the next step: something to do, done once paid, a closed door, or waiting on a day or a teammate.
  const mood: GogoMood = next.action ? "act" : registration === "paid" ? "done" : next.at ? "wait" : "problem";
  return { team, missing, ready, registration, wave, next, canPay, mood, verification };
}

/**
 * The team's steps in Dashboard Peserta (#459, #512, PRD 8.5), one section of its menu at a time. "status" is Status
 * Tim: "Langkah berikutnya" with the one action, its deadline in WIB and a countdown, then the Profil and Tim steps, a
 * line on where registration stands, one on the registration documents (#520; done once every member's are uploaded, with
 * the committee's review beside it) and one on the works (#180), the team's status ("Diterima" once it is paid and every
 * document is accepted), and the guidebook, rubric and helpdesk links once set (#460). "pendaftaran" is the
 * Pendaftaran step on its own page, where the next action leads when it is that step's. The step of the next action is
 * open; finished steps are one line that opens on request. Everything comes from `league.mine`, read on this browser's
 * clock each minute.
 */
export function LeagueTeamHome({ mine, forming, onInvite, section }: { mine: Mine; forming: Forming; onInvite: (code: string | null) => void; section: "status" | "pendaftaran" }) {
  const now = useNow();
  const [shown, setShown] = useState<StepKey | null>(null);
  const home = teamHome(mine, forming, now);
  const { team, next, registration } = home;
  const toggle = (step: StepKey) => () => setShown((current) => current === step ? null : step);
  // Uploading is enough for the Dokumen step (#520), as it is for "Kumpulkan"; only a "Minta ulang" opens it again.
  const documentsDone = Boolean(team && team.documents.submitted && !team.documents.again);
  const works = submissionWindow(now, mine.submissionsOpenEarly, mine.submissionsClosesAt);
  const lock = team?.lock;
  const registrationSummary = team?.paid ? `${lock ? `${waveOf(lock.wave).label} · ` : ""}${priceLabel(team.paid.amount)} · lunas ${wibLabel(team.paid.paidAt)}`
    : lock && registration !== "none" ? `${waveOf(lock.wave).label} · ${amountLabel(lock, mine.paymentTest)} · bayar sebelum ${wibLabel(lock.payBy)}`
      : !home.ready ? `Kapten mendaftarkan tim setelah tim berisi minimal ${leagueTeamSize.min} orang dan semua profil peserta lengkap.` : undefined;
  // The last hours of a wave (#825), for a team that has not registered yet, or whose lock lapsed unpaid.
  const lastDay = team && !team.withdrawnAt && (registration === "none" || registration === "lapsed")
    ? <LeagueWaveEnds renderedAt={now} {...(section === "status" && { href: pendaftaranHref, action: team.captain ? "Daftarkan tim" : "Lihat pendaftaran" })} /> : null;
  if (section === "pendaftaran") return <>{lastDay}<ol className="league-steps" aria-label="Langkah pendaftaran">
    <Step id="pendaftaran" index={3} title="Pendaftaran" done={registration === "paid"} open={next.step === "pendaftaran" || next.step === "karya" || registration === "paid"} status={registrationLabels[registration]} summary={registrationSummary}
      link={home.ready ? undefined : { href: leagueHref("/peserta"), label: "Buka Status Tim" }} art={registration === "paid" ? gogoMoods.done : home.ready ? undefined : leagueArt.objectTicket}>
      {team && <Registration team={team} registration={registration} wave={home.wave} canPay={home.canPay} test={mine.paymentTest} now={now} />}
    </Step>
  </ol></>;
  return <>
    {lastDay}
    {/* A withdrawn team has nothing left to do (#589); the line below says where it stands. */}
    {!team?.withdrawnAt && <NextStep next={next} now={now} mood={home.mood} />}
    {team && <p className="league-team-state">
      <span>Status tim</span> <strong className="app-status" data-status={team.withdrawnAt ? "revision" : team.accepted ? "published" : undefined}>{team.withdrawnAt ? withdrawnLabel : team.accepted ? "Diterima" : "Belum diterima"}</strong>{" "}
      <span>{team.withdrawnAt ? `Panitia mengonfirmasi pengunduran diri tim ${wibLabel(team.withdrawnAt)}.` : team.accepted ? "Pembayaran lunas dan semua dokumen anggota diterima panitia." : `Tim diterima setelah pembayarannya lunas dan ${team.documents.needed} dokumen anggota diterima panitia.`}</span>
    </p>}
    <ol className="league-steps" aria-label="Langkah tim">
      <Step id="profil" index={1} title="Profil" done open={shown === "profil"} onToggle={toggle("profil")} toggleLabel="Ubah profil"
        status="Lengkap" summary={`${mine.profile.fullName} · ${mine.profile.campus}`}>
        <ParticipantProfileForm initial={mine.profile} submitLabel="Simpan profil" onSaved={() => setShown(null)} onCancel={() => setShown(null)} />
      </Step>
      <Step id="tim" index={2} title="Tim" done={home.ready} open={next.step === "tim" || shown === "tim"} onToggle={next.step === "tim" ? undefined : toggle("tim")} toggleLabel="Lihat tim"
        status={home.ready ? "Lengkap" : team ? "Belum lengkap" : "Belum ada tim"}
        summary={team ? `${team.name} · ${team.trackName} · ${team.members.length} dari ${team.size.max} anggota${home.missing.length ? ` · ${home.missing.length} profil belum lengkap` : ""}` : forming === "upcoming" ? `Dibuka ${dayLabel(techLeague.registration.opensAt)}` : undefined}>
        <LeagueTeamArea invite={null} onInvite={onInvite} registration={forming} />
        {!team && forming !== "closed" && <FindTeammates />}
      </Step>
      <Step id="pendaftaran" index={3} title="Pendaftaran" done={registration === "paid"} open={false} status={registrationLabels[registration]} summary={registrationSummary}
        link={{ href: pendaftaranHref, label: "Buka Pendaftaran" }}>{null}</Step>
      {team && <Step id="dokumen" index={4} title="Dokumen" done={documentsDone} open={false} link={{ href: pesertaHref("dokumen"), label: "Buka Dokumen" }}
        status={!team.documents.submitted ? (registration === "paid" ? "Belum lengkap" : "Bayar dulu") : team.documents.again ? `Diminta ulang (${team.documents.again})` : team.documents.complete ? "Diterima" : "Terkumpul"}
        summary={[`${team.documents.needed - team.documents.missing} dari ${team.documents.needed} dokumen diunggah`, team.documents.accepted ? `${team.documents.accepted} diterima` : "",
          team.documents.waiting ? `${team.documents.waiting} menunggu pemeriksaan` : "", team.documents.again ? `${team.documents.again} diminta ulang` : ""].filter(Boolean).join(" · ")}>{null}</Step>}
      {team && <Step id="karya" index={5} title="Karya" done={team.works.submittedAt !== null} open={false} link={{ href: pesertaHref("karya"), label: "Buka Karya" }}
        status={home.verification === "checking" ? "Sedang diperiksa" : home.verification === "failed" ? "Pemeriksaan gagal" : team.works.submittedAt !== null ? "Terkumpul" : works === "upcoming" ? `Dibuka ${dayLabel(techLeague.submission.opensAt)}` : works === "closed" ? "Tidak terkumpul" : "Belum dikumpulkan"}
        summary={team.works.submittedAt !== null ? `Terkumpul${team.works.changed ? " · terakhir diubah" : ""} ${wibLabel(team.works.submittedAt)}` : home.verification !== "checking" && works === "open" ? `Kumpulkan sebelum ${wibLabel(mine.submissionsClosesAt)}` : undefined}>{null}</Step>}
    </ol>
    <LeagueLinkRow />
  </>;
}

/**
 * "Belum punya tim?" (#462, PRD 8.3, D8): for a participant without a team while teams can still form, the `#cari-tim`
 * channel on the chapter's Discord, where people find teammates themselves. Nothing until `cariTimUrl` is set.
 */
function FindTeammates() {
  if (!techLeague.cariTimUrl) return null;
  return <section className="app-panel league-find-team" aria-labelledby="league-find-team-title">
    <h2 id="league-find-team-title">Belum punya tim?</h2>
    <p>Cari rekan setim di #cari-tim, kanal forum di Discord GDGoC IPB. Tulis kategori yang kamu incar dan keahlianmu, atau balas tim yang masih mencari anggota. Panitia tidak mencarikan tim, jadi kamu yang memilih rekan setimmu.</p>
    <a className="button button-quiet" href={techLeague.cariTimUrl} target="_blank" rel="noreferrer">Buka #cari-tim <Arrow external /></a>
    <p className="league-find-team-note">Belum masuk server Discord GDGoC IPB? Tautan ini mengajakmu bergabung dulu.</p>
  </section>;
}

function NextStep({ next, now, mood }: { next: Next; now: number; mood: GogoMood }) {
  const countdown = next.at ? countdownLabel(next.at, now) : null;
  const device = next.at ? deviceLabel(next.at) : null;
  return <section className="app-panel league-next" aria-labelledby="league-next-title">
    <PesertaArt art={gogoMoods[mood]} />
    <p className="eyebrow">LANGKAH BERIKUTNYA</p>
    <h2 id="league-next-title">{next.title}</h2>
    <p>{next.text}</p>
    {next.at && <p className="league-deadline">
      <span>{next.opens ? "Dibuka" : "Sebelum"} <strong>{wibLabel(next.at)}</strong>{device && <> ({device})</>}</span>
      {countdown && <span className="league-countdown">{countdown}</span>}
    </p>}
    {next.action && (next.step === "pendaftaran" || next.step === "karya" || next.step === "dokumen" ? <Link className="button button-blue" href={next.step === "pendaftaran" ? pendaftaranHref : pesertaHref(next.step)}>{next.action} <Arrow /></Link>
      : <a className="button button-blue" href={`#league-step-${next.step}`}>{next.action} <Arrow /></a>)}
  </section>;
}

/** A step of the team: its standing in one line, and its body when open. `link` leads to the section that holds the step, and `art`
 * stands beside the step where it is the whole page. */
function Step({ id, index, title, status, summary, done = false, open, onToggle, toggleLabel, link, art, children }: {
  id: StepKey; index: number; title: string; status: string; summary?: string; done?: boolean; open: boolean; onToggle?: () => void; toggleLabel?: string; link?: { href: string; label: string }; art?: LeagueArt; children: ReactNode;
}) {
  return <li className="league-step" id={`league-step-${id}`} data-done={done} data-open={open}>
    {art && <PesertaArt art={art} />}
    <div className="league-step-head">
      <span className="league-step-number" aria-hidden="true">{done ? <PixelIcon name="check" size={14} /> : `0${index}`}</span>
      <h2 id={`league-step-${id}-title`}>{title}</h2>
      <span className="app-status" data-status={done ? "published" : open ? "revision" : undefined}>{status}</span>
      {onToggle && <button type="button" className="text-button" aria-expanded={open} aria-controls={`league-step-${id}-body`} onClick={onToggle}>{open ? "Tutup" : toggleLabel}</button>}
      {link && <Link className="text-button" href={link.href}>{link.label} <Arrow /></Link>}
    </div>
    {summary && <p className="league-step-summary">{summary}</p>}
    {open && <div className="league-step-body" id={`league-step-${id}-body`}>{children}</div>}
  </li>;
}

/**
 * The Pendaftaran step: "Daftar" for the captain, what is locked once registered, who acts for the team, and once
 * payment is ready (#461) the captain's payment, or "Terdaftar" for every member once paid.
 */
function Registration({ team, registration, wave, canPay, test, now }: {
  team: Team; registration: ReturnType<typeof registrationState>; wave: ReturnType<typeof waveAt>; canPay: boolean; test: boolean; now: number;
}) {
  const register = useMutation(api.league.register);
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (registration === "paid") return team.paid ? <LeaguePaid paid={team.paid} /> : <p>Timmu sudah terdaftar dan lunas.</p>;
  if (registration === "pending" && team.lock) {
    const amount = amountDue(team.lock, test);
    return <>
      {test && <p className="app-notice league-test-price">Mode uji pembayaran: situs uji ini selalu memakai biaya pendaftaran {priceLabel(testAmount)} untuk mencoba pembayaran, bukan harga gelombang timmu. Biaya layanan pembayaran tetap ditambahkan, seperti di situs utama.</p>}
      <dl className="league-team-facts">
        <div><dt>Gelombang</dt><dd>{waveOf(team.lock.wave).label}</dd></div>
        <div><dt>Biaya pendaftaran</dt><dd>{amountLabel(team.lock, test)}{amount !== null && <small>belum termasuk biaya layanan pembayaran</small>}</dd></div>
        <div><dt>Bayar sebelum</dt><dd>{wibLabel(team.lock.payBy)}{countdownLabel(team.lock.payBy, now) && <small>{countdownLabel(team.lock.payBy, now)}</small>}</dd></div>
      </dl>
      {canPay && team.captain ? <LeaguePayment lock={team.lock} now={now} test={test} />
        : canPay ? <p className="field-hint">Kapten timmu yang membayar pendaftaran. Halaman ini berubah menjadi Terdaftar untuk semua anggota begitu pembayaran diterima.</p>
          : <p className="field-hint">{amount === null ? "Harga gelombang ini diumumkan panitia dan tetap berlaku untuk timmu. " : ""}
            {now < paymentOpens ? `Pembayaran dibuka ${dayLabel(techLeagueFees.payment.opensAt)} di halaman ini.` : "Tombol bayar muncul di sini begitu pembayaran dibuka."}</p>}
    </>;
  }
  if (!wave) {
    // The break between waves (#825): Daftar comes back when the next wave opens.
    const gap = waveBreakAt(now);
    if (!gap) return <p>{teamRegistrationClosed.closed}</p>;
    const countdown = countdownLabel(gap.opensAt, now);
    return <div className="league-register">
      <p>{waveBreakMessage(gap)} {team.captain ? "Tombol Daftar muncul di sini saat itu." : "Setelah itu kapten timmu yang mendaftarkan tim."}</p>
      <p className="league-deadline"><span>Dibuka <strong>{wibLabel(gap.opensAt)}</strong></span>{countdown && <span className="league-countdown">{countdown}</span>}</p>
    </div>;
  }
  const lapsed = registration === "lapsed" && team.lock;
  const intro = lapsed ? <p className="app-notice" role="status">Batas bayar {wibLabel(team.lock!.payBy)} sudah lewat tanpa pembayaran, jadi gelombang lamanya tidak terkunci lagi.</p> : null;
  const book = guidebookFor(team.track);
  if (!team.captain) return <>{intro}<p>Kapten timmu yang mendaftarkan tim. Setelah kapten menekan Daftar, gelombang dan harganya terkunci untuk seluruh tim.</p></>;
  async function submit() {
    if (!accepted) { setError("Centang persetujuan di atas untuk mendaftar."); return; }
    setBusy(true); setError("");
    try { await register({ accepted }); } catch (cause) { setError(readableError(cause)); } finally { setBusy(false); }
  }
  return <form className="league-register" onSubmit={(event) => { event.preventDefault(); void submit(); }} noValidate>
    {intro}
    <p>Sekarang <strong>{wave.label}</strong>, sampai {wibLabel(endOfDay(wave.end))}. Biaya pendaftaran per tim: {priceLabel(wave.price)}{wave.price !== null && ", belum termasuk biaya layanan pembayaran"}. Daftar mengunci gelombang dan harga ini untuk timmu; batas bayarnya muncul setelah mendaftar.</p>
    <label className="league-consent">
      <input type="checkbox" checked={accepted} disabled={busy} onChange={(event) => { setAccepted(event.target.checked); setError(""); }} aria-describedby={error ? "league-register-error" : undefined} />
      {/* The team's category's guidebook joins once its link is set, so no one confirms reading what they cannot open. */}
      <span>Kami sudah membaca {book && <><a href={book} target="_blank" rel="noreferrer">guidebook {team.trackName}</a> dan </>}<a href={mainHref("/ketentuan")}>Syarat Penggunaan</a>.</span>
    </label>
    <button type="submit" className="button button-blue" disabled={busy}>{busy ? "Mendaftarkan…" : "Daftar"} <Arrow /></button>
    {error && <p className="field-error" id="league-register-error" role="alert">{error}</p>}
  </form>;
}
