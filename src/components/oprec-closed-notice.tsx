import { Arrow } from "./icons";
import { communityLinks } from "gdgoc-api/packages/shared/src/lib/community";
import { closedMessage, oprecClosed } from "gdgoc-api/packages/shared/src/lib/member-oprec";

/**
 * The member oprec is closed (#464): the owners' message, or the default line, and where the next batch is announced.
 * For `/bergabung`'s member card and `/twibbon`; the page around it gives the heading.
 */
export function OprecClosedNotice({ message }: { message: string | null }) {
  return <>
    <p className="oprec-closed-text"><strong>{oprecClosed.title}.</strong> {closedMessage(message)}</p>
    <div className="oprec-closed-links">
      <a className="button button-blue" href={communityLinks.instagram} target="_blank" rel="noreferrer">Ikuti Instagram @gdgoc.ipb <Arrow external /></a>
      <a className="button button-quiet" href={communityLinks.discord} target="_blank" rel="noreferrer">Gabung server Discord <Arrow external /></a>
    </div>
  </>;
}
