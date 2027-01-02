"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useQuery } from "@/lib/backend/hooks";
import { api } from "@/lib/backend/api";
import { MemberAvatar } from "@/components/member-avatar";
import { MotionSwitch } from "@/components/motion-switch";
import { PixelIcon, type PixelIconName } from "@/components/pixel-icons";
import { authClient } from "@/lib/auth-client";
import { chapterPeriod } from "gdgoc-api/packages/shared/src/lib/chapter";
import { leagueHref, mainHref } from "gdgoc-api/packages/shared/src/lib/league";
import { leagueLogo } from "@/lib/league-logo";
import { pesertaSections, type PesertaSection } from "@/lib/league-peserta";
import { techLeagueTwibbon } from "gdgoc-api/packages/shared/src/lib/tech-league";
import { PassBarcode, PassLanyard, PassSlot } from "./peserta-pass-art";
import { SignOut } from "./sign-out";
import { useViewAs } from "../view-as";

/** Who is signed in, once `league.mine` has answered: the name from the participant profile and the role in the team. */
export type PesertaAccount = { name: string; role: "Kapten" | "Anggota" | null; member: boolean };

type LeagueLink = { href: string; label: string; icon: PixelIconName };

/**
 * Dashboard Peserta's frame (#512, `docs/DESIGN.md`): the member dashboard's skeleton, a sticky sidebar beside a
 * content column, with the sidebar made into the participant's pass. A cream card hangs from a lanyard in the league's
 * four colours, inset from the page's edge, and carries the lockup, the team (`team`), the five sections as printed
 * tabs, the league's own links, a barcode and the account; the work stays on the grey-blue page beside it. On phones
 * and tablets a top bar holds the lockup and a Menu button that hangs the same pass over the page as a drawer, as the
 * member dashboard opens its sidebar; the same button, now "Tutup", closes it, and is the drawer's one close control.
 * The pass scrolls inside itself on a short screen, with the account in view.
 *
 * The frame shows at once: the section links come from the address alone, so only the account waits for
 * `league.mine` ("loading" until then). `sections` is false, and `account` null, for anyone who is about to be sent to
 * Daftar, who gets no menu. With motion on, the pass swings in once when the frame first appears; the layout keeps the
 * frame across sections, so moving between them leaves it still.
 */
