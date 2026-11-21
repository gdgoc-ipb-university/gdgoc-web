import { SlabTitle, type SlabColor } from "@/components/slab-title";

/**
 * One chapter of the landing's member journey (#165). Each chapter draws its stretch of road along its top edge and
 * down one side; the sides alternate, so stacked chapters join into one road that winds down the page. The badge is
 * the chapter's level marker, sitting on the road where it enters the chapter. `color` is the chapter's own Google
 * colour, shared by the badge's number and the title's slab. The badge pops in when it is first seen (#314).
 */
export type RoadSide = "left" | "right";

export function Chapter({
  id,
  number,
  label,
  side,
  color,
  className = "",
  children,
}: {
  id: string;
  number: string;
  label: string;
  side: RoadSide;
  color: SlabColor;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className={`chapter ${className}`} data-side={side} data-color={color} data-chapter aria-labelledby={`${id}-heading`}>
      <div className="road" aria-hidden="true">
        <span className="road-top" />
        <span className="road-side" />
        <span className="road-turn road-turn-in" />
        <span className="road-turn road-turn-out" />
      </div>
      <p className="chapter-badge" data-enter="">
        <span className="chapter-number">{number}</span>
        <span className="chapter-label">{label}</span>
      </p>
      {children}
    </section>
  );
}

/**
 * A chapter's headline (#311): the first line in ink, the second on a slab in the chapter's colour. As the chapter
 * scrolls in, the first line decodes and the slab stamps (#314).
 */
export function ChapterTitle({ id, lead, accent, color }: { id: string; lead: string; accent: string; color: SlabColor }) {
  return <SlabTitle id={`${id}-heading`} className="chapter-title" lead={lead} accent={accent} color={color} decode enter />;
}
