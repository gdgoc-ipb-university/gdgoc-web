import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PublicOprec } from "@/lib/member-oprec-status";
import { oprecClosed } from "gdgoc-api/packages/shared/src/lib/member-oprec";
import JoinPage from "./bergabung/page";
import TwibbonPage from "./twibbon/page";

// /bergabung and /twibbon while the member oprec is closed or open (#464), with the state the server would read.
const state = vi.hoisted(() => ({ oprec: { open: false, message: null } as PublicOprec }));
vi.mock("@/lib/member-oprec-status", () => ({ memberOprecStatus: async () => state.oprec }));
vi.mock("@/components/header", () => ({ Header: () => null }));
vi.mock("@/components/join-footer", () => ({ JoinFooter: () => null }));
vi.mock("@/components/twibbon/twibbon-maker", () => ({ TwibbonMaker: () => <p>Pembuat twibbon</p> }));

beforeEach(() => { state.oprec = { open: false, message: "Batch berikutnya dibuka sekitar Februari." }; });
afterEach(cleanup);

const memberCard = () => screen.getByRole("heading", { name: "Member GDGoC IPB" }).closest("li")!;
const faqData = (container: HTMLElement) => JSON.parse([...container.querySelectorAll("script[type='application/ld+json']")]
  .map((script) => script.textContent ?? "").find((text) => text.includes("FAQPage"))!);

describe("/bergabung", () => {
  it("while closed, the member card says so with the owners' message, without the sign-up", async () => {
    const { container } = render(await JoinPage());
    expect(memberCard().textContent).toContain(`${oprecClosed.title}. Batch berikutnya dibuka sekitar Februari.`);
    expect(within(memberCard()).queryByRole("link", { name: /Gabung member/ })).toBeNull();
    expect(container.querySelector("a[href='/dashboard']")).toBeNull();
    // The FAQ, and its structured data, no longer promise membership after a missed Catalyst.
    expect(JSON.stringify(faqData(container))).toContain("daftar member di batch berikutnya");
    expect(container.textContent).not.toContain("Kamu tetap bisa bergabung sebagai member");
  });

  it("while closed with no message, says the default line", async () => {
    state.oprec = { open: false, message: null };
    render(await JoinPage());
    expect(memberCard().textContent).toContain(oprecClosed.fallback);
  });

  it("while open, asks members to sign up with Google", async () => {
    state.oprec = { open: true, message: null };
    render(await JoinPage());
    expect(within(memberCard()).getByRole("link", { name: /Gabung member/ }).getAttribute("href")).toBe("/dashboard");
    expect(memberCard().textContent).not.toContain(oprecClosed.title);
  });
});

describe("/twibbon", () => {
  it("while closed, says so and offers no sign-up", async () => {
    const { container } = render(await TwibbonPage());
    const notice = screen.getByRole("region", { name: "Pendaftaran member" });
    expect(notice.textContent).toContain(`${oprecClosed.title}. Batch berikutnya dibuka sekitar Februari.`);
    expect(screen.queryByRole("link", { name: /Daftar member/ })).toBeNull();
    expect(container.querySelector("a[href='/dashboard']")).toBeNull();
  });

  it("while open, keeps the sign-up and no notice", async () => {
    state.oprec = { open: true, message: null };
    render(await TwibbonPage());
    expect(screen.queryByRole("region", { name: "Pendaftaran member" })).toBeNull();
    expect(screen.getByRole("link", { name: /Daftar member/ }).getAttribute("href")).toBe("/dashboard");
  });
});