export function PesertaFrame({ current, sections, account, team, footer, children }: {
  current: PesertaSection | null;
  sections: boolean;
  account: PesertaAccount | "loading" | null;
  team?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const firstLink = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (!open) return;
    firstLink.current?.focus();
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") { setOpen(false); toggle.current?.focus(); } };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [open]);
  const league: LeagueLink[] = [
    { href: leagueHref("/"), label: "Beranda Tech League", icon: "home" },
    { href: leagueHref("/jadwal"), label: "Jadwal", icon: "calendar" },
    { href: leagueHref("/faq"), label: "Tanya jawab", icon: "notebook" },
    { href: leagueHref(techLeagueTwibbon.path), label: "Twibbon", icon: "image" },
    ...(account && account !== "loading" && account.member ? [{ href: mainHref("/dashboard"), label: "Dashboard member GDGoC IPB", icon: "building" as const }] : []),
  ];
  const close = () => setOpen(false);
  const closeToToggle = () => { setOpen(false); toggle.current?.focus(); };

  return <div className="peserta-app" data-menu-open={open}>
    <a className="skip-link" href="#main">Lewati ke konten</a>
    <header className="peserta-topbar">
      <Lockup className="peserta-topbar-brand" />
      <button ref={toggle} type="button" className="peserta-menu-button" aria-expanded={open} aria-controls="peserta-rail" onClick={() => setOpen(!open)}>
        <span>{open ? "Tutup" : "Menu"}</span><PixelIcon name={open ? "close" : "menu"} size={20} />
      </button>
    </header>
    {/* Lenis takes wheel events unless an ancestor has data-lenis-prevent; this lets the pass scroll inside itself. */}
    <aside id="peserta-rail" className="peserta-rail" data-open={open} aria-label="Dashboard Peserta" data-lenis-prevent>
      <div className="peserta-hang">
        <PassLanyard />
        <div className="peserta-pass">
          <PassSlot />
          <div className="peserta-pass-body">
            <div className="peserta-pass-head">
              <Lockup className="peserta-brand" />
              <p>GDGoC IPB · {chapterPeriod.year}</p>
            </div>
            {team}
            {sections && <nav className="peserta-nav" aria-label="Menu Dashboard Peserta">
              <div className="peserta-nav-group">
                <p className="peserta-nav-heading" id="peserta-nav-tim">Peserta</p>
                <ul aria-labelledby="peserta-nav-tim">{pesertaSections.map((section, index) => <li key={section.key}>
                  <Link ref={index === 0 ? firstLink : undefined} href={leagueHref(section.path)} className="peserta-tab" aria-current={section.key === current ? "page" : undefined} onClick={close}>
                    <PixelIcon name={section.icon} size={18} />{section.label}
                  </Link>
                </li>)}</ul>
              </div>
              <div className="peserta-nav-group">
                <p className="peserta-nav-heading" id="peserta-nav-league">Tech League</p>
                <ul aria-labelledby="peserta-nav-league">{league.map((link) => <li key={link.href}>
                  <a href={link.href} className="peserta-tab peserta-tab-quiet" onClick={close}><PixelIcon name={link.icon} size={18} />{link.label}</a>
                </li>)}</ul>
              </div>
            </nav>}
          </div>
          <PassBarcode />
          <PesertaAccountBlock account={account} />
        </div>
      </div>
    </aside>
    {open && <div className="peserta-backdrop" aria-hidden="true" onClick={closeToToggle} />}
    <div className="peserta-body">
      <main id="main" className="appreciation-page league-daftar league-peserta">{children}</main>
      {footer}
    </div>
  </div>;
}

/** The league's lockup, the lettermark with its wordmark, leading to the league's home. */
function Lockup({ className }: { className: string }) {
  return <Link href={leagueHref("/")} className={className} aria-label="Tech League GDGoC IPB, beranda">
    {/* eslint-disable-next-line @next/next/no-img-element -- the logo's own SVG, which needs no optimiser */}
    <img src={leagueLogo.lockup.src} width={leagueLogo.lockup.width} height={leagueLogo.lockup.height} alt="" />
  </Link>;
}

/**
 * The account at the foot of the pass: picture, name and email, Kapten or Anggota, the motion switch (the league
 * header, which held it, is not on these pages) and signing out. While the account is read, quiet bars hold its place.
 */
function PesertaAccountBlock({ account }: { account: PesertaAccount | "loading" | null }) {
  const { data } = authClient.useSession();
  // The session is the viewer's own while viewing as someone (#804): show the participant's email, and no Google photo.
  const view = useViewAs();
  const shown = useQuery(api.auth.viewer, view ? {} : "skip");
  const user = view ? { email: shown?.email, image: null } : data?.user;
  const ready = account && account !== "loading" ? account : null;
  return <div className="peserta-account">
    {account === "loading" && <div className="peserta-account-identity" aria-hidden="true"><span className="peserta-skeleton peserta-skeleton-avatar" /><div><span className="peserta-skeleton" /><span className="peserta-skeleton peserta-skeleton-short" /></div></div>}
    {ready && <div className="peserta-account-identity">
      <MemberAvatar name={ready.name} photo={user?.image} size={36} />
      <div>
        <strong>{ready.name}</strong>
        {user?.email && <span>{user.email}</span>}
        {ready.role && <span className="peserta-role" data-role={ready.role === "Kapten" ? "captain" : "member"}>{ready.role}</span>}
      </div>
    </div>}
    <div className="peserta-account-actions"><MotionSwitch />{ready && <SignOut />}</div>
  </div>;
}
