import { DecodeText } from "./decode-text";

/** The four Google colours a slab can take. Yellow carries ink text; the others carry white. */
export type SlabColor = "blue" | "red" | "yellow" | "green";

/**
 * The landing's titling (#311), after the chapter's feed posts: VCR OSD Mono in capitals, the accent line in white on a
 * tilted colour slab with a white border and a hard ink shadow, the other line in ink (or on a slab of its own when
 * `leadColor` is set, as in the hero). The lines stay real text in their written case; the capitals are CSS.
 * With `decode` each line can play the decode effect (#314), and with `enter` the title plays its entrance the first
 * time it scrolls into view (`src/lib/entrance.ts`).
 */
export function SlabTitle({
  as: Tag = "h2",
  id,
  lead,
  accent,
  color,
  leadColor,
  decode = false,
  enter = false,
  className = "",
}: {
  as?: "h1" | "h2";
  id?: string;
  lead: string;
  accent: string;
  color: SlabColor;
  leadColor?: SlabColor;
  decode?: boolean;
  enter?: boolean;
  className?: string;
}) {
  return (
    <Tag id={id} className={`slab-title ${className}`.trim()} data-enter={enter ? "" : undefined}>
      <span className={leadColor ? "slab-line slab" : "slab-line"} data-color={leadColor}>
        {decode ? <DecodeText>{lead}</DecodeText> : lead}
      </span>{" "}
      <span className="slab-line slab" data-color={color}>
        {decode ? <DecodeText>{accent}</DecodeText> : accent}
      </span>
    </Tag>
  );
}
