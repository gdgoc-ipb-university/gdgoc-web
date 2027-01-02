"use client";

import { useEffect, useRef, useState } from "react";
import { Button, Dialog, Heading, Modal, ModalOverlay } from "react-aria-components/Modal";
import { useMutation, useQuery } from "@/lib/backend/hooks";
import { api, type Answer } from "@/lib/backend/api";
import { communityLinks } from "gdgoc-api/packages/shared/src/lib/community";
import { readableError } from "@/lib/draft-session";
import { clockLabel, gatheringTimeLabel } from "gdgoc-api/packages/shared/src/lib/gathering";
import { cardPath } from "gdgoc-api/packages/shared/src/lib/member-card";
import { siteUrl } from "gdgoc-api/packages/shared/src/lib/site";
import { PixelIcon } from "../pixel-icons";
import { BackIllustration, PassArt, passFont } from "../member-card-face";
import { QrCode } from "../qr-code";
import { blockedNotice, cardImagePng } from "./card-image";
import { CardStage } from "./card-stage";
import { ConfirmDialog, Pagination, useKeptResult } from "./data-table";
import { useListParams, useServerPage } from "./list-tools";

type Card = NonNullable<Answer<typeof api.cards.mine>>;

const cardUrl = (token: string) => `${siteUrl}${cardPath(token)}`;

/** Keeps the screen on while the QR is shown, where the browser allows it. */
function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null, done = false;
    navigator.wakeLock.request("screen").then((sentinel) => { if (done) void sentinel.release(); else lock = sentinel; }).catch(() => {});
    return () => { done = true; void lock?.release(); };
  }, [active]);
}

/** The back of the card full screen for the door (#142): the head, the QR on its plate, the number and name, and the strip. */
function DoorQr({ card, open, onClose }: { card: Card; open: boolean; onClose: () => void }) {
  useWakeLock(open);
  return <ModalOverlay className="member-qr-overlay" isOpen={open} onOpenChange={(next) => { if (!next) onClose(); }} isDismissable>
    <Modal className="member-qr-modal">
      <Dialog className={`member-qr-dialog ${passFont.className}`}>
        <Button className="icon-button member-qr-close" aria-label="Tutup" onPress={onClose}><PixelIcon name="close" size={24} /></Button>
        <header className="member-qr-org">
          <PassArt name="mark" className="cr80-mark" /><Heading slot="title" className="sr-only">QR kartu anggota</Heading>
          <p className="member-qr-chapter">GDGoC IPB University</p><p className="member-qr-year">{card.period}</p>
        </header>
        <div className="member-qr-main">
          <div className="member-qr-plate"><QrCode className="member-card-qr" value={cardUrl(card.token)} label={`QR kartu anggota ${card.name}`} /></div>
          <div className="member-qr-id"><p className="member-qr-number">{card.number}</p><p className="member-qr-name">{card.name}</p></div>
        </div>
        <BackIllustration />
      </Dialog>
    </Modal>
  </ModalOverlay>;
}

/** The page's main action, on the stage. */
function DoorButton({ card }: { card: Card }) {
  const [open, setOpen] = useState(false);
  return <>
    <Button className="button button-blue" onPress={() => setOpen(true)}>Tampilkan QR<PixelIcon name="eye" size={18} /></Button>
    <DoorQr card={card} open={open} onClose={() => setOpen(false)} />
  </>;
}

