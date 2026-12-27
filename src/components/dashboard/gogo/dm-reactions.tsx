"use client";

import { useState } from "react";
import type { DmEmoji } from "gdgoc-api/packages/shared/gogo-dm";
import type { DmMessage } from "@/lib/backend/gogo-dms";
import { useExperience } from "../../experience-provider";

/** A server's own emoji, from Discord, or its name when that can't be loaded. Discord gives a deleted one no name. */
function CustomEmoji({ emoji: { id, name, animated: moves } }: { emoji: DmEmoji }) {
  const { animated } = useExperience();
  const [failed, setFailed] = useState(false);
  const label = `:${name || "emoji"}:`;
  if (failed) return <span className="dash-dm-emoji-name">{label}</span>;
  // eslint-disable-next-line @next/next/no-img-element -- a tiny picture on Discord's CDN, never through our optimiser
  return <img src={`https://cdn.discordapp.com/emojis/${id}.webp?size=48${moves && animated ? "&animated=true" : ""}`} alt={label} width={20} height={20} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} />;
}

/** The reactions on a message (#945): each emoji with who gave it, in words. View only. */
export function DmReactions({ reactions, person }: { reactions: DmMessage["reactions"]; person: string }) {
  if (!reactions.length) return null;
  return <ul className="dash-dm-reactions" aria-label="Reaksi">{reactions.map((reaction) => <li key={reaction.id ?? reaction.name}>
    {reaction.id ? <CustomEmoji emoji={reaction} /> : <span className="dash-dm-emoji">{reaction.name}</span>}{" "}
    <span className="dash-dm-reactors">{reaction.by.includes("person") && <span dir="auto">{person}</span>}{reaction.by.length > 1 && " dan "}{reaction.by.includes("gogo") && "Gogo"}</span>
  </li>)}</ul>;
}
