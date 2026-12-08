"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { readableError } from "@/lib/draft-session";
import { leagueHref } from "@/lib/league";
import { defaultViewAsLength, reasonLimits, reasonProblem, viewAsLengths, type ViewAsLength } from "@/lib/view-as";
import { PixelIcon } from "../pixel-icons";
import { kindLabels, useViewAs } from "../view-as";
import { DashboardDialog, DialogContent, DialogFooter, useKeptResult } from "./data-table";
import { ListSearch } from "./list-tools";
import { can, useDashboardViewer } from "./viewer";

// Starting "Lihat sebagai" (#805, ADR 0024): from the sidebar, an account or a role picked here; from a member's page or
// a role's page, that one. Either way the last step names whom, says what a view is, and asks for the reason.

export type ViewTarget = { kind: "user"; ownerId: string } | { kind: "role"; roleId: Id<"roles"> | null };
type Choice = { target: ViewTarget; name: string; detail: string; refusal: string | null; account: boolean };

const userChoice = (row: { ownerId: string; name: string; email: string; kind: keyof typeof kindLabels; refusal: string | null }): Choice =>
  ({ target: { kind: "user", ownerId: row.ownerId }, name: row.name, detail: `${kindLabels[row.kind]} · ${row.email}`, refusal: row.refusal, account: true });
const roleChoice = (row: { roleId: Id<"roles"> | null; name: string; keys: number; refusal: string | null }): Choice =>
  ({ target: { kind: "role", roleId: row.roleId }, name: row.name, detail: row.roleId ? `Peran · ${row.keys} izin` : "Akunmu tanpa izin staf", refusal: row.refusal, account: false });

/** Whether this viewer may start a view: holds the key, and isn't viewing as someone already. */
export function useMayViewAs() {
  const viewer = useDashboardViewer();
  const view = useViewAs();
  return !view && can(viewer, "impersonate.view");
}

/** "Lihat sebagai" on a member's or a role's page; nothing for a viewer who can't start a view. */
export function ViewAsButton({ target, label = "Lihat sebagai" }: { target: ViewTarget; label?: string }) {
  const [open, setOpen] = useState(false);
  if (!useMayViewAs()) return null;
  return <>
    <button type="button" className="dash-tool-button" onClick={() => setOpen(true)}><PixelIcon name="eye" size={18} />{label}</button>
    <ViewAsDialog open={open} onClose={() => setOpen(false)} preset={target} />
  </>;
}

/** The picker, or with `preset`, straight to the reason for that account or role. */
export function ViewAsDialog({ open, onClose, preset }: { open: boolean; onClose: () => void; preset?: ViewTarget }) {
  const [busy, setBusy] = useState(false);
  return <DashboardDialog open={open} onClose={onClose} busy={busy} title="Lihat sebagai">
    {open && <Picker preset={preset} busy={busy} setBusy={setBusy} onClose={onClose} />}
  </DashboardDialog>;
}

function Picker({ preset, busy, setBusy, onClose }: { preset?: ViewTarget; busy: boolean; setBusy: (busy: boolean) => void; onClose: () => void }) {
  const [tab, setTab] = useState<ViewTarget["kind"]>(preset?.kind ?? "user");
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const [picked, setPicked] = useState<Choice | null>(null);
  useEffect(() => { const timer = setTimeout(() => setTerm(search.trim()), 250); return () => clearTimeout(timer); }, [search]);
  const presetUser = useQuery(api.viewAs.target, preset?.kind === "user" ? { ownerId: preset.ownerId } : "skip");
  const roles = useQuery(api.viewAs.roles, tab === "role" ? {} : "skip");
  const found = useKeptResult(useQuery(api.viewAs.targets, !preset && term.length >= 2 ? { search: term } : "skip"));

  if (preset) {
    const choice = preset.kind === "user" ? presetUser && userChoice(presetUser) : roles?.find((row) => row.roleId === preset.roleId);
    if (choice === undefined) return <DialogContent><p className="dash-dialog-body" role="status">Memuat…</p></DialogContent>;
    if (choice === null) return <DialogContent><p className="field-error" role="alert">Akun atau peran ini tidak ditemukan.</p></DialogContent>;
    return <Reason choice={"target" in choice ? choice : roleChoice(choice)} busy={busy} setBusy={setBusy} back={onClose} backLabel="Batal" />;
  }
  if (picked) return <Reason choice={picked} busy={busy} setBusy={setBusy} back={() => setPicked(null)} backLabel="Kembali" />;

  const rows = tab === "user" ? (term.length >= 2 ? found.data?.map(userChoice) : []) : roles?.map(roleChoice);
  const empty = tab === "role" ? "Belum ada peran." : term.length < 2
    ? "Ketik paling sedikit dua huruf nama, atau email lengkap untuk akun yang belum menyelesaikan perkenalan."
    : "Tidak ada anggota atau peserta dengan nama itu. Untuk akun yang belum punya profil, ketik email lengkapnya.";
  return <>
    <DialogContent>
      <div className="dash-tabs view-as-tabs" role="group" aria-label="Lihat sebagai">
        {(["user", "role"] as const).map((kind) => <button key={kind} type="button" className="dash-tab" aria-pressed={tab === kind} onClick={() => setTab(kind)}>{kind === "user" ? "Akun" : "Peran"}</button>)}
      </div>
      {tab === "user" && <ListSearch id="view-as-search" label="Cari nama, atau email lengkap" value={search} onChange={setSearch} />}
      {rows === undefined ? <p className="dash-dialog-body" role="status">Memuat…</p>
        : rows.length === 0 ? <p className="dash-dialog-body view-as-empty" role="status">{empty}</p>
        : <ul className="view-as-options" aria-busy={found.reloading} aria-label={tab === "user" ? "Akun yang cocok" : "Peran"}>{rows.map((row) =>
          <li key={row.target.kind === "user" ? row.target.ownerId : row.target.roleId ?? "none"}>
            <button type="button" className="view-as-option" onClick={() => setPicked(row)}>
              <span><strong>{row.name}</strong><small>{row.detail}</small></span>
              {row.refusal ? <span className="view-as-refused">Tidak bisa</span> : <PixelIcon name="chevron-right" size={18} />}
            </button>
          </li>)}</ul>}
    </DialogContent>
    <DialogFooter><button type="button" className="dash-dialog-button" onClick={onClose}>Batal</button></DialogFooter>
  </>;
}

