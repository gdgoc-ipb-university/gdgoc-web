"use client";

import { useEffect, useRef, useState } from "react";
import { useDmFiles, type DmFile, type DmMessage, type DmSticker } from "@/lib/backend/gogo-dms";
import { readableError } from "@/lib/draft-session";
import { megabytes } from "gdgoc-api/packages/shared/src/lib/league-submission";
import { useExperience } from "../../experience-provider";
import { PixelIcon } from "../../pixel-icons";

// What people attach in Gogo's DMs, stickers included (#938, #944, ADR 0030), loaded from Discord while a moderator looks at it. The inbox itself
// has only each file's name and type.

/** Formats a browser shows as a still or moving picture. Never SVG or HTML, which can carry a script. */
const imageTypes = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const isImage = (type: string | null) => type !== null && imageTypes.includes(type.split(";")[0].trim().toLowerCase());

/** The largest preview, in CSS pixels, and the thinnest: past these ratios it shows a part, the top for a tall one. */
const MAX_WIDTH = 320, MAX_HEIGHT = 280, MIN_SIDE = 48, TALLEST = 1 / 2, WIDEST = 4;
/** The preview's box, known from the dimensions before the picture itself arrives. */
function box({ width, height }: { width: number | null; height: number | null }) {
  if (!width || !height) return { width: 240, aspectRatio: "4 / 3" };
  const ratio = Math.min(WIDEST, Math.max(TALLEST, width / height));
  return { width: Math.max(MIN_SIDE, Math.round(Math.min(MAX_WIDTH, width, MAX_HEIGHT * ratio, height * ratio))), aspectRatio: String(ratio) };
}

/** Whether an element has been near the visible part of the thread; it stays true, so what was shown isn't dropped. */
function useNear<T extends Element>() {
  const ref = useRef<T>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || near) return;
    const observer = new IntersectionObserver((entries) => { if (entries.some(({ isIntersecting }) => isIntersecting)) setNear(true); }, { root: el.closest(".dash-dm-thread"), rootMargin: "400px 0px" });
    observer.observe(el);
    return () => observer.disconnect();
  }, [near]);
  return { ref, near };
}

function FileName({ name, detail, children }: { name: string; detail?: string | null; children?: React.ReactNode }) {
  return <p className="dash-dm-file"><PixelIcon name="file" size={18} /><span>{name}{detail && <small>{detail}</small>}{children}</span></p>;
}

/** Room for a picture on its way, as large as it will be once that is known. `bare` leaves only the picture, whose see-through parts would show the rest. */
function Frame({ name, size, bare = false, children }: { name: string; size: ReturnType<typeof box>; bare?: boolean; children?: React.ReactNode }) {
  return <span className="dash-dm-frame" data-bare={bare || undefined} style={size}>{!bare && <span className="dash-dm-frame-name" aria-hidden={Boolean(children) || undefined}><PixelIcon name="file" size={18} />{name}</span>}{children}</span>;
}

/**
 * A picture from Discord. When it can't be loaded, its address may have expired: `refresh` asks for a new one once by
 * itself, then only on request. It answers with why it couldn't, or null. `otherwise` is offered beside trying again.
 */
