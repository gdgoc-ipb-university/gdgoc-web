import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { communityLinks } from "@/lib/community";
import { LeaguePortal } from "./portal";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("./footer", () => ({ LeagueFooter: () => <footer data-testid="plain-footer" /> }));
const motion = vi.hoisted(() => ({ animated: true, reduced: false }));
vi.mock("@/components/experience-provider", () => ({ useExperience: () => ({ animated: motion.animated }) }));

beforeEach(() => {
  Object.assign(motion, { animated: true, reduced: false });
  window.matchMedia = vi.fn(() => ({ matches: motion.reduced, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
});
afterEach(() => { cleanup(); push.mockClear(); });

/** jsdom lays nothing out, so the page is always at its end: a wheel is a push past it. */
const wheel = (deltaY: number) => fireEvent(window, new WheelEvent("wheel", { deltaY }));

describe("the portal footer (#512)", () => {
  it("leads each page to the next with a heading and one ordinary link", () => {
    for (const [from, heading, name, href] of [["/", "Catat tanggalnya.", "Terus gulir untuk jadwal", "/league/jadwal"], ["/jadwal", "Masih ada pertanyaan?", "Terus gulir untuk tanya jawab", "/league/faq"], ["/faq", "Siap bertanding?", "Terus gulir untuk daftar", "/league/daftar"]] as const) {
      render(<LeaguePortal from={from} />);
      const portal = screen.getByRole("region", { name: heading });
      expect(within(portal).getByRole("heading", { level: 2 }).textContent).toBe(heading);
      expect(within(portal).getByRole("link", { name }).getAttribute("href")).toBe(href);
      // The blocks and the doorway are decoration: a fixed set of elements, however far the visitor scrolls.
      const blocks = portal.querySelector(".league-portal-blocks")!;
      expect(blocks.getAttribute("aria-hidden")).toBe("true");
      expect([blocks.querySelectorAll("i").length, blocks.querySelectorAll(".league-portal-door").length]).toEqual([72, 1]);
      cleanup();
    }
  });

  it("keeps the chapter's ordinary links in a quiet footer under the composition, not on it", () => {
    render(<LeaguePortal from="/" />);
    const footer = screen.getByRole("contentinfo");
    expect(footer.textContent).toContain("Tech League · GDGoC IPB");
    expect(document.querySelector(".league-portal")!.contains(footer)).toBe(false);
    expect(document.querySelector(".league-portal")!.compareDocumentPosition(footer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const links = within(within(footer).getByRole("navigation", { name: "Tautan GDGoC IPB" })).getAllByRole("link");
    expect(links.map((link) => [link.textContent?.trim(), link.getAttribute("href")])).toEqual([
      ["Situs GDGoC IPB", "/"], ["Privasi", "/privasi"], ["Syarat", "/ketentuan"], ["@gdgoc.ipb", communityLinks.instagram], ["Discord", communityLinks.discord],
    ]);
  });

  it("is the plain footer on the last page", () => {
    render(<LeaguePortal from="/daftar" />);
    expect(screen.getByTestId("plain-footer")).toBeTruthy();
    expect(document.querySelector(".league-portal")).toBeNull();
  });

  it("opens the next page on a push past the end, with the portal transition, and shows how far the push is", () => {
    render(<LeaguePortal from="/" />);
    wheel(40);
    expect(push).not.toHaveBeenCalled();
    expect(document.querySelector<HTMLElement>(".league-portal")!.style.getPropertyValue("--push")).toBe("0.4");
    wheel(70);
    expect(push).toHaveBeenCalledExactlyOnceWith("/league/jadwal", { transitionTypes: ["portal"] });
    // One navigation, however long the wheel keeps turning.
    wheel(300);
    expect(push).toHaveBeenCalledTimes(1);
  });

  it("takes a key that scrolls down as a push, but not one typed into a control", () => {
    render(<><input aria-label="Kotak" /><LeaguePortal from="/jadwal" /></>);
    fireEvent.keyDown(screen.getByLabelText("Kotak"), { key: " " });
    fireEvent.keyDown(document.body, { key: "a" });
    expect(push).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: "ArrowDown" });
    expect(push).toHaveBeenCalledExactlyOnceWith("/league/faq", { transitionTypes: ["portal"] });
  });

  it("never navigates by scrolling with the site's motion off or reduced motion asked: only the link is left", () => {
    for (const setting of [{ animated: false, reduced: false }, { animated: true, reduced: true }]) {
      Object.assign(motion, setting);
      render(<LeaguePortal from="/" />);
      wheel(500);
      fireEvent.keyDown(document.body, { key: "ArrowDown" });
      expect(push).not.toHaveBeenCalled();
      expect(screen.getByRole("link", { name: "Terus gulir untuk jadwal" }).getAttribute("href")).toBe("/league/jadwal");
      cleanup();
    }
  });
});
