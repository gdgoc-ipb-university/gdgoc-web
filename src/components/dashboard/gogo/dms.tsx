"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { DM_REPLY_LIMIT, type DmFailure, type DmQuote } from "gdgoc-api/packages/shared/gogo-dm";
import { useDms, useDmThread, useDmWrites, type DmList, type DmMessage, type DmThread } from "@/lib/backend/gogo-dms";
import { readableError } from "@/lib/draft-session";
import { dateLabel, LoadingPanel } from "../../appreciation/shared";
import { MemberAvatar } from "../../member-avatar";
import { PixelIcon } from "../../pixel-icons";
import { useViewAs } from "../../view-as";
import { ConfirmDialog, IconButton, Pagination } from "../data-table";
import { ListEmpty, useListParams, useServerPage } from "../list-tools";
import { NoAccess } from "../no-access";
import { relativeLabel, useNow } from "../shared";
import { can, useDashboardViewer } from "../viewer";
import { DmFiles } from "./dm-files";
import { DmReactions } from "./dm-reactions";
import { NewDm } from "./new-dm";

type Row = DmList["rows"][number];

const failures: Record<DmFailure, string> = {
  closed: "Tidak terkirim: DM orang ini tertutup, atau ia sudah tidak satu server dengan Gogo.",
  gone: "Tidak terkirim: akun Discord ini sudah tidak ada.",
  refused: "Tidak terkirim: Discord menolak pesan ini.",
  expired: "Tidak terkirim: Gogo tidak tersambung selama 12 jam.",
};
const count = new Intl.NumberFormat("id-ID");
const spec = {};
/** The bot calls at least once a minute, so three without a call is no hiccup. */
const OFFLINE_MS = 3 * 60_000;
const rowId = (id: string) => `gogo-dm-${id}`;
const messageId = (id: string) => `gogo-dm-message-${id}`;
/** How long the message a quote led to stays marked. */
const MARK_MS = 2_000;

/** The last message in one line, saying whose it is when it isn't the person's. */
function preview({ last }: Row) {
  if (!last) return "Belum ada pesan";
  if (last.deleted) return "Pesan dihapus";
  const from = last.author === "gogo" ? "Gogo: " : last.author === "staff" ? "Pengurus: " : "";
  return from + (last.text || (last.attachments ? `${last.attachments} lampiran` : "Pesan tanpa teks"));
}

function ConversationList({ data, selected, href, now }: { data: DmList; selected: string | null; href: (id: string) => string; now: number }) {
  return <ul className="dash-dm-list" aria-label="Percakapan">{data.rows.map((row) => <li key={row.id}>
    <Link id={rowId(row.id)} href={href(row.id)} scroll={false} className="dash-dm-row" data-unread={row.unread || undefined} aria-current={row.id === selected ? "true" : undefined}>
      <MemberAvatar name={row.name} photo={null} />
      <span className="dash-dm-row-text"><span className="dash-dm-row-top"><strong dir="auto">{row.name}</strong><time dateTime={new Date(row.lastMessageAt).toISOString()}>{relativeLabel(row.lastMessageAt, now)}</time>{row.unread && <span className="dash-dm-unread"><span className="sr-only">Belum dibaca</span></span>}</span>
        <span className="dash-dm-preview" dir="auto">{preview(row)}</span>
        {(row.takenOverUntil ?? 0) > now && <span className="dash-dm-held">Dipegang pengurus</span>}
        {row.last?.state === "failed" && <span className="dash-dm-held" data-tone="danger">Balasan gagal terkirim</span>}</span>
    </Link>
  </li>)}</ul>;
}

function authorOf(message: DmMessage, person: string) {
  if (message.author === "person") return person;
  return message.author === "gogo" ? "Gogo, otomatis" : `${message.staff ?? "Pengurus yang akunnya sudah dihapus"}, sebagai Gogo`;
}

/**
 * The message a Discord reply answers (#939), above its text. It leads to the original while that is loaded; one on an
 * older page, or that isn't in the inbox, is only named.
 */
