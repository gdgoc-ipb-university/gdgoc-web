/** The four Google colours a slab can take. Yellow carries ink text; the others carry white. */
export type SlabColor = "blue" | "red" | "yellow" | "green";

/**
 * The landing's titling (#311), after the chapter's feed posts: VCR OSD Mono in capitals, the accent line in white on a
 * tilted colour slab with a white border and a hard ink shadow, the other line in ink (or on a slab of its own when
 * `leadColor` is set, as in the hero). The lines stay real text in their written case; the capitals are CSS.
 */
export function SlabTitle({
  as: Tag = "h2",
  id,
  lead,
  accent,
  color,
  leadColor,
  className = "",
}: {
  as?: "h1" | "h2";
  id?: string;
  lead: string;
  accent: string;
  color: SlabColor;
  leadColor?: SlabColor;
  className?: string;
}) {
  return (
    <Tag id={id} className={`slab-title ${className}`.trim()}>
      <span className={leadColor ? "slab-line slab" : "slab-line"} data-color={leadColor}>
        {lead}
      </span>{" "}
      <span className="slab-line slab" data-color={color}>
        {accent}
      </span>
    </Tag>
  );
}