function Picture({ name, alt, url, size, sticker = false, refresh, otherwise }: { name: string; alt: string; url: string; size: ReturnType<typeof box>; sticker?: boolean; refresh: () => Promise<string | null>; otherwise?: React.ReactNode }) {
  const [attempt, setAttempt] = useState(0);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // Once shown it keeps its address, so a fresh one later doesn't load the same picture again.
  const [shown, setShown] = useState<string | null>(null);
  async function again() {
    setAsking(true); setProblem(null);
    const reason = await refresh();
    setAsking(false);
    if (reason) setProblem(reason); else setAttempt((count) => count + 1);
  }
  if (problem) return <FileName name={name} detail={sticker ? "stiker" : null}><small role="status">{problem}</small><button type="button" className="text-button" aria-label={`Coba lagi memuat ${name}`} onClick={() => void again()}>Coba lagi</button>{otherwise}</FileName>;
  if (asking) return <Frame name={name} size={size} />;
  const picture = <Frame name={name} size={size} bare={sticker && shown !== null}>
    {/* eslint-disable-next-line @next/next/no-img-element -- Discord's address of a private file or a sticker, never through our optimiser */}
    <img key={attempt} src={shown ?? url} alt={alt} decoding="async" referrerPolicy="no-referrer"
      onLoad={() => setShown(url)} onError={() => { setShown(null); if (attempt === 0) void again(); else setProblem("Gambarnya tidak bisa dimuat."); }} />
  </Frame>;
  return sticker ? picture : <a className="dash-dm-image" aria-label={`${alt}, buka di tab baru`} href={url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">{picture}</a>;
}

/** Stickers are square, and Discord shows them at this size too. */
const STICKER_BOX = { width: 160, aspectRatio: "1" };

/** A sticker (#944), still while motion is off. Discord has no picture of a Lottie one, so that keeps its name. */
function Sticker({ sticker, refresh }: { sticker: DmSticker; refresh: () => Promise<string | null> }) {
  const { animated } = useExperience();
  const [moving, setMoving] = useState(false);
  const url = animated || moving ? sticker.url : sticker.still;
  if (!url) return <FileName name={sticker.name} detail="stiker animasi, Discord tidak menyediakan gambarnya" />;
  return <Picture key={url} name={sticker.name} alt={`Stiker ${sticker.name}`} url={url} size={STICKER_BOX} sticker refresh={refresh}
    otherwise={url === sticker.still && <button type="button" className="text-button" onClick={() => setMoving(true)}>Tampilkan yang bergerak</button>} />;
}

/** A message's attachments: pictures and stickers in the bubble, other files as a link. */
export function DmFiles({ conversation, message }: { conversation: string; message: DmMessage }) {
  const { ref, near } = useNear<HTMLDivElement>();
  const query = useDmFiles(conversation, message, near);
  const refresh = async () => {
    const { error } = await query.refetch({ cancelRefetch: false });
    return error ? readableError(error) : null;
  };
  // Discord's list is matched by name, each file of it once: two can have the same name.
  const files: DmFile[] = [], stickers: DmSticker[] = [];
  for (const each of query.data ?? []) if (each.kind === "sticker") stickers.push(each); else files.push(each);
  const take = <T extends { name: string }>(left: T[], name: string): T | undefined => {
    const at = left.findIndex((each) => each.name.slice(0, 200) === name);
    return at === -1 ? undefined : left.splice(at, 1)[0];
  };
  return <div ref={ref} className="dash-dm-files">
    {message.attachments.map((stored, index) => {
      if (stored.type === "sticker") {
        const sticker = take(stickers, stored.name);
        if (sticker) return <Sticker key={index} sticker={sticker} refresh={refresh} />;
        return query.data || query.isError ? <FileName key={index} name={stored.name} detail="stiker" /> : <Frame key={index} name={stored.name} size={STICKER_BOX} />;
      }
      if (!query.data) return isImage(stored.type) && !query.isError ? <Frame key={index} name={stored.name} size={box({ width: null, height: null })} /> : <FileName key={index} name={stored.name} detail={stored.type} />;
      const file = take(files, stored.name);
      if (!file) return <FileName key={index} name={stored.name} detail="File ini sudah tidak ada di Discord." />;
      if (isImage(file.type)) return <Picture key={file.id} name={file.name} alt={`Gambar ${file.name}`} url={file.url} size={box(file)} refresh={refresh} />;
      return <FileName key={file.id} name={file.name} detail={[file.type, megabytes(file.size)].filter(Boolean).join(" · ")}>
        <a className="text-button" aria-label={`Buka ${file.name} di tab baru`} href={file.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Buka<PixelIcon name="external-link" size={16} /></a>
      </FileName>;
    })}
    {query.isError && !query.data && <p className="dash-dm-state" data-tone="danger" role="status">{readableError(query.error)}
      <button type="button" className="text-button" aria-label="Coba lagi memuat lampiran" disabled={query.isFetching} onClick={() => void query.refetch()}>Coba lagi</button></p>}
  </div>;
}
