import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { LeaguePortal } from "./portal";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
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
  it("leads the home to Daftar with one ordinary link, and hides its decoration (#548)", () => {
    render(<LeaguePortal />);
    const portal = screen.getByRole("region", { name: "Siap bertanding?" });
    expect(within(portal).getByRole("link", { name: "Terus gulir untuk daftar" }).getAttribute("href")).toBe("/league/daftar");
    // The blocks and the doorway are decoration.
    expect(portal.querySelector(".league-portal-blocks")!.getAttribute("aria-hidden")).toBe("true");
  });

  it("opens the next page on a push past the end, with the portal transition, and shows how far the push is", () => {
    render(<LeaguePortal />);
    wheel(40);
    expect(push).not.toHaveBeenCalled();
    expect(document.querySelector<HTMLElement>(".league-portal")!.style.getPropertyValue("--push")).toBe("0.4");
    wheel(70);
    expect(push).toHaveBeenCalledExactlyOnceWith("/league/daftar", { transitionTypes: ["portal"] });
    // One navigation, however long the wheel keeps turning.
    wheel(300);
    expect(push).toHaveBeenCalledTimes(1);
  });

  it("takes a key that scrolls down as a push, but not one typed into a control", () => {
    render(<><input aria-label="Kotak" /><LeaguePortal /></>);
    fireEvent.keyDown(screen.getByLabelText("Kotak"), { key: " " });
    fireEvent.keyDown(document.body, { key: "a" });
    expect(push).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: "ArrowDown" });
    expect(push).toHaveBeenCalledExactlyOnceWith("/league/daftar", { transitionTypes: ["portal"] });
  });

  it("never navigates by scrolling with the site's motion off or reduced motion asked: only the link is left", () => {
    for (const setting of [{ animated: false, reduced: false }, { animated: true, reduced: true }]) {
      Object.assign(motion, setting);
      render(<LeaguePortal />);
      wheel(500);
      fireEvent.keyDown(document.body, { key: "ArrowDown" });
      expect(push).not.toHaveBeenCalled();
      expect(screen.getByRole("link", { name: "Terus gulir untuk daftar" }).getAttribute("href")).toBe("/league/daftar");
      cleanup();
    }
  });
});
