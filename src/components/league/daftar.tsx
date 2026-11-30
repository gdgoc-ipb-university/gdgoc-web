"use client";

import { useEffect, useState } from "react";
import { useConvexAuth, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { GoogleMark, LoadingPanel } from "@/components/appreciation/shared";
import { useNow } from "@/components/dashboard/shared";
import { Arrow } from "@/components/icons";
import { authClient } from "@/lib/auth-client";
import { leagueHref, mainHref } from "@/lib/league";
import { inviteCodeFrom, inviteParam, invitePath } from "@/lib/league-team";
import { forgetNavViewer } from "@/lib/nav-viewer";
import { teamRegistrationClosed, teamRegistrationState } from "@/lib/tech-league";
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
 * "Daftar" on the league: a visitor signs in with Google, a new member goes through onboarding on the main site and comes
 * back here (to the invite they opened, if any), and a member forms or joins a team (#183) while team registration is
 * open (#455). The window is read on this browser's clock each minute, so the forms appear at 00:00 WIB without a
 * reload; `league.mine` only says whether the deployment opens it early (staging). Submissions arrive in #180.
 */
export function LeagueRegistration() {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const viewer = useQuery(api.auth.viewer, isAuthenticated ? {} : "skip");
  const profile = useQuery(api.members.profile, isAuthenticated ? {} : "skip");
  const mine = useQuery(api.league.mine, viewer ? {} : "skip");
  const registration = teamRegistrationState(useNow(), mine?.eligible === true && mine.openEarly);
  const [invite, setInvite] = useState<string | null>(null);
  useEffect(() => { const invite = inviteInUrl(); if (invite) requestAnimationFrame(() => setInvite(invite)); }, []);
  const needsOnboarding = Boolean(viewer && profile !== undefined && !profile?.completedAt);
  useEffect(() => {
    if (!needsOnboarding) return;
    const code = inviteCodeFrom(inviteInUrl());
    window.location.assign(mainHref(`/onboarding?next=league${code ? `&${inviteParam}=${code}` : ""}`));
  }, [needsOnboarding]);
  /** Opens or closes an invite and keeps the address in step, so a reload shows the same thing. */
  function openInvite(code: string | null) {
    setInvite(code);
    window.history.replaceState(null, "", code ? `?${inviteParam}=${encodeURIComponent(code)}` : window.location.pathname);
  }

  if (isLoading || (isAuthenticated && (viewer === undefined || profile === undefined))) return <LoadingPanel label="Menghubungkan akunmu…" />;
  if (!viewer) return <SignIn invite={invite} />;
  if (needsOnboarding) return <p className="app-panel" role="status">Mengajakmu kenalan singkat dulu…</p>;
  return <>
    <header className="league-member">
      <p className="eyebrow">TECH LEAGUE 2026/27</p>
      <h1>Halo, {viewer.name.split(/\s+/)[0]}.</h1>
      {mine !== undefined && <p className="league-lead">{registration === "open" ? "Bentuk timmu di sini, atau bergabung dengan kode undangan dari kaptenmu." : teamRegistrationClosed[registration]}{registration !== "closed" && " Pengumpulan karya segera dibuka di halaman ini."}</p>}
    </header>
    <LeagueTeamArea invite={invite} onInvite={openInvite} registration={registration} />
    <div className="league-actions">
      <a className="text-button" href={leagueHref("/")}>Lihat jadwal <Arrow /></a>
      <a className="text-button" href={mainHref("/dashboard")}>Buka dashboard <Arrow /></a>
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
    <h1 id="league-login-title">{invite ? "Kamu diajak bergabung ke sebuah tim." : "Masuk dulu sebagai member GDGoC IPB."}</h1>
    <p>Masuk dengan akun Google. Kalau ini pertama kalinya, kamu diajak kenalan singkat dulu sebagai member GDGoC IPB, lalu kembali ke sini{invite ? " untuk membuka undangannya" : " untuk membentuk atau bergabung ke tim"}.</p>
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