function Quote({ quote, person, onJump }: { quote: DmQuote; person: string; onJump: (() => void) | undefined }) {
  if (quote.state === "missing") return <p className="dash-dm-quote">Membalas pesan yang tidak tersimpan di sini</p>;
  const from = quote.author === "person" ? person : quote.author === "gogo" ? "Gogo" : quote.staff ?? "Pengurus";
  const said = quote.state === "deleted" ? "Pesan ini sudah dihapus di Discord"
    : quote.text || (quote.file ? `${quote.file.type === "sticker" ? "Stiker" : "Lampiran"}: ${quote.file.name}` : "Pesan tanpa teks");
  const content = <><span className="sr-only">Membalas </span><strong dir="auto">{from}</strong><span className="sr-only">: </span><span className="dash-dm-quoted" dir="auto">{said}</span></>;
  return onJump ? <button type="button" className="dash-dm-quote" onClick={onJump}>{content}</button> : <p className="dash-dm-quote">{content}</p>;
}

function Message({ message, conversation, person, busy, marked, onJump, onRetry }: { message: DmMessage; conversation: string; person: string; busy: boolean; marked: boolean; onJump: (() => void) | undefined; onRetry: (text: string) => void }) {
  return <li id={messageId(message.id)} tabIndex={-1} className="dash-dm-message" data-author={message.author} data-state={message.state ?? undefined} data-marked={marked || undefined}>
    <p className="dash-dm-meta"><strong>{authorOf(message, person)}</strong> <time dateTime={new Date(message.sentAt).toISOString()}>{dateLabel(message.sentAt)}</time>{message.editedAt !== null && !message.deleted && " · diedit"}</p>
    <div className="dash-dm-bubble">
      {message.deleted ? <p className="dash-dm-gone">Pesan ini dihapus di Discord.</p> : <>
        {message.replyTo && <Quote quote={message.replyTo} person={person} onJump={onJump} />}
        {message.text && <p className="dash-dm-text" dir="auto">{message.text}</p>}
        {message.attachments.length > 0 && <DmFiles conversation={conversation} message={message} />}
        {!message.text && !message.attachments.length && <p className="dash-dm-gone">Pesan tanpa teks. Isinya hanya bisa dilihat di Discord.</p>}
      </>}
    </div>
    {!message.deleted && <DmReactions reactions={message.reactions} person={person} />}
    {message.state === "waiting" && <p className="dash-dm-state"><PixelIcon name="clock" size={16} />Menunggu dikirim Gogo</p>}
    {message.state === "sent" && <p className="dash-dm-state"><PixelIcon name="check" size={16} />Terkirim</p>}
    {message.state === "failed" && message.failure && <p className="dash-dm-state" data-tone="danger">{failures[message.failure]}
      {message.failure !== "gone" && <button type="button" className="text-button" disabled={busy} onClick={() => onRetry(message.text)}>Kirim lagi</button>}</p>}
  </li>;
}

/**
 * Keeps the newest message in view while the reader is at the end, and otherwise the message they are at in its place,
 * when older ones are put above or a picture's size becomes known.
 */
function useThreadScroll(messages: DmMessage[]) {
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const atEnd = useRef(true);
  /** The first message in view, and how far its top is from the thread's. */
  const place = useRef<{ message: HTMLElement; top: number } | null>(null);
  const onScroll = useCallback(() => {
    const el = box.current;
    if (!el) return;
    atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
    const message = ([...list.current?.children ?? []] as HTMLElement[]).find((each) => each.offsetTop + each.offsetHeight > el.scrollTop);
    place.current = message ? { message, top: message.offsetTop - el.scrollTop } : null;
  }, []);
  const keep = useCallback(() => {
    const el = box.current;
    if (!el) return;
    if (atEnd.current) el.scrollTop = el.scrollHeight;
    else if (place.current?.message.isConnected) el.scrollTop = place.current.message.offsetTop - place.current.top;
  }, []);
  useLayoutEffect(keep, [keep, messages]); // Any change: a reply that failed grows by its reason.
  useEffect(() => {
    const observer = new ResizeObserver(keep);
    if (list.current) observer.observe(list.current);
    return () => observer.disconnect();
  }, [keep]);
  /** Puts a message in the middle of the thread, or its start at the top when it is taller. */
  const show = useCallback((message: HTMLElement) => {
    const el = box.current;
    if (el) el.scrollTop = message.offsetTop - Math.max(0, (el.clientHeight - message.offsetHeight) / 2);
  }, []);
  return { box, list, onScroll, show };
}

