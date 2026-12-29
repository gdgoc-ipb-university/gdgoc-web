"use client";

import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { leagueHref } from "gdgoc-api/packages/shared/src/lib/league";
import { forgetNavViewer } from "@/lib/nav-viewer";

/** Signing out here clears the shared cookies, so it signs out of the main site too. */
export function SignOut() {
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
