"use client";

import { useRef, useState, type FormEvent } from "react";
import { DM_REPLY_LIMIT, DM_SEARCH_MIN } from "gdgoc-api/packages/shared/gogo-dm";
import { findDmRecipient, useDmRecipients, useStartDm, type DmRecipient } from "@/lib/backend/gogo-dms";
import { readableError } from "@/lib/draft-session";
import { MemberAvatar } from "../../member-avatar";
import { SearchableSelect, type SearchOption } from "../../searchable-select";
import { DashboardDialog, DialogContent, DialogFooter } from "../data-table";

const count = new Intl.NumberFormat("id-ID");

/** Who the message goes to, as Discord has them now. */
function Recipient({ person }: { person: DmRecipient }) {
  return <div className="dash-dm-to">
    <MemberAvatar name={person.name} photo={person.avatar} size={44} />
    <p><strong dir="auto">{person.name}</strong><span>@{person.username}</span><span>{person.member ? `Member: ${person.member}` : "Discord tidak terhubung ke akun di situs ini"}</span></p>
  </div>;
}

/** Picks one person: a member who linked Discord, or anyone in the server by exact username. Discord says who it is either way. */
function PickPerson({ busy, error, look }: { busy: boolean; error: string; look: (who: { discordId: string } | { username: string }) => void }) {
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState<SearchOption | null>(null);
  const [username, setUsername] = useState("");
  const { data, error: searching } = useDmRecipients(picked ? "" : search.trim());
  const options = data?.map(({ discordId, name, username }): SearchOption => ({ id: discordId, label: name, ...(username ? { detail: username, detailIcon: "discord", detailLabel: "Discord:" } : {}) }));
  return <form className="dash-dialog-form" onSubmit={(event) => { event.preventDefault(); if (!busy && username.trim()) look({ username }); }} noValidate>
    <DialogContent>
      <div className="dash-dm-pick">
        <SearchableSelect id="gogo-dm-member" label="Cari anggota" search={search} onSearchChange={setSearch} options={searching ? [] : options} value={picked} disabled={busy} minSearch={DM_SEARCH_MIN}
          onChange={(option) => { setPicked(option); if (option) look({ discordId: option.id }); }} placeholder="Nama atau username Discord"
          hint="Hanya anggota yang sudah menautkan Discord dan bergabung ke server." error={searching ? readableError(searching) : undefined}
          emptyText="Tidak ada yang cocok. Anggota yang belum menautkan Discord tidak muncul di sini: tulis username Discord-nya di bawah." />
        <div className="app-field"><label htmlFor="gogo-dm-username">Atau username Discord</label>
          <div className="dash-dm-username">
            <input id="gogo-dm-username" value={username} onChange={(event) => setUsername(event.target.value)} readOnly={busy} autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={40} aria-describedby="gogo-dm-username-hint" />
            <button type="submit" className="button button-blue" disabled={busy || !username.trim()}>{busy ? "Mencari…" : "Cari"}</button>
          </div>
          <p className="field-hint" id="gogo-dm-username-hint">Harus persis sama, dan orangnya ada di server Discord GDGoC IPB.</p></div>
      </div>
      {error && <p className="field-error" role="alert">{error}</p>}
    </DialogContent>
  </form>;
}

/**
 * Starts a DM as Gogo with one person (#947): pick them, see who it is, write and send. With a conversation there
 * already, also one a colleague began a moment ago, it only opens that one, with what was written in its reply box.
 */
function NewDmForm({ onBusy, onOpen }: { onBusy: (busy: boolean) => void; onOpen: (id: string, draft: string) => void }) {
  const start = useStartDm();
  const [person, setPerson] = useState<DmRecipient | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // One id per person and text until it is queued, so sending again after a lost answer doesn't start twice.
  const pending = useRef<{ discordId: string; text: string; clientId: string } | null>(null);
  async function act(work: () => Promise<void>) {
    setBusy(true); onBusy(true); setError("");
    try { await work(); } catch (cause) { setError(readableError(cause)); } finally { setBusy(false); onBusy(false); }
  }
  // Without the text: what was written for one person never goes along to another.
  const change = () => { setPerson(null); setText(""); setError(""); };
  if (!person) return <PickPerson busy={busy} error={error} look={(who) => void act(async () => setPerson(await findDmRecipient(who)))} />;
  const { discordId, conversation } = person;
  if (conversation) return <>
    <DialogContent>
      <Recipient person={person} />
      <p className="dash-dialog-body" role="status">Percakapan dengan {person.name} sudah ada.{text.trim() && " Pesanmu belum dikirim. Isinya dipindahkan ke kotak balasan."}</p>
    </DialogContent>
    <DialogFooter>
      <button type="button" className="dash-dialog-button" onClick={change}>Ganti orang</button>
      <button type="button" className="dash-dialog-button" data-primary autoFocus onClick={() => onOpen(conversation, text)}>Buka percakapan</button>
    </DialogFooter>
  </>;
  const length = text.trim().length;
  function send(event: FormEvent) {
    event.preventDefault();
    if (busy || !length || length > DM_REPLY_LIMIT) return;
    const said = text.trim();
    if (pending.current?.text !== said || pending.current.discordId !== discordId) pending.current = { discordId, text: said, clientId: crypto.randomUUID() };
    const request = pending.current;
    void act(async () => {
      const { id, queued } = await start(request);
      if (queued) onOpen(id, ""); else setPerson((now) => now && { ...now, conversation: id });
    });
  }
  return <form className="dash-dialog-form" onSubmit={send} noValidate>
    <DialogContent>
      <Recipient person={person} />
      <div className="app-field"><label htmlFor="gogo-dm-first">Pesan pertama</label>
        <textarea data-lenis-prevent id="gogo-dm-first" dir="auto" rows={5} autoFocus value={text} readOnly={busy} onChange={(event) => setText(event.target.value)} aria-describedby="gogo-dm-first-hint" aria-invalid={length > DM_REPLY_LIMIT || undefined} />
        <p className="field-hint" id="gogo-dm-first-hint">{length > DM_REPLY_LIMIT - 200 ? `${count.format(length)} dari ${count.format(DM_REPLY_LIMIT)} karakter. ` : ""}Gogo lebih dulu memberi tahu orang ini bahwa moderator bisa membaca chat-nya, kalau belum pernah. Setelah itu pesanmu dikirim sebagai Gogo, dan Gogo tidak menjawab sendiri di sana selama 12 jam.</p></div>
      {error && <p className="field-error" role="alert">{error}</p>}
    </DialogContent>
    <DialogFooter>
      <button type="button" className="dash-dialog-button" disabled={busy} onClick={change}>Ganti orang</button>
      <button type="submit" className="dash-dialog-button" data-primary disabled={busy || !length || length > DM_REPLY_LIMIT}>{busy ? "Mengirim…" : "Kirim sebagai Gogo"}</button>
    </DialogFooter>
  </form>;
}

export function NewDm({ onOpen }: { onOpen: (id: string, draft: string) => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  return <>
    <button type="button" className="button button-blue" onClick={() => setOpen(true)}>Pesan baru</button>
    <DashboardDialog open={open} onClose={() => setOpen(false)} busy={busy} title="Pesan baru">
      <NewDmForm onBusy={setBusy} onOpen={(id, draft) => { setOpen(false); onOpen(id, draft); }} />
    </DashboardDialog>
  </>;
}
