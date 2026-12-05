"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Arrow } from "./icons";
import { BrandLogo } from "./brand-logo";
import { MotionSwitch } from "./motion-switch";
import { PixelIcon } from "./pixel-icons";
import { leagueHref, mainHref } from "@/lib/league";
import { cachedNavViewer, loadNavViewer, type NavViewer } from "@/lib/nav-viewer";

type SectionId = "community" | "explore" | "join";
/** Landing sections the scrollspy follows. A section with `href` links to its own page instead of scrolling to it. */
const SECTIONS: readonly { id: SectionId; label: string; href?: string }[] = [
  { id: "community", label: "Tentang kami", href: "/tentang" },
  { id: "explore", label: "Program", href: "/program" },
  { id: "join", label: "Bogor Run" },
];
/** Pages with no landing section, after the sections: how to join, and the member intake twibbon (#211). */
const PAGES = [
  { label: "Bergabung", href: "/bergabung" },
  { label: "Twibbon", href: "/twibbon" },
] as const;
/** The league's own links (#179): its sections, and the way back to the main site. */
const LEAGUE_LINKS = [
  { id: "jadwal", label: "Jadwal", href: leagueHref("/jadwal") },
  { id: "faq", label: "Tanya jawab", href: leagueHref("/faq") },
  { id: "site", label: "Situs GDGoC IPB", href: mainHref("/") },
];
const ACCENTS = ["blue", "red", "yellow", "green"] as const;
type Accent = (typeof ACCENTS)[number];

/** On the landing, which section is being read and which quarter of the page it is in, for the underline's colour. */
function useScrollSpy(enabled: boolean, header: React.RefObject<HTMLElement | null>) {
  const [spot, setSpot] = useState<{ active: SectionId | null; accent: Accent }>({ active: null, accent: "blue" });
  useEffect(() => {
    if (!enabled) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const { scrollY, innerHeight } = window;
      const height = document.documentElement.scrollHeight;
      // A section is "being read" once its top passes a line a third of the way down the space under the header.
      const line = (header.current?.offsetHeight ?? 0) + (innerHeight - (header.current?.offsetHeight ?? 0)) / 3;
      let active: SectionId | null = null;
      for (const { id } of SECTIONS) if ((document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) <= line) active = id;
      if (scrollY + innerHeight >= height - 2) active = SECTIONS[SECTIONS.length - 1].id; // the footer can't reach the line
      const progress = height > innerHeight ? scrollY / (height - innerHeight) : 0;
      const accent = ACCENTS[Math.min(ACCENTS.length - 1, Math.max(0, Math.floor(progress * ACCENTS.length)))];
      setSpot((current) => (current.active === active && current.accent === accent ? current : { active, accent }));
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(measure); };
    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => { cancelAnimationFrame(frame); window.removeEventListener("scroll", schedule); window.removeEventListener("resize", schedule); };
  }, [enabled, header]);
  return enabled ? spot : { active: null, accent: "blue" as Accent };
}

/** undefined while unknown, null for a guest, or the signed-in viewer. Read after hydration so the page renders the same. */
export function useNavViewer() {
  const [viewer, setViewer] = useState<NavViewer | null | undefined>(undefined);
  useEffect(() => {
    const controller = new AbortController();
    const frame = requestAnimationFrame(() => {
      const known = cachedNavViewer();
      if (known !== undefined) { setViewer(known); return; }
      loadNavViewer(controller.signal).then(setViewer, () => { /* offline or signed out elsewhere: keep the neutral button */ });
    });
    return () => { cancelAnimationFrame(frame); controller.abort(); };
  }, []);
  return viewer;
}

/**
 * The site header. On the league (`league`) it links the league's sections and the main site, and its button opens
 * Dashboard Peserta (#512) for someone signed in, or Daftar to sign in; the chapter's member dashboard is linked from
 * there and from the league's footer, under its own name.
 */
export function Header({ league = false }: { league?: boolean }) {
  const pathname = usePathname();
  const home = !league && pathname === "/";
  const inDashboard = league ? /\/peserta(\/|$)/.test(pathname) : pathname.startsWith("/dashboard");
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const bar = useRef<HTMLElement>(null);
  const { active, accent } = useScrollSpy(home, bar);
  const viewer = useNavViewer();
  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [open]);

  // Guests sign in from the dashboard's login page; members go straight in. Before the check it simply says Dashboard.
  const [name, dashboard] = league ? ["Dashboard Peserta", leagueHref(viewer ? "/peserta" : "/daftar")] : ["Dashboard", "/dashboard"];
  const cta = viewer
    ? { label: `Buka ${league ? name : "dashboard"}, masuk sebagai ${viewer.firstName}`, body: <><span className="nav-avatar" aria-hidden="true">{viewer.initial}</span><span className="nav-cta-text"><small>Hai, {viewer.firstName}</small>{name}</span></> }
    : viewer === null
      ? { label: league ? "Masuk ke Tech League dengan Google" : "Masuk ke dashboard dengan Google", body: <>Masuk <Arrow /></> }
      : { label: undefined, body: <>{name} <Arrow /></> };

  return (
    <header ref={bar} className="header">
      <Link href={league ? leagueHref("/") : "/"} className="brand" aria-label={league ? "Tech League GDGoC IPB — beranda" : "GDGoC IPB — beranda"}>
        <BrandLogo preload />
      </Link>
      <>
        {/* On phones someone signed in reaches their dashboard in one tap, without opening the menu. */}
        {viewer && <Link href={dashboard} className="nav-quick" aria-label={cta.label} aria-current={inDashboard ? "page" : undefined}><span className="nav-avatar" aria-hidden="true">{viewer.initial}</span></Link>}
        <button
          ref={trigger}
          className="menu-toggle"
          type="button"
          aria-label={open ? "Tutup menu" : "Buka menu"}
          aria-expanded={open}
          aria-controls="site-nav"
          onClick={() => setOpen(!open)}
        >
          <PixelIcon name={open ? "close" : "menu"} size={24} />
        </button>
        <nav id="site-nav" className="navigation" aria-label="Navigasi utama" data-open={open} data-accent={accent}>
          {league ? LEAGUE_LINKS.map(({ id, label, href }) => <Link key={id} href={href} onClick={() => setOpen(false)}>{label}</Link>) : <>
            {SECTIONS.map(({ id, label, href }) => (
              <Link key={id} href={href ?? (home ? `#${id}` : `/#${id}`)} aria-current={href && pathname === href ? "page" : active === id ? "location" : undefined} onClick={() => setOpen(false)}>
                {label}
              </Link>
            ))}
            {PAGES.map(({ label, href }) => <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined} onClick={() => setOpen(false)}>{label}</Link>)}
          </>}
          <MotionSwitch />
          <Link
            href={dashboard}
            className="nav-cta"
            data-viewer={viewer ? "member" : viewer === null ? "guest" : "unknown"}
            aria-label={cta.label}
            aria-current={inDashboard ? "page" : undefined}
            onClick={() => setOpen(false)}
          >
            {cta.body}
          </Link>
        </nav>
      </>
    </header>
  );
}