function Composer({ held, draft, onDraft, send }: { held: boolean; draft: string; onDraft: (text: string) => void; send: (text: string) => Promise<unknown> }) {
  const [text, setText] = useState(draft);
  const write = (next: string) => { setText(next); onDraft(next); };
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const length = text.trim().length;
  async function submit(event?: FormEvent) {
    event?.preventDefault();
    if (busy || !length || length > DM_REPLY_LIMIT) return;
    setBusy(true); setError("");
    try { await send(text.trim()); write(""); } catch (cause) { setError(readableError(cause)); } finally { setBusy(false); }
  }
  return <form className="dash-dm-composer" onSubmit={(event) => void submit(event)} noValidate>
    <div className="app-field"><label htmlFor="gogo-dm-reply">Balas sebagai Gogo</label>
      <textarea data-lenis-prevent id="gogo-dm-reply" dir="auto" rows={3} value={text} readOnly={busy} onChange={(event) => write(event.target.value)} aria-describedby="gogo-dm-hint" aria-invalid={length > DM_REPLY_LIMIT || undefined}
        onKeyDown={(event) => { if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) void submit(); }} /></div>
    <div className="dash-dm-send">
      <p className="field-hint" id="gogo-dm-hint" data-over={length > DM_REPLY_LIMIT || undefined}>{length > DM_REPLY_LIMIT - 200
        ? `${count.format(length)} dari ${count.format(DM_REPLY_LIMIT)} karakter`
        : held ? "Orang ini melihat balasanmu sebagai pesan dari Gogo." : "Setelah kamu membalas, Gogo berhenti menjawab sendiri di sini selama 12 jam."}</p>
      <button type="submit" className="button button-blue" disabled={busy || !length || length > DM_REPLY_LIMIT}>{busy ? "Mengirim…" : "Kirim"}</button>
    </div>
    {error && <p className="field-error" role="alert">{error}</p>}
  </form>;
}

