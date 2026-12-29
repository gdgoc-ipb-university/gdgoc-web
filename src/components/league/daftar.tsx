"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { record } from "@/lib/visits";
import { useBackendAuth, useQuery } from "@/lib/backend/hooks";
import { api } from "@/lib/backend/api";
import { GoogleMark } from "@/components/appreciation/shared";
import { useNow } from "@/components/dashboard/shared";
import { Arrow } from "@/components/icons";
import { authClient } from "@/lib/auth-client";
import { leagueHref, mainHref } from "gdgoc-api/packages/shared/src/lib/league";
import { inviteParam, invitePath } from "gdgoc-api/packages/shared/src/lib/league-team";
import { endOfDay, wibLabel } from "gdgoc-api/packages/shared/src/lib/league-time";
import { opensAtTime } from "gdgoc-api/packages/shared/src/lib/schedule";
import { teamRegistrationClosed, teamRegistrationState, techLeague, techLeagueTwibbon } from "gdgoc-api/packages/shared/src/lib/tech-league";
import { useMinute } from "./clock";
import { LeagueCountdown } from "./countdown";
import { gogoMoods, PesertaArt, PesertaWaiting } from "./peserta-art";
import { ParticipantProfileForm } from "./profile";
import { SignOut } from "./sign-out";
import { LeagueTeamArea } from "./team";

/** Where Google returns after sign-in started here: this page, with the invite being opened, on the league host (#179). */
function returnUrl(invite: string | null) {
  return new URL(leagueHref(invite ? invitePath(encodeURIComponent(invite)) : "/daftar"), window.location.origin).toString();
}

/** The invite in this page's address as written, so a wrong or old code still opens the invite and says so (#192). */
function inviteInUrl() {
  return new URLSearchParams(window.location.search).get(inviteParam) || null;
}

/**
 * "Daftar" on the league, the entry to Dashboard Peserta (#512): a visitor signs in with Google, fills in the
 * participant profile here (#458), never member onboarding, and opens an invite, by link or code, which waits in the
 * address until the profile is saved (#183). A participant whose profile is complete and who has no invite open
 * continues to the dashboard, where the team forms and registers. The window is read on this browser's clock each
 * minute, so an invite can be accepted the minute registration opens without a reload; `league.opensEarly` only says whether the deployment
 * opens it early (staging). Until registration opens nobody signs in or fills in a profile here (Aldio, 7 December
 * 2026): the page says when it opens and counts down to it, with "Keluar" for anyone already signed in.
 */
export function LeagueRegistration() {
  const router = useRouter();
  const { isLoading, isAuthenticated } = useBackendAuth();
  const viewer = useQuery(api.auth.viewer, isAuthenticated ? {} : "skip");
  const mine = useQuery(api.league.mine, isAuthenticated ? {} : "skip");
  const early = useQuery(api.league.opensEarly, {});
  const now = useMinute(null);
  const registration = teamRegistrationState(useNow(), mine?.eligible === true && mine.openEarly);
  const opens = now === null || early === undefined ? null : teamRegistrationState(now, early) !== "upcoming";
  const [invite, setInvite] = useState<string | null>(null);
  useEffect(() => { const invite = inviteInUrl(); if (invite) requestAnimationFrame(() => setInvite(invite)); }, []);
  const participant = mine?.eligible === true;
  // The address is read as well as the state, which is set a frame after the first render.
  useEffect(() => { if (opens && participant && !invite && !inviteInUrl()) router.replace(leagueHref("/peserta")); }, [opens, participant, invite, router]);
  /** Opens or closes an invite and keeps the address in step, so a reload shows the same thing. */
  function openInvite(code: string | null) {
    setInvite(code);
    window.history.replaceState(null, "", code ? `?${inviteParam}=${encodeURIComponent(code)}` : window.location.pathname);
  }

  if (isLoading || opens === null || (isAuthenticated && (viewer === undefined || mine === undefined))) return <PesertaWaiting label="Menghubungkan akunmu…" />;
  if (!opens) return <RegistrationOpens signedIn={Boolean(viewer)} />;
  if (!viewer || !mine || (!mine.eligible && mine.reason === "signedOut")) return <SignIn invite={invite} />;
  const hello = <h1>Halo, {(mine.eligible ? mine.profile.fullName : viewer.name).split(/\s+/)[0]}.</h1>;
  if (!mine.eligible && mine.reason === "deactivated") return <>
    <header className="league-member"><p className="eyebrow">TECH LEAGUE 2026/27</p>{hello}</header>
    <div className="app-panel league-peserta-waiting" role="status"><PesertaArt art={gogoMoods.problem} /><span>Akun ini sedang dinonaktifkan, jadi belum bisa ikut Tech League. Hubungi admin GDGoC IPB.</span></div>
    <div className="league-actions"><SignOut /></div>
  </>;
  if (!mine.eligible) return <>
    <header className="league-member">
      <p className="eyebrow">TECH LEAGUE 2026/27</p>
      {hello}
      <p className="league-lead">{mine.teamName ? `Kamu sudah ada di ${mine.teamName}. Konfirmasi profil pesertamu untuk membuka Dashboard Peserta.`
        : mine.prefill.fromMember ? "Kami isi profil pesertamu dari profil member-mu. Periksa, lalu konfirmasi."
          : "Lengkapi profil pesertamu dulu, lalu bentuk tim atau bergabung dengan kode undangan dari kaptenmu."}</p>
    </header>
    <section className="app-panel league-profile" aria-labelledby="league-profile-title">
      <p className="eyebrow">PROFIL PESERTA</p>
      <h2 id="league-profile-title">Lengkapi profil peserta</h2>
      <p>Profil ini khusus Tech League dan tidak menjadikanmu member GDGoC IPB. Rekan setim melihat namamu; panitia melihat seluruh isinya.</p>
      <ParticipantProfileForm initial={mine.prefill.values} fromMember={mine.prefill.fromMember} submitLabel={mine.prefill.fromMember ? "Konfirmasi profil" : "Simpan profil"} />
    </section>
    <div className="league-actions"><a className="text-button" href={leagueHref("/jadwal")}>Lihat jadwal <Arrow /></a><SignOut /></div>
  </>;
  // With no invite open the participant is on the way to the dashboard.
  if (!invite) return <PesertaWaiting label="Membuka Dashboard Peserta…" />;
  return <>
    <header className="league-member">
      <p className="eyebrow">TECH LEAGUE 2026/27</p>
      {hello}
      <p className="league-lead">{registration === "open" ? "Bergabung dengan kode undangan dari kaptenmu, atau bentuk timmu sendiri di Dashboard Peserta." : teamRegistrationClosed[registration]}</p>
    </header>
    <LeagueTeamArea invite={invite} onInvite={openInvite} registration={registration} />
    <div className="league-actions">
      <a className="text-button" href={leagueHref("/peserta")}>Dashboard Peserta <Arrow /></a>
      <SignOut />
    </div>
  </>;
}

