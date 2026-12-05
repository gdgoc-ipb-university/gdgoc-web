import type { CSSProperties } from "react";
import { Arrow } from "@/components/icons";
import { communityLinks } from "@/lib/community";
import { mainHref } from "@/lib/league";
import { nextLeaguePage, type LeaguePath } from "@/lib/league-pages";
import { portalBlocks } from "@/lib/league-portal";
import { LeagueFooter } from "./footer";
import { PortalExit } from "./page-frame";
import { PortalLink } from "./portal-link";

const blocks = portalBlocks();

/**
 * The portal footer (#512): a full-screen navy section where pixel blocks in the four Google colours converge on a
 * glowing doorway, under a heading and one link to the next page in `leaguePages`. The link is an ordinary one, so a
 * click, a tap, Enter, a screen reader and a browser without JavaScript all reach the next page; `PortalLink` adds
 * scrolling on past the end of the page while motion is on. The footer is taller than the screen and its stage sticks,
 * so the blocks follow the scroll through that runway. The chapter's ordinary links sit in a quiet row along the
 * bottom edge: below the portal nobody would reach them, since scrolling past it leaves the page. The last page has no
 * portal and keeps the plain footer.
 */
export function LeaguePortal({ from }: { from: LeaguePath }) {
  const next = nextLeaguePage(from);
  if (!next) return <LeagueFooter />;
  return <PortalExit>
    <footer className="league-portal">
      <div className="league-portal-stage">
        <div className="league-portal-blocks" aria-hidden="true">
          {blocks.map((block, index) => <i key={index} data-color={block.color} style={{ "--x": block.x, "--y": block.y, "--size": `${block.size}px` } as CSSProperties} />)}
          <span className="league-portal-door" />
        </div>
        <h2>{next.heading}</h2>
        <PortalLink href={next.href}>Terus gulir untuk {next.to} <Arrow down /></PortalLink>
        <nav className="league-portal-links" aria-label="Tautan GDGoC IPB">
          <a href={mainHref("/")}>Situs GDGoC IPB</a>
          <a href={mainHref("/privasi")}>Privasi</a>
          <a href={mainHref("/ketentuan")}>Syarat</a>
          <a href={communityLinks.instagram} target="_blank" rel="noreferrer">@gdgoc.ipb <Arrow external size={16} /></a>
          <a href={communityLinks.discord} target="_blank" rel="noreferrer">Discord <Arrow external size={16} /></a>
        </nav>
      </div>
    </footer>
  </PortalExit>;
}