function Conversation({ data, failed, loadOlder, now, draft, onDraft, onClosed }: { data: DmThread; failed: boolean; loadOlder: () => Promise<void>; now: number; draft: string; onDraft: (text: string) => void; onClosed: () => void }) {
  const viewer = useDashboardViewer();
  const { reply, handBack, remove } = useDmWrites(data.id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [removing, setRemoving] = useState(false);
  const [loading, setLoading] = useState(false);
  const { box, list, onScroll, show } = useThreadScroll(data.messages);
  const [marked, setMarked] = useState<string | null>(null);
  useEffect(() => {
    if (!marked) return;
    const timer = setTimeout(() => setMarked(null), MARK_MS);
    return () => clearTimeout(timer);
  }, [marked]);
  const loaded = new Set(data.messages.map(({ id }) => id));
  /**
   * Goes from a quote to its original, the focus too, so a keyboard or a screen reader reads on from there. At once
   * rather than smoothly, motion on or off: pictures on the way find their size, which would stop a scroll halfway.
   */
  function jump(id: string) {
    const target = document.getElementById(messageId(id));
    if (!target) return;
    show(target);
    target.focus({ preventScroll: true });
    setMarked(id);
  }
  // One id per text until it is queued, so sending again after a lost answer doesn't queue it twice.
  const pending = useRef<{ text: string; clientId: string } | null>(null);
  // The page's own heading fills a phone, so an opened conversation comes into view: its start there, all of it elsewhere.
  useLayoutEffect(() => {
    const pane = box.current?.closest("section"), alone = pane?.parentElement?.querySelector(".dash-dm-side")?.getClientRects().length === 0;
    pane?.scrollIntoView({ block: alone ? "start" : "nearest", behavior: "instant" });
  }, [box]);
  const held = (data.takenOverUntil ?? 0) > now;
  async function send(text: string) {
    if (pending.current?.text !== text) pending.current = { text, clientId: crypto.randomUUID() };
    await reply(pending.current);
    pending.current = null;
  }
  async function act(work: () => Promise<unknown>) {
    setBusy(true); setError("");
    try { await work(); return true; } catch (cause) { setError(readableError(cause)); return false; } finally { setBusy(false); }
  }
  return <>
    <header className="dash-dm-head">
      <div><h2 dir="auto">{data.name}</h2><p>@{data.username}{data.member ? " · member GDGoC IPB" : " · Discord tidak terhubung ke akun di situs ini"}</p></div>
      {can(viewer, "members.delete") && <IconButton icon="trash" tone="danger" label="Hapus percakapan dari situs" onClick={() => { setError(""); setRemoving(true); }} />}
    </header>
    <div className="dash-dm-takeover" data-held={held} role="status">
      <p>{held ? <><strong>Dipegang pengurus.</strong> Gogo tidak menjawab sendiri di sini sampai {dateLabel(data.takenOverUntil!)}.{data.takenOverBy && ` Terakhir dibalas ${data.takenOverBy}.`}</> : <><strong>Gogo menjawab sendiri.</strong> Balasanmu akan mengambil alih percakapan ini.</>}</p>
      {held && <button type="button" className="button button-quiet" disabled={busy} onClick={() => void act(() => handBack(undefined))}>Kembalikan ke Gogo</button>}
    </div>
    {/* The thread scrolls on its own, so the takeover and the reply box stay in view. */}
    <div ref={box} onScroll={onScroll} className="dash-dm-thread" data-lenis-prevent tabIndex={0} role="log" aria-busy={loading} aria-label={`Pesan dengan ${data.name}`}>
      {data.before && <button type="button" className="text-button dash-dm-older" disabled={loading} onClick={() => { setLoading(true); setError(""); loadOlder().catch((cause) => setError(readableError(cause))).finally(() => setLoading(false)); }}>{loading ? "Memuat…" : "Muat pesan sebelumnya"}</button>}
      <ol ref={list} className="dash-dm-messages">{data.messages.map((message) => {
        const original = message.replyTo && message.replyTo.state !== "missing" ? message.replyTo.id : null;
        return <Message key={message.id} message={message} conversation={data.id} person={data.name} busy={busy} marked={message.id === marked}
          onJump={original && loaded.has(original) ? () => jump(original) : undefined} onRetry={(text) => void act(() => send(text))} />;
      })}</ol>
    </div>
    {error && !removing && <p className="field-error" role="alert">{error}</p>}
    {failed && <p className="dash-dm-stale" role="status">Pesan terbaru belum bisa dimuat. Halaman ini mencoba lagi sendiri.</p>}
    <Composer held={held} draft={draft} onDraft={onDraft} send={send} />
    <ConfirmDialog open={removing} title="Hapus percakapan ini dari situs?" danger busy={busy} error={error} confirmLabel="Hapus"
      message={<>Semua pesan dengan {data.name} yang tersimpan di situs hilang dan tidak bisa dikembalikan. Pesan di Discord tetap ada. Pesan berikutnya dari {data.name} tersimpan lagi.</>}
      onConfirm={() => void act(() => remove(undefined)).then((done) => { if (done) { setRemoving(false); onClosed(); } })} onClose={() => setRemoving(false)} />
  </>;
}

function Thread({ id, back, ...rest }: { id: string; back: string; draft: string; onDraft: (text: string) => void; onClosed: () => void }) {
  const { data, error, isError, loadOlder } = useDmThread(id);
  const now = useNow();
  return <section id="gogo-dm-open" tabIndex={-1} className="dash-dm-pane" aria-label={data ? `Percakapan dengan ${data.name}` : "Percakapan"}>
    <Link href={back} scroll={false} className="text-button dash-dm-back"><PixelIcon name="arrow-left" size={18} />Semua percakapan</Link>
    {data ? <Conversation data={data} failed={isError} loadOlder={loadOlder} now={now} {...rest} />
      : isError ? <ListEmpty title="Percakapan tidak bisa dibuka.">{readableError(error)}</ListEmpty>
      : <LoadingPanel label="Membuka percakapan…" />}
  </section>;
}

function Inbox() {
  const list = useListParams(spec);
  const { page, pageSize } = list.state;
  const params = useSearchParams(), router = useRouter();
  const selected = params.get("chat");
  const { data: answer, error, isError } = useDms(page, pageSize);
  const data = answer?.list;
  useServerPage(list, data?.page);
  // What was typed and not sent stays with its conversation while this page is open.
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  // Opening a conversation takes the focus there, and going back returns it to the row: on a phone the other is gone.
  const shown = useRef(selected);
  useEffect(() => {
    const before = shown.current;
    shown.current = selected;
    if (before === selected) return;
    document.getElementById(selected ? "gogo-dm-open" : rowId(before!))?.focus({ preventScroll: selected !== null });
  }, [selected]);
  const now = useNow(), top = useRef<HTMLDivElement>(null);
  const plain = list.href({}) || "/dashboard/gogo/dm";
  const withChat = (id: string) => `${plain}${plain.includes("?") ? "&" : "?"}chat=${encodeURIComponent(id)}`;
  if (!answer || !data) return isError ? <ListEmpty title="DM Gogo tidak bisa dimuat.">{readableError(error)}</ListEmpty> : <LoadingPanel label="Memuat DM Gogo…" />;
  return <>
    <p className="dash-gogo-lead">DM orang dengan Gogo, sejak Gogo memberi tahu mereka bahwa moderator bisa membacanya. Isinya pribadi: buka seperlunya. Setiap percakapan yang kamu buka tercatat di Riwayat, dan isinya dihapus setelah 30 hari.</p>
    {/* Only while the bot that runs now sends the notice first (#947). */}
    {answer.canStart && <div className="dash-dm-tools"><NewDm onOpen={(id, draft) => { if (draft) setDrafts((all) => ({ ...all, [id]: draft })); router.replace(withChat(id), { scroll: false }); }} /></div>}
    {!isError && answer.lastSeenAt !== null && now - answer.lastSeenAt > OFFLINE_MS && <p className="app-notice dash-dm-notice" role="status"><strong>Gogo tidak tersambung</strong> sejak {dateLabel(answer.lastSeenAt)}. Pesan baru belum masuk ke sini. Balasanmu menunggu sampai Gogo kembali, paling lama 12 jam.</p>}
    {isError && <p className="app-notice dash-dm-notice" role="status">Daftar terbaru belum bisa dimuat. Halaman ini mencoba lagi sendiri.</p>}
    {!data.total && !selected ? <ListEmpty title="Belum ada DM.">Percakapan muncul di sini setelah seseorang mengirim DM ke Gogo dan menerima pemberitahuannya.</ListEmpty>
      : <div ref={top} className="dash-dm" data-open={selected !== null}>
        <div className="dash-dm-side">
          <ConversationList data={data} selected={selected} href={withChat} now={now} />
          <Pagination label="Halaman percakapan" noun="percakapan" page={data.page} pageCount={data.pageCount} pageSize={data.pageSize} total={data.total}
            onPage={(next) => list.turnPage(next, top)} onPageSize={(size) => list.go({ pageSize: size, page: 1 })} />
        </div>
        {selected ? <Thread key={selected} id={selected} back={plain} draft={drafts[selected] ?? ""} onDraft={(text) => setDrafts((all) => ({ ...all, [selected]: text }))} onClosed={() => router.replace(plain, { scroll: false })} />
          : <div className="dash-dm-pane dash-dm-none"><p>Pilih percakapan untuk membacanya.</p></div>}
      </div>}
  </>;
}

/**
 * The DMs people have with Gogo, for holders of `gogo.dms` (#929): the list, and one conversation in the URL (`?chat=`).
 * On a phone one shows at a time. Not during "Lihat sebagai": the server refuses it, as an open is logged to the viewer.
 */
export function GogoDms() {
  const viewer = useDashboardViewer();
  const viewing = useViewAs();
  if (viewing) return <ListEmpty title="DM Gogo tidak bisa dibuka saat melihat sebagai orang lain.">Kembali ke akunmu dulu untuk membacanya.</ListEmpty>;
  if (!can(viewer, "gogo.dms")) return <NoAccess permission="gogo.dms" />;
  return <Inbox />;
}
