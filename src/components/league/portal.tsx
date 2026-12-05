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
 * The portal footer (#512): a full-screen navy section that reads as a tunnel of pixel blocks in the four Google
 * colours, small by the glowing doorway at its far end and very large at the screen's edges, under a heading across
 * the middle and one link to the next page in `leaguePages`. The link is an ordinary one, so a click, a tap, Enter, a
 * screen reader and a browser without JavaScript all reach the next page; `PortalLink` adds scrolling on past the end
 * of the page while motion is on. The section is taller than the screen and its stage sticks, so the blocks travel
 * toward the doorway and the doorway grows as the visitor scrolls through that runway; still, it is the same wall of
 * blocks at rest. The chapter's ordinary links follow in a quiet footer under the composition, never over it. The
 * last page has no portal and keeps the plain footer.
 */
export function LeaguePortal({ from }: { from: LeaguePath }) {
  const next = nextLeaguePage(from);
  if (!next) return <LeagueFooter />;
  return <>
    <PortalExit>
      <section className="league-portal" aria-labelledby="league-portal-heading">
        <div className="league-portal-stage">
          <div className="league-portal-blocks" aria-hidden="true">
            {blocks.map((block, index) => <i key={index} data-color={block.color} style={{ "--x": block.x, "--y": block.y, "--w": block.width, "--h": block.height, "--to": block.to, "--light": block.light } as CSSProperties} />)}
            <span className="league-portal-door" />
          </div>
          <h2 id="league-portal-heading">{next.heading}</h2>
          <PortalLink href={next.href}>Terus gulir untuk {next.to} <Arrow down /></PortalLink>
        </div>
      </section>
    </PortalExit>
    <footer className="league-portal-foot">
      <span>Tech League · GDGoC IPB</span>
      <nav aria-label="Tautan GDGoC IPB">
        <a href={mainHref("/")}>Situs GDGoC IPB</a>
        <a href={mainHref("/privasi")}>Privasi</a>
        <a href={mainHref("/ketentuan")}>Syarat</a>
        <a href={communityLinks.instagram} target="_blank" rel="noreferrer">@gdgoc.ipb <Arrow external size={16} /></a>
        <a href={communityLinks.discord} target="_blank" rel="noreferrer">Discord <Arrow external size={16} /></a>
      </nav>
    </footer>
  </>;
}
