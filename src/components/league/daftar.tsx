"use client";

import { useEffect, useState } from "react";
import { useConvexAuth, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { GoogleMark, LoadingPanel } from "@/components/appreciation/shared";
import { useNow } from "@/components/dashboard/shared";
import { Arrow } from "@/components/icons";
import { authClient } from "@/lib/auth-client";
import { leagueHref, mainHref } from "@/lib/league";
import { inviteParam, invitePath } from "@/lib/league-team";
import { forgetNavViewer } from "@/lib/nav-viewer";
import { teamRegistrationClosed, teamRegistrationState } from "@/lib/tech-league";
import { LeagueTeamHome } from "./home";
import { ParticipantProfileForm } from "./profile";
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
 * "Daftar" on the league: a visitor signs in with Google, fills in the participant profile here (#458), never member
 * onboarding, and forms or joins a team (#183) while team registration is open (#455). The profile is open before
 * 7 December; an invite they opened, by link or code, waits in the address until the profile is saved. The window is
 * read on this browser's clock each minute, so the forms appear at 00:00 WIB without a reload; `league.mine` only says
 * whether the deployment opens it early (staging). Submissions arrive in #180.
 */
export function LeagueRegistration() {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const viewer = useQuery(api.auth.viewer, isAuthenticated ? {} : "skip");
  const mine = useQuery(api.league.mine, isAuthenticated ? {} : "skip");
  const registration = teamRegistrationState(useNow(), mine?.eligible === true && mine.openEarly);
  const [invite, setInvite] = useState<string | null>(null);
  useEffect(() => { const invite = inviteInUrl(); if (invite) requestAnimationFrame(() => setInvite(invite)); }, []);
  /** Opens or closes an invite and keeps the address in step, so a reload shows the same thing. */
  function openInvite(code: string | null) {
    setInvite(code);
    window.history.replaceState(null, "", code ? `?${inviteParam}=${encodeURIComponent(code)}` : window.location.pathname);
  }

  if (isLoading || (isAuthenticated && (viewer === undefined || mine === undefined))) return <LoadingPanel label="Menghubungkan akunmu…" />;
  if (!viewer || !mine || (!mine.eligible && mine.reason === "signedOut")) return <SignIn invite={invite} />;
  const hello = <h1>Halo, {(mine.eligible ? mine.profile.fullName : viewer.name).split(/\s+/)[0]}.</h1>;
  if (!mine.eligible && mine.reason === "deactivated") return <>
    <header className="league-member"><p className="eyebrow">TECH LEAGUE 2026/27</p>{hello}</header>
    <p className="app-panel" role="status">Akun ini sedang dinonaktifkan, jadi belum bisa ikut Tech League. Hubungi admin GDGoC IPB.</p>
    <div className="league-actions"><SignOut /></div>
  </>;
  if (!mine.eligible) return <>
    <header className="league-member">
      <p className="eyebrow">TECH LEAGUE 2026/27</p>
      {hello}
      <p className="league-lead">{mine.teamName ? `Kamu sudah ada di ${mine.teamName}. Konfirmasi profil pesertamu untuk membuka halaman tim.`
        : mine.prefill.fromMember ? "Kami isi profil pesertamu dari profil member-mu. Periksa, lalu konfirmasi."
          : "Lengkapi profil pesertamu dulu, lalu bentuk tim atau bergabung dengan kode undangan dari kaptenmu."}</p>
    </header>
    <section className="app-panel league-profile" aria-labelledby="league-profile-title">
      <p className="eyebrow">PROFIL PESERTA</p>
      <h2 id="league-profile-title">Lengkapi profil peserta</h2>
      <p>Profil ini khusus Tech League dan tidak menjadikanmu member GDGoC IPB. Rekan setim melihat namamu; panitia melihat seluruh isinya.</p>
      <ParticipantProfileForm initial={mine.prefill.values} fromMember={mine.prefill.fromMember} submitLabel={mine.prefill.fromMember ? "Konfirmasi profil" : "Simpan profil"} />
    </section>
    <div className="league-actions"><a className="text-button" href={leagueHref("/")}>Lihat jadwal <Arrow /></a><SignOut /></div>
  </>;
  return <>
    <header className="league-member">
      <p className="eyebrow">TECH LEAGUE 2026/27</p>
      {hello}
      <p className="league-lead">{invite ? registration === "open" ? "Bentuk timmu di sini, atau bergabung dengan kode undangan dari kaptenmu." : teamRegistrationClosed[registration]
        : "Halaman timmu selama Tech League: langkah berikutnya, tenggatnya, dan keadaan timmu selalu ada di sini."}</p>
    </header>
    {invite ? <LeagueTeamArea invite={invite} onInvite={openInvite} registration={registration} /> : <LeagueTeamHome mine={mine} forming={registration} onInvite={openInvite} />}
    <div className="league-actions">
      <a className="text-button" href={leagueHref("/")}>Lihat jadwal <Arrow /></a>
      {mine.member && <a className="text-button" href={mainHref("/dashboard")}>Buka dashboard <Arrow /></a>}
      <SignOut />
    </div>
  </>;
}

function SignIn({ invite }: { invite: string | null }) {
  const config = useQuery(api.auth.configuration);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("authError")) requestAnimationFrame(() => setError("Login belum selesai atau dibatalkan. Coba masuk lagi."));
  }, []);
  async function signIn() {
    setBusy(true); setError("");
    try {
      const here = returnUrl(invite);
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

/** Signing out here clears the shared cookies, so it signs out of the main site too. */
function SignOut() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function signOut() {
    setBusy(true); setError("");
    try { const result = await authClient.signOut(); if (result.error) throw result.error; forgetNavViewer(); window.location.assign(leagueHref("/")); }
    catch { setError("Belum bisa keluar. Periksa koneksi, lalu coba lagi."); setBusy(false); }
  }
  return <>
    <button type="button" className="text-button" onClick={() => void signOut()} disabled={busy}>{busy ? "Sebentar…" : "Keluar"}</button>
    {error && <p className="field-error" role="alert">{error}</p>}
  </>;
}
