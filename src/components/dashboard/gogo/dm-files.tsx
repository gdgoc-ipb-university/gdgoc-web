"use client";

import { useEffect, useRef, useState } from "react";
import { useDmFiles, type DmFile, type DmMessage } from "@/lib/backend/gogo-dms";
import { readableError } from "@/lib/draft-session";
import { megabytes } from "@/lib/league-submission";
import { PixelIcon } from "../../pixel-icons";

// What people attach in Gogo's DMs (#938, ADR 0030), loaded from Discord while a moderator looks at it. The inbox itself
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

/** Room for a picture on its way, as large as it will be once that is known. */
function Frame({ name, size, children }: { name: string; size: ReturnType<typeof box>; children?: React.ReactNode }) {
  return <span className="dash-dm-frame" style={size}><span className="dash-dm-frame-name" aria-hidden={Boolean(children) || undefined}><PixelIcon name="file" size={18} />{name}</span>{children}</span>;
}

/**
 * A picture that opens in full in a new tab. When it can't be loaded, its address may have expired: `refresh` asks for a
 * new one once by itself, then only on request. It answers with why it couldn't, or null.
 */
function Preview({ file, refresh }: { file: DmFile; refresh: () => Promise<string | null> }) {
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
  if (problem) return <FileName name={file.name}><small role="status">{problem}</small><button type="button" className="text-button" aria-label={`Coba lagi memuat ${file.name}`} onClick={() => void again()}>Coba lagi</button></FileName>;
  const size = box(file);
  if (asking) return <Frame name={file.name} size={size} />;
  return <a className="dash-dm-image" aria-label={`Gambar ${file.name}, buka di tab baru`} href={file.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
    <Frame name={file.name} size={size}>
      {/* eslint-disable-next-line @next/next/no-img-element -- Discord's signed address of a private file, never through our optimiser */}
      <img key={attempt} src={shown ?? file.url} alt={`Gambar ${file.name}`} decoding="async" referrerPolicy="no-referrer"
        onLoad={() => setShown(file.url)} onError={() => { if (attempt === 0) void again(); else setProblem("Gambarnya tidak bisa dimuat."); }} />
    </Frame>
  </a>;
}

/** A message's attachments: pictures in the bubble, other files as a link, stickers by name. */
export function DmFiles({ conversation, message }: { conversation: string; message: DmMessage }) {
  const { ref, near } = useNear<HTMLDivElement>();
  const query = useDmFiles(conversation, message, near);
  const refresh = async () => {
    const { error } = await query.refetch({ cancelRefetch: false });
    return error ? readableError(error) : null;
  };
  // Discord's list is matched by name, each file of it once: two can have the same name.
  const left = [...query.data ?? []];
  return <div ref={ref} className="dash-dm-files">
    {message.attachments.map((stored, index) => {
      if (stored.type === "sticker") return <FileName key={index} name={stored.name} detail="stiker" />;
      if (!query.data) return isImage(stored.type) && !query.isError ? <Frame key={index} name={stored.name} size={box({ width: null, height: null })} /> : <FileName key={index} name={stored.name} detail={stored.type} />;
      const at = left.findIndex(({ name }) => name.slice(0, 200) === stored.name);
      if (at === -1) return <FileName key={index} name={stored.name} detail="File ini sudah tidak ada di Discord." />;
      const [file] = left.splice(at, 1);
      if (isImage(file.type)) return <Preview key={file.id} file={file} refresh={refresh} />;
      return <FileName key={file.id} name={file.name} detail={[file.type, megabytes(file.size)].filter(Boolean).join(" · ")}>
        <a className="text-button" aria-label={`Buka ${file.name} di tab baru`} href={file.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Buka<PixelIcon name="external-link" size={16} /></a>
      </FileName>;
    })}
    {query.isError && !query.data && <p className="dash-dm-state" data-tone="danger" role="status">{readableError(query.error)}
      <button type="button" className="text-button" aria-label="Coba lagi memuat lampiran" disabled={query.isFetching} onClick={() => void query.refetch()}>Coba lagi</button></p>}
  </div>;
}
