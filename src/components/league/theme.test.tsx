import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { leagueTheme } from "@/lib/league-theme";
import { TechLeagueContent } from "./content";
import { ThemeSprite } from "./theme-sprite";

vi.mock("@/components/header", () => ({ useNavViewer: () => null }));
const motion = vi.hoisted(() => ({ animated: true, reduced: false }));
vi.mock("@/components/experience-provider", () => ({ useExperience: () => ({ animated: motion.animated }) }));

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse("2026-12-01T10:00:00+07:00"), toFake: ["Date"] });
  window.matchMedia = vi.fn(() => ({ matches: motion.reduced, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

const root = join(process.cwd(), "src");
/** The theme's rules in `globals.css`, between its opening comment and its end marker. */
const themeBlock = () => readFileSync(join(root, "app/globals.css"), "utf8").match(/League season theme \(#463\)[\s\S]*?End of the league season theme\./)![0];
const sources = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  if (statSync(path).isDirectory()) return sources(path);
  return /\.(tsx?|css)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
});

describe("Level Select on the landing (#463)", () => {
  it("frames the title in the cabinet, with the theme's name, tagline and colours, and no art", () => {
    const { container } = render(<TechLeagueContent />);
    const hero = container.querySelector<HTMLElement>(".league-hero")!;
    expect(hero.querySelector(".league-marquee")?.textContent).toBe("Level Select");
    expect(hero.querySelector("h1")?.textContent).toBe("Tech League.");
    expect(hero.querySelector(".league-tagline")?.textContent).toBe(leagueTheme.tagline);
    expect(hero.style.getPropertyValue("--theme-accent")).toBe(leagueTheme.palette.accent);
    expect(hero.querySelector("img, .league-sprite")).toBeNull();
    // The level menu stands in for the hero scene, hidden from assistive tech: the categories follow as content.
    const menu = hero.querySelector(".league-menu")!;
    expect(menu.getAttribute("aria-hidden")).toBe("true");
    expect([...menu.querySelectorAll(".league-menu-name")].map((item) => item.textContent)).toEqual(["Software Development", "UI/UX Design", "Business Plan"]);
    expect(screen.getByRole("heading", { level: 2, name: "Kategori" })).toBeTruthy();
  });

  it("divides the sections with a pixel line while the theme has no pattern", () => {
    const { container } = render(<TechLeagueContent />);
    const dividers = [...container.querySelectorAll<HTMLElement>(".league-divider")];
    // Categories, the price block, the schedule and the FAQ.
    expect(dividers.map((divider) => [divider.dataset.pattern, divider.nextElementSibling?.tagName])).toEqual([["line", "SECTION"], ["line", "SECTION"], ["line", "SECTION"], ["line", "SECTION"]]);
    expect(dividers.every((divider) => divider.getAttribute("aria-hidden") === "true")).toBe(true);
  });

  it("keeps the theme off the status box and its main button", () => {
    const { container } = render(<TechLeagueContent />);
    const status = container.querySelector<HTMLElement>(".league-status")!;
    expect(status.closest("[style]")).toBeNull();
    expect(status.querySelector("[style]")).toBeNull();
  });
});

describe("the sprite loop (#463)", () => {
  const sprite = { src: "/league/themes/x/sprite.png", frames: 6, width: 48, height: 32, x: 240, y: 100, fps: 8 };
  const playing = () => {
    const { container } = render(<ThemeSprite sprite={sprite} scene={{ width: 480, height: 200 }} />);
    const element = container.querySelector<HTMLElement>(".league-sprite")!;
    const play = element.hasAttribute("data-play");
    cleanup();
    return play;
  };

  it("plays only with the site's motion on and no reduced-motion setting", () => {
    Object.assign(motion, { animated: true, reduced: false });
    expect(playing()).toBe(true);
    Object.assign(motion, { animated: false, reduced: false });
    expect(playing()).toBe(false);
    // The visitor turned motion on, but the system still asks for reduced motion.
    Object.assign(motion, { animated: true, reduced: true });
    expect(playing()).toBe(false);
  });

  it("sits on the scene by its 1× position and loops its frames for frames ÷ fps seconds", () => {
    Object.assign(motion, { animated: true, reduced: false });
    const { container } = render(<ThemeSprite sprite={sprite} scene={{ width: 480, height: 200 }} />);
    const style = container.querySelector<HTMLElement>(".league-sprite")!.style;
    expect([style.left, style.top, style.width]).toEqual(["50%", "50%", "10%"]);
    expect([style.getPropertyValue("--sprite-frames"), style.getPropertyValue("--sprite-duration")]).toEqual(["6", "0.75s"]);
  });

  it("animates in CSS only when it plays, with the site's motion on, and never under reduced motion", () => {
    const css = themeBlock();
    const animated = [...css.matchAll(/([^{}]+)\{[^}]*\banimation:\s*league-sprite/g)].map((match) => match[1].trim());
    expect(animated).toEqual(['[data-motion="on"] .league-sprite[data-play]']);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.league-sprite \{\s*animation: none !important;/);
  });
});

describe("the theme stays at the edges (#463, PRD section 9)", () => {
  const files = sources(root).map((path) => ({ name: relative(root, path), text: readFileSync(path, "utf8") }));

  it("is read only by the landing's hero and dividers", () => {
    const readers = files.filter(({ text }) => /from "@\/lib\/league-theme"/.test(text)).map(({ name }) => name);
    expect(readers.sort()).toEqual(["components/league/theme-sprite.tsx", "components/league/theme.tsx"]);
    const colours = files.filter(({ text }) => /var\(--theme-/.test(text)).map(({ name }) => name);
    expect(colours).toEqual(["app/globals.css"]);
    const globals = readFileSync(join(root, "app/globals.css"), "utf8");
    expect(globals.replace(themeBlock(), "")).not.toMatch(/--theme-/);
  });

  it("never loads the main landing's 3D scene on the league", () => {
    const league = files.filter(({ name }) => /^(components\/league|app\/league)\//.test(name));
    expect(league.length).toBeGreaterThan(5);
    for (const { name, text } of league) expect([name, /from "(three|@\/components\/(campus-environment|dino-playground|scene-preloader|landing))"/.test(text)]).toEqual([name, false]);
  });
});