async function saveCardImage(card: Card) {
  const blob = await cardImagePng({ ...card, url: cardUrl(card.token) });
  const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `kartu-anggota-${card.number}.png` });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function CardActions({ card }: { card: Card }) {
  const reissue = useMutation(api.cards.reissue);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [replaced, setReplaced] = useState(false);
  return <section className="app-panel member-card-actions" aria-labelledby="card-actions">
    <h2 id="card-actions">Di pintu masuk</h2>
    <p>Ketuk “Tampilkan QR”, lalu tunjukkan ke pengurus saat datang. Naikkan kecerahan layar jika ruangannya redup.</p>
    <div className="member-card-buttons">
      <Button className="button button-quiet" onPress={() => { setSaveError(""); saveCardImage(card).catch(() => setSaveError("Gambar kartu belum bisa dibuat di browser ini. Coba browser lain, atau tunjukkan QR dari halaman ini.")); }}>
        <PixelIcon name="download" size={18} />Simpan kartu
      </Button>
    </div>
    {saveError && <p className="field-error" role="alert">{saveError}</p>}
    <p className="app-small">Sinyal di tempat acara lemah? Simpan kartu sebagai gambar. Gambarnya memuat kedua sisi kartu, siap dicetak seukuran kartu ID (54 × 85,6 mm), dan tetap berlaku sampai kamu mengganti QR.</p>
    <h3>QR tersebar?</h3>
    <p className="app-small">Kalau QR-mu difoto atau dibagikan ke orang lain, ganti QR. QR lama langsung tidak berlaku. Nomor anggotamu tetap sama.</p>
    <Button className="button button-quiet" onPress={() => { setError(""); setConfirm(true); }}><PixelIcon name="redo" size={18} />Ganti QR</Button>
    {replaced && <p className="app-small" role="status">QR baru sudah aktif. Simpan ulang kartu jika kamu memakai gambar.</p>}
    <ConfirmDialog open={confirm} title="Ganti QR kartu?" confirmLabel="Ganti QR" danger busy={busy} error={error}
      message="QR lama, termasuk gambar kartu yang sudah disimpan dan tangkapan layarnya, langsung tidak berlaku. Nomor anggotamu tetap sama."
      onClose={() => setConfirm(false)}
      onConfirm={async () => {
        setBusy(true); setError("");
        try { await reissue({}); setConfirm(false); setReplaced(true); } catch (reason) { setError(readableError(reason)); } finally { setBusy(false); }
      }} />
  </section>;
}

const historySpec = {};

/**
 * The member's own check-ins at gatherings (#117), a page at a time (#787), with the page in the URL. Lists only; rates
 * wait for one check-in model with Catalyst (#109).
 */
function CheckInHistory() {
  const list = useListParams(historySpec);
  const { page, pageSize } = list.state;
  const { data, reloading } = useKeptResult(useQuery(api.gatherings.mine, { page, pageSize }));
  useServerPage(list, data && !reloading ? data.page : undefined);
  const top = useRef<HTMLElement>(null);
  if (!data) return null;
  return <section ref={top} className="app-panel member-card-history dash-narrow-list" aria-labelledby="history-title">
    <h2 id="history-title">Riwayat kehadiran</h2>
    {!data.total ? <p className="app-small">Kehadiranmu di rapat dan kumpul member akan tercatat di sini setelah kartumu dipindai.</p> : <>
      <ul aria-busy={reloading}>{data.rows.map((row) => <li key={row.id}><strong>{row.title}</strong><span className="app-small">{gatheringTimeLabel(row)} · {row.venue}</span><span className="app-small">Hadir {clockLabel(row.checkedInAt)}</span></li>)}</ul>
      <Pagination label="Halaman riwayat kehadiran" noun="kehadiran" page={data.page} pageCount={data.pageCount} pageSize={data.pageSize} total={data.total}
        onPage={(next) => list.turnPage(next, top)} onPageSize={(size) => list.go({ pageSize: size, page: 1 })} />
    </>}
  </section>;
}

export function MemberCardPage() {
  const ensure = useMutation(api.cards.ensure);
  const card = useQuery(api.cards.mine, {});
  const [error, setError] = useState("");
  useEffect(() => { ensure({}).catch((reason) => setError(readableError(reason))); }, [ensure]);
  const intro = <div className="dash-intro"><p className="eyebrow">AKUN</p><h1>Kartu anggota.</h1><p>Kartu untuk hadir di kegiatan GDGoC IPB, seperti rapat dan kumpul member. Event publik tetap memakai RSVP di Bevy.</p></div>;
  if (!card && error) return <>{intro}<p className="field-error" role="alert">{error}</p></>;
  const revoked = card?.status === "revoked";
  return <>
    <CardStage card={card ?? null} url={card && !revoked ? cardUrl(card.token) : null} intro={intro} back={card && (revoked
      ? <p className="member-card-notice"><strong>{blockedNotice[0]}</strong>{blockedNotice.slice(1).join(" ")}</p>
      : <QrCode className="member-card-qr" value={cardUrl(card.token)} label={`QR kartu anggota ${card.name}. Pengurus memindainya untuk mencatat kehadiran.`} />)}>
      {card && (revoked
        ? <p className="card-stage-notice" role="status"><strong>Kartu diblokir</strong>Pengurus memblokir kartu ini, jadi QR-nya tidak berlaku. Hubungi admin GDGoC IPB lewat <a href={communityLinks.instagram} target="_blank" rel="noreferrer">Instagram @gdgoc.ipb</a>.</p>
        : <DoorButton card={card} />)}
    </CardStage>
    {card && <div className="member-card-side">{!revoked && <CardActions card={card} />}<CheckInHistory /></div>}
  </>;
}