/** The last step: whom, what a view is, and the reason; or why the viewer can't view as them. */
function Reason({ choice, busy, setBusy, back, backLabel }: { choice: Choice; busy: boolean; setBusy: (busy: boolean) => void; back: () => void; backLabel: string }) {
  const start = useMutation(api.viewAs.start);
  const [reason, setReason] = useState("");
  const [minutes, setMinutes] = useState<ViewAsLength>(defaultViewAsLength);
  const [problem, setProblem] = useState("");
  const [error, setError] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    const invalid = reasonProblem(reason);
    if (invalid) { setProblem(invalid); return; }
    setBusy(true); setError("");
    try {
      const { home } = await start({ target: choice.target, reason, minutes });
      // A participant who isn't a member lives on Dashboard Peserta; everyone else on the dashboard.
      window.location.assign(home === "league" ? leagueHref("/peserta") : "/dashboard");
    } catch (cause) { setError(readableError(cause)); setBusy(false); }
  }
  const who = choice.account ? choice.name : choice.target.kind === "role" && choice.target.roleId ? `pemegang peran ${choice.name}` : "member tanpa peran";
  return <form className="dash-dialog-form" onSubmit={(event) => void submit(event)} noValidate>
    <DialogContent>
      <div className="view-as-chosen"><PixelIcon name="eye" size={20} /><div><strong>{choice.name}</strong><small>{choice.detail}</small></div></div>
      {choice.refusal ? <p className="field-error" role="alert">{choice.refusal}</p> : <>
        <ul className="view-as-terms">
          <li><strong>Hanya baca.</strong> Kamu melihat dashboard dan Tech League persis seperti {who}, tanpa bisa menyimpan, mengirim, membayar, atau mengunggah apa pun. Berkas yang bisa dibukanya, seperti karya atau dokumen pendaftaran, tetap bisa kamu buka.</li>
          <li><strong>{minutes} menit.</strong> Tampilan berakhir sendiri, atau saat kamu menekan Selesai di bar atas. Untuk waktu lebih, mulai lagi dengan alasan baru.</li>
          <li><strong>Tercatat.</strong> Mulai, selesai, alasanmu, dan setiap berkas yang kamu buka masuk Riwayat akses atas namamu.{choice.account && ` ${choice.name} tidak diberi tahu.`}</li>
        </ul>
        <fieldset disabled={busy} className="dash-audience-editor">
          <legend>Lama</legend>
          <div className="dash-audience-options">{viewAsLengths.map((length) => <label className="dash-audience-option" key={length}>
            <input type="radio" name="view-as-minutes" checked={minutes === length} onChange={() => setMinutes(length)} />{length} menit</label>)}</div>
        </fieldset>
        <fieldset disabled={busy} className="app-field">
          <label htmlFor="view-as-reason">Alasan <span className="field-required" aria-hidden="true">*</span></label>
          <textarea data-lenis-prevent id="view-as-reason" rows={3} maxLength={reasonLimits.max} value={reason} required
            onChange={(event) => { setReason(event.target.value); setProblem(""); }} placeholder="Misalnya: Tiket #12, pembayaran gagal di langkah konfirmasi."
            aria-invalid={Boolean(problem)} aria-describedby={problem ? "view-as-reason-error" : "view-as-reason-hint"} />
          {problem ? <p className="field-error" id="view-as-reason-error">{problem}</p>
            : <p className="field-hint" id="view-as-reason-hint">Nomor tiket atau masalah yang dilaporkan, {reasonLimits.min}–{reasonLimits.max} karakter. {reason.length}/{reasonLimits.max}</p>}
        </fieldset>
      </>}
      {error && <p className="field-error" role="alert">{error}</p>}
    </DialogContent>
    <DialogFooter>
      <button type="button" className="dash-dialog-button" disabled={busy} onClick={back}>{backLabel}</button>
      {!choice.refusal && <button type="submit" className="dash-dialog-button" data-primary disabled={busy}>{busy ? "Membuka…" : "Mulai melihat"}</button>}
    </DialogFooter>
  </form>;
}