/** Daftar before registration opens: when it opens, the countdown to it, and the pages that are open already. */
function RegistrationOpens({ signedIn }: { signedIn: boolean }) {
  const opensAt = opensAtTime(techLeague.registration);
  return <section className="app-panel login-panel league-daftar-soon" aria-labelledby="league-soon-title">
    <p className="eyebrow">DAFTAR TECH LEAGUE</p>
    <h1 id="league-soon-title">Pendaftaran dibuka {wibLabel(opensAt)}.</h1>
    <p>Kembali ke halaman ini saat itu untuk masuk dengan Google dan mengisi profil peserta. Sambil menunggu, siapkan twibbon-mu dan baca jadwalnya.</p>
    <LeagueCountdown opensAt={opensAt} closesAt={endOfDay(techLeague.registration.closesAt)} />
    <div className="league-actions">
      <a className="text-button" href={leagueHref(techLeagueTwibbon.path)}>Buat twibbon <Arrow /></a>
      <a className="text-button" href={leagueHref("/jadwal")}>Lihat jadwal <Arrow /></a>
      {signedIn && <SignOut />}
    </div>
  </section>;
}

function SignIn({ invite }: { invite: string | null }) {
  const config = useQuery(api.auth.configuration, {});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("authError")) requestAnimationFrame(() => setError("Login belum selesai atau dibatalkan. Coba masuk lagi."));
  }, []);
  async function signIn() {
    setBusy(true); setError("");
    try {
      const here = returnUrl(invite);
      record("google_sign_in_start");
      const result = await authClient.signIn.social({ provider: "google", callbackURL: here, errorCallbackURL: `${here}${here.includes("?") ? "&" : "?"}authError=1` });
      if (result.error) { setError("Google login belum berhasil. Coba lagi dengan akun yang ingin kamu pakai."); setBusy(false); }
    } catch { setError("Belum bisa membuka Google login. Periksa koneksi dan coba lagi."); setBusy(false); }
  }
  return <section className="app-panel login-panel" aria-labelledby="league-login-title">
    <p className="eyebrow">DAFTAR TECH LEAGUE</p>
    <h1 id="league-login-title">{invite ? "Kamu diajak bergabung ke sebuah tim." : "Masuk untuk ikut Tech League."}</h1>
    <p>Tech League terbuka untuk siapa pun, member GDGoC IPB atau bukan. Masuk dengan akun Google, lalu lengkapi profil peserta singkat di halaman ini{invite ? " untuk membuka undangannya" : " sebelum membentuk atau bergabung ke tim"}.</p>
    <button className="google-button" onClick={signIn} disabled={busy || !config?.googleEnabled}><GoogleMark />{busy ? "Membuka Google…" : "Lanjutkan dengan Google"}<Arrow /></button>
    {config && !config.googleEnabled && <p className="app-notice" role="status">Login sedang disiapkan. Coba lagi nanti.</p>}
    {error && <p role="alert" className="field-error">{error}</p>}
    <p className="app-small">Kami memakai nama dan email Google untuk mengelola akunmu. <a href={mainHref("/privasi")}>Lihat penggunaan data</a> dan <a href={mainHref("/ketentuan")}>syarat penggunaan</a>.</p>
  </section>;
}
