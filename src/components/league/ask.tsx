import Link from "next/link";
import { PixelIcon } from "@/components/pixel-icons";
import type { FaqItem, FaqPart } from "gdgoc-api/packages/shared/src/lib/faq";
import { leagueUrl } from "gdgoc-api/packages/shared/src/lib/league";

const colors = ["blue", "red", "yellow", "green"] as const;

/** Whether a link stays in the league: a path, or a page on the league's own host. */
const own = (href: string) => href.startsWith("/") || (leagueUrl !== null && href.startsWith(`${leagueUrl}/`));

/** An answer's text and links: a league page opens in place, anything else in a new tab. */
function Answer({ parts }: { parts: readonly FaqPart[] }) {
  return parts.map((part, index) => typeof part === "string" ? part
    : own(part.href) ? <Link key={index} href={part.href}>{part.text}</Link>
    : <a key={index} href={part.href} target="_blank" rel="noreferrer">{part.text}</a>);
}

/**
 * The league's questions (#548) as a stack of cards, each numbered in a square of the four colours in turn. A card is a
 * `<details>`, so it opens from the keyboard and without script, and every answer is in the page for search engines and
 * find-in-page. Cards sharing `name` open one at a time. `first` numbers on from an earlier stack; `open` is the index
 * of a card open from the start.
 */
export function LeagueAsk({ items, name, first = 0, open }: { items: readonly FaqItem[]; name: string; first?: number; open?: number }) {
  return <div className="league-ask">{items.map((item, index) => <details key={item.question} name={name} open={index === open || undefined} data-color={colors[(first + index) % colors.length]}>
    <summary>
      <span className="league-ask-no" aria-hidden="true">{String(first + index + 1).padStart(2, "0")}</span>
      <span className="league-ask-q">{item.question}</span>
      <PixelIcon name="plus" size={20} className="league-ask-toggle" />
    </summary>
    <p className="league-ask-a"><Answer parts={item.answer} /></p>
  </details>)}</div>;
}
