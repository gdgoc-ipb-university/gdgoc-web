"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import type { Answer, api } from "@/lib/backend/api";
import { readableError } from "@/lib/draft-session";
import { SearchableSelect, type SearchOption } from "../searchable-select";

/** Below this many characters the pickers' queries search nothing, as `memberOptions` does on the server. */
export const memberSearchMin = 2;

type Props = {
  id: string;
  label: string;
  /** What the picked member becomes, for the button and the confirmation: "penilai", "mentor Hacker". */
  noun: string;
  /** What is typed. The caller owns it, to send it to one of the `*Options` queries. */
  search: string;
  onSearchChange: (search: string) => void;
  /** That query's answer for `search`, `undefined` while it searches. */
  found: Answer<typeof api.assignments.reviewerOptions> | undefined;
  onAdd: (ownerId: string) => Promise<unknown>;
  /** Shown when nothing matches: say who the list leaves out. */
  emptyText: string;
  /** Fields before the search, such as the mentor's role. */
  children?: ReactNode;
};

/**
 * Adds one member to a task, gathering or cohort role (#683): search by name among the members the server says can be
 * added, pick one, then press the button, which names them. The campus shows under the name only for viewers who see
 * it on the members list.
 */
export function MemberPicker({ id, label, noun, search, onSearchChange, found, onAdd, emptyText, children }: Props) {
  const [picked, setPicked] = useState<SearchOption | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const options = found?.map((row) => ({ id: row.ownerId, label: row.name, detail: row.campus ?? undefined }));

  async function add(event: FormEvent) {
    event.preventDefault();
    if (!picked) { setError(`Cari lalu pilih member yang akan dijadikan ${noun}.`); return; }
    setBusy(true); setError(""); setDone("");
    try { await onAdd(picked.id); setDone(`${picked.label} ditambahkan sebagai ${noun}.`); setPicked(null); onSearchChange(""); }
    catch (cause) { setError(readableError(cause)); }
    finally { setBusy(false); }
  }

  return <>
    <form className="dash-member-pick" onSubmit={add} noValidate>
      <div className="dash-member-pick-fields">
        {children}
        <SearchableSelect id={id} label={label} search={search} onSearchChange={(text) => { onSearchChange(text); setError(""); }}
          options={options} value={picked} onChange={(option) => { setPicked(option); setError(""); setDone(""); }}
          minSearch={memberSearchMin} placeholder="Cari nama member" emptyText={emptyText} error={error} disabled={busy} />
      </div>
      <button className="button button-blue" type="submit" disabled={busy}>
        {busy ? "Menambahkan…" : picked ? `Jadikan ${picked.label} ${noun}` : `Jadikan ${noun}`}
      </button>
    </form>
    <p className="app-small dash-member-pick-done" role="status">{done}</p>
  </>;
}
