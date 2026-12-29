"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BrandLogo } from "@/components/brand-logo";
import { useNavViewer } from "@/components/header";
import { Arrow } from "@/components/icons";
import { MotionSwitch } from "@/components/motion-switch";
import { PixelIcon } from "@/components/pixel-icons";
import { leagueHref, mainHref } from "gdgoc-api/packages/shared/src/lib/league";
import { leagueLogo } from "@/lib/league-logo";
import { teamRegistrationState } from "gdgoc-api/packages/shared/src/lib/tech-league";
import { useMinute } from "./clock";

/** The partner and sponsor page (#550), a link of its own in the header from 760 px and in the menu on phones. */
const PARTNER = { path: "/partner", label: "Partner & Sponsor", href: leagueHref("/partner") } as const;

/** The menu's links: the league's content pages, and the way back to the chapter's site. */
const LINKS = [
  { path: "/jadwal", label: "Jadwal", href: leagueHref("/jadwal") },
  { path: "/faq", label: "Tanya jawab", href: leagueHref("/faq") },
  { ...PARTNER, narrow: true },
  { path: null, label: "Situs GDGoC IPB", href: mainHref("/") },
] as const;

/**
 * The header's one button, which follows the visitor like the home's main button (#460): a guest registers, or signs
 * in once team registration has closed; someone signed in opens Dashboard Peserta. It goes by the session alone, so it
 * costs the page no query. `window` is team registration on this browser's clock, null before hydration: until it
 * opens, and before the page knows the time, a guest gets no button, since nobody signs in on the league before
 * 14.00 WIB on the first day (Aldio, 7 December 2026); the hero says when it opens.
 */
export function headerAction(signedIn: boolean, window: ReturnType<typeof teamRegistrationState> | null) {
  if (signedIn) return { label: "Dashboard Peserta", href: leagueHref("/peserta") };
  if (window === null || window === "upcoming") return null;
  return { label: window === "closed" ? "Masuk" : "Daftar", href: leagueHref("/daftar") };
}

/**
 * The league's header (#512): slim, with the chapter's logo and the Tech League wordmark side by side leading to the
 * league's home (#541, the Lead, 5 December 2026; with the lettermark before the wordmark, #545), one primary button, and a small menu that holds the other links and
 * the motion switch. The wordmark is the "Tech League" lettering of the league's logo on its 113 × 14 pixel grid
 * (`public/brand/tech-league-wordmark.svg`); the hero carries the lettermark. Phones narrower than 640 px keep the
 * wordmark alone, since the logo, the wordmark and the button do not fit together there; the menu's "Situs GDGoC IPB"
 * still leads to the chapter. The lockup never shrinks under the button: below 400 px the button drops its arrow, and
 * below 350 px a signed-in visitor sees the lettermark alone beside "Dashboard". The menu is a `<details>`, so it opens
 * without JavaScript and from the keyboard on every league page; script only closes it on Escape, on a click outside
 * and after a link is followed.
 */
export function LeagueHeader() {
  const pathname = usePathname();
  const viewer = useNavViewer();
  const now = useMinute(null);
  const action = headerAction(Boolean(viewer), now === null ? null : teamRegistrationState(now));
  const menu = useRef<HTMLDetailsElement>(null);
  const close = () => { if (menu.current) menu.current.open = false; };

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !menu.current?.open) return;
      menu.current.open = false;
      menu.current.querySelector("summary")?.focus();
    };
    const outside = (event: PointerEvent) => { if (menu.current?.open && !menu.current.contains(event.target as Node)) menu.current.open = false; };
    window.addEventListener("keydown", key);
    window.addEventListener("pointerdown", outside);
    return () => { window.removeEventListener("keydown", key); window.removeEventListener("pointerdown", outside); };
  }, []);

  return <header className="league-header" data-signed-in={viewer ? "" : undefined}>
    <Link href={leagueHref("/")} className="league-header-brand" aria-label="Tech League GDGoC IPB, beranda">
      <span className="league-header-chapter"><BrandLogo /></span>
      <span className="league-header-league">
        {/* eslint-disable-next-line @next/next/no-img-element -- the logo's own SVG, which needs no optimiser */}
        <img className="league-header-mark" src={leagueLogo.mark.src} width={leagueLogo.mark.width} height={leagueLogo.mark.height} alt="" />
        {/* eslint-disable-next-line @next/next/no-img-element -- the lettering's own SVG on its pixel grid, which needs no optimiser */}
        <img className="league-header-wordmark" src="/brand/tech-league-wordmark.svg" width={113} height={14} alt="" fetchPriority="high" />
      </span>
    </Link>
    <Link href={PARTNER.href} className="league-header-link" aria-current={pathname.replace(/\/$/, "").endsWith(PARTNER.path) ? "page" : undefined}>{PARTNER.label}</Link>
    {/* A narrow phone has room for the first word only; the link's name stays whole. */}
    {action && <Link href={action.href} className="button button-blue league-header-action" data-umami-event={action.label === "Daftar" ? "register_cta" : undefined} aria-label={viewer ? `Buka Dashboard Peserta, masuk sebagai ${viewer.firstName}` : undefined} aria-current={viewer && /\/peserta(\/|$)/.test(pathname) ? "page" : undefined}>
      {viewer ? <span>Dashboard<span className="league-header-wide"> Peserta</span></span> : action.label} <Arrow />
    </Link>}
    <details ref={menu} className="league-menu">
      <summary aria-label="Menu"><PixelIcon name="menu" size={20} /><PixelIcon name="close" size={20} /></summary>
      <nav aria-label="Navigasi Tech League">
        {LINKS.map((link) => <Link key={link.label} href={link.href} className={"narrow" in link ? "league-menu-narrow" : undefined} aria-current={link.path && pathname.replace(/\/$/, "").endsWith(link.path) ? "page" : undefined} onClick={close}>{link.label}</Link>)}
        <MotionSwitch />
      </nav>
    </details>
  </header>;
}
