"use client";

import { useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../../../convex/_generated/api";
import { readableError } from "@/lib/draft-session";
import { FACT_LIMIT, FACT_TEXT_LIMIT, factFilterLabels, factFilters, kindLabels, sourceLabels, TOPIC_LIMIT, TRIGGER_LENGTH, TRIGGER_LIMIT, type FactFilter, type FactKind } from "@/lib/gogo";
import { dateLabel, LoadingPanel } from "../../appreciation/shared";
import { PixelIcon } from "../../pixel-icons";
import { Select } from "../../select";
import { ConfirmDialog, DashboardDialog, DialogContent, DialogFooter, IconButton, Pagination, useKeptResult } from "../data-table";
import { ListEmpty, ListSearch, StateTabs, useListParams, useServerPage } from "../list-tools";

type Fact = FunctionReturnType<typeof api.gogo.facts>["rows"][number];
const listSpec = { show: factFilters };
const emptyTabs: Record<Exclude<FactFilter, "all">, [string, string]> = {
  facts: ["Belum ada fakta.", "Fakta yang dipelajari Gogo di Discord atau ditambahkan pengurus muncul di sini."],
  rules: ["Belum ada aturan.", "Aturan dari pengajar atau pengurus muncul di sini."],
  pinned: ["Belum ada yang disematkan.", "Ingatan yang disematkan tidak kedaluwarsa. Sematkan dari tab Semua."],
};

/** Who a fact came from, as staff read it. */
function sourceLine(fact: Fact) {
  if (fact.teacher) return `${sourceLabels[fact.source]} · diajarkan ${fact.teacher.name ?? `ID ${fact.teacher.discordId}`}`;
  if (fact.addedBy) return `${sourceLabels[fact.source]} · ditambahkan ${fact.addedBy}`;
  return fact.source === "member" ? "Dipelajari dari obrolan member" : sourceLabels[fact.source];
}

const kindOptions = (["fact", "rule"] as const).map((value) => ({ value, label: kindLabels[value] }));

/**
 * Adds a fact or a rule, or edits one from the version it opened with: a change made since is refused, not overwritten.
 * Only a rule has trigger words.
 */
function FactForm({ fact, onClose }: { fact: Fact | null; onClose: () => void }) {
  const add = useMutation(api.gogo.addFact);
  const edit = useMutation(api.gogo.editFact);
  const [kind, setKind] = useState<FactKind>(fact?.kind ?? "fact");
  const [text, setText] = useState(fact?.text ?? "");
  const [topic, setTopic] = useState(fact?.topic ?? "");
  const [triggers, setTriggers] = useState(fact?.triggers.join(", ") ?? "");
  const [pinned, setPinned] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function save(event: FormEvent) {
    event.preventDefault();
    setError(""); setBusy(true);
    const values = { kind, text, topic, triggers: kind === "rule" ? triggers.split(",").map((trigger) => trigger.trim()).filter(Boolean) : [] };
    try {
      if (fact) await edit({ id: fact.id, version: fact.version, ...values });
      else await add({ ...values, pinned });
      onClose();
    } catch (cause) { setError(readableError(cause)); } finally { setBusy(false); }
  }
  return <form className="dash-dialog-form" onSubmit={(event) => void save(event)} noValidate>
    <DialogContent>
      <fieldset disabled={busy} className="dash-gogo-form">
        <Select id="gogo-kind" label="Jenis" value={kind} onChange={setKind} options={kindOptions}
          hint={kind === "rule" ? "Apa yang Gogo katakan atau lakukan, misalnya saat kata pemicu muncul." : "Sesuatu tentang komunitas, bukan cara Gogo bersikap."} />
        <div className="app-field"><label htmlFor="gogo-text">Isi <span className="field-required" aria-hidden="true">*</span></label>
          <textarea data-lenis-prevent id="gogo-text" rows={3} maxLength={FACT_TEXT_LIMIT} value={text} onChange={(event) => setText(event.target.value)} required aria-describedby="gogo-text-hint" />
          <p className="field-hint" id="gogo-text-hint">Satu kalimat, {text.length}/{FACT_TEXT_LIMIT} karakter. Tanpa email, nomor, kode, flag, atau hal tentang orang tertentu.</p></div>
        <div className="app-field"><label htmlFor="gogo-topic">Topik</label>
          <input id="gogo-topic" maxLength={TOPIC_LIMIT} value={topic} onChange={(event) => setTopic(event.target.value)} placeholder="acara, kebiasaan, channel, lelucon" aria-describedby="gogo-topic-hint" />
          <p className="field-hint" id="gogo-topic-hint">Kosongkan untuk &quot;umum&quot;.</p></div>
        {kind === "rule" && <div className="app-field"><label htmlFor="gogo-triggers">Kata pemicu</label>
          <input id="gogo-triggers" value={triggers} onChange={(event) => setTriggers(event.target.value)} placeholder="imphnen, pala batu" aria-describedby="gogo-triggers-hint" />
          <p className="field-hint" id="gogo-triggers-hint">Boleh kosong. Pisahkan dengan koma, paling banyak {TRIGGER_LIMIT}, masing-masing {TRIGGER_LENGTH.min} sampai {TRIGGER_LENGTH.max} huruf; bukan kata umum seperti &quot;yang&quot;, dan bukan nama member.</p></div>}
        {!fact && <label className="dash-gogo-check"><input type="checkbox" checked={pinned} onChange={(event) => setPinned(event.target.checked)} /> Sematkan, supaya tidak kedaluwarsa setelah 90 hari tidak dipakai</label>}
      </fieldset>
      {error && <p className="field-error" role="alert">{error}</p>}
    </DialogContent>
    <DialogFooter>
      <button type="button" className="dash-dialog-button" disabled={busy} onClick={onClose}>Batal</button>
      <button type="submit" className="dash-dialog-button" data-primary disabled={busy || !text.trim()}>{busy ? "Menyimpan…" : "Simpan"}</button>
    </DialogFooter>
  </form>;
}

function PinButton({ fact }: { fact: Fact }) {
  const pin = useMutation(api.gogo.pinFact);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function toggle() {
    setBusy(true); setError("");
    try { await pin({ id: fact.id, pinned: !fact.pinned }); } catch (cause) { setError(readableError(cause)); } finally { setBusy(false); }
  }
  return <>
    <button type="button" className="text-button" disabled={busy} onClick={() => void toggle()} aria-label={`${fact.pinned ? "Lepas sematan" : "Sematkan"}: ${fact.text}`}>{fact.pinned ? "Lepas" : "Sematkan"}</button>
    {error && <span className="field-error" role="alert">{error}</span>}
  </>;
}

/**
 * Gogo's memory: a page of facts and rules at a time (#685), pinned first, by tab with counts and searchable, with add,
 * edit, pin and delete. The search, tab and page are in the URL.
 */
export function GogoMemory() {
  const list = useListParams(listSpec);
  const { search, filters: { show }, page, pageSize } = list.state;
  const { data, reloading } = useKeptResult(useQuery(api.gogo.facts, { search, filter: show, page, pageSize }));
  useServerPage(list, data && !reloading ? data.page : undefined);
  const remove = useMutation(api.gogo.removeFact);
  const [editing, setEditing] = useState<Fact | "new" | null>(null);
  const [deleting, setDeleting] = useState<Fact | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const top = useRef<HTMLDivElement>(null);
  if (data === undefined) return <LoadingPanel label="Memuat ingatan Gogo…" />;
  const stored = data.stored.facts + data.stored.rules;
  async function confirmDelete() {
    if (!deleting) return;
    setBusy(true); setError("");
    try { await remove({ id: deleting.id }); setDeleting(null); } catch (cause) { setError(readableError(cause)); } finally { setBusy(false); }
  }
  return <>
    <div className="dash-toolbar" role="search" aria-label="Cari ingatan">
      <ListSearch id="gogo-search" label="Cari isi, topik, atau kata pemicu" value={list.input} onChange={list.setInput} />
      <button type="button" className="button button-blue dash-gogo-add" onClick={() => setEditing("new")} disabled={stored >= FACT_LIMIT}><PixelIcon name="plus" size={18} />Tambah</button>
    </div>
    <p className="app-small dash-gogo-size" role="status">{data.stored.facts} fakta dan {data.stored.rules} aturan, dari paling banyak {FACT_LIMIT}. Yang tidak disematkan hilang 90 hari setelah terakhir dipakai Gogo.</p>
    {!stored ? <ListEmpty title="Gogo belum punya ingatan.">Fakta yang dipelajari Gogo di Discord muncul di sini setelah Gogo tersambung. Pengurus juga bisa menambahkannya.</ListEmpty> : <>
      <StateTabs label="Jenis ingatan" value={show} onChange={(value) => list.filter("show", value)}
        tabs={factFilters.map((value) => ({ value, label: factFilterLabels[value], count: data.counts[value] }))} />
      {!data.total ? (search || show === "all"
        ? <ListEmpty title="Tidak ada ingatan yang cocok." onReset={list.reset}>Tidak ada isi, topik, atau kata pemicu yang cocok dengan “{search}”{show !== "all" && ` di tab “${factFilterLabels[show]}”`}.</ListEmpty>
        : <ListEmpty title={emptyTabs[show][0]}>{emptyTabs[show][1]}</ListEmpty>)
        : <>
          <div ref={top} className="dash-table-wrap" tabIndex={0} role="region" aria-label="Ingatan Gogo"><table className="dash-table dash-table-cards dash-gogo-table" aria-busy={reloading}>
            <thead><tr><th scope="col">Isi</th><th scope="col">Sumber</th><th scope="col">Terakhir dipakai</th><th scope="col"><span className="sr-only">Aksi</span></th></tr></thead>
            <tbody>{data.rows.map((fact) => <tr key={fact.id}>
              <th scope="row" className="dash-table-member"><p className="dash-gogo-text">{fact.text}</p>
                <span className="dash-badges"><span className="dash-role">{fact.topic}</span>
                  {fact.kind === "rule" && <span className="dash-role" data-role="reviewer">Aturan</span>}
                  {fact.pinned && <span className="dash-role" data-role="owner">Disematkan</span>}
                  {fact.triggers.map((trigger) => <span key={trigger} className="dash-role" data-role="admin">Pemicu: {trigger}</span>)}</span></th>
              <td data-label="Sumber">{sourceLine(fact)}</td>
              <td data-label="Terakhir dipakai">{dateLabel(fact.lastUsedAt)}</td>
              <td className="dash-gogo-actions"><span className="app-inline-badges"><PinButton fact={fact} />
                <IconButton icon="pencil" label={`Ubah: ${fact.text}`} onClick={() => setEditing(fact)} />
                <IconButton icon="trash" tone="danger" label={`Hapus: ${fact.text}`} onClick={() => { setError(""); setDeleting(fact); }} /></span></td>
            </tr>)}</tbody>
          </table></div>
          <Pagination label="Halaman ingatan" noun="ingatan" page={data.page} pageCount={data.pageCount} pageSize={data.pageSize} total={data.total}
            onPage={(next) => list.turnPage(next, top)} onPageSize={(size) => list.go({ pageSize: size, page: 1 })} />
        </>}
    </>}
    <DashboardDialog open={editing !== null} onClose={() => setEditing(null)} title={editing === "new" ? "Tambah ingatan" : "Ubah ingatan"}>
      {editing !== null && <FactForm key={editing === "new" ? "new" : editing.id} fact={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </DashboardDialog>
    <ConfirmDialog open={deleting !== null} title="Hapus ingatan ini?" danger busy={busy} error={error} confirmLabel="Hapus"
      message={<>Gogo melupakan &quot;{deleting?.text}&quot; saat tersambung berikutnya. Isinya tidak disimpan di riwayat.</>}
      onConfirm={() => void confirmDelete()} onClose={() => setDeleting(null)} />
  </>;
}
