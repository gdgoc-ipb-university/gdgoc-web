import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { OnboardingFlow, type Profile } from "./flow";
import { communityLinks } from "gdgoc-api/packages/shared/src/lib/community";

vi.mock("@/lib/auth-client", () => ({ authClient: { signOut: vi.fn() } }));
// Turns the paused WhatsApp group back on, as setting `whatsappGroupOpen` to true in src/lib/community.ts would.
vi.mock("gdgoc-api/packages/shared/src/lib/community", async (importOriginal) => ({ ...(await importOriginal<typeof import("gdgoc-api/packages/shared/src/lib/community")>()), whatsappGroupOpen: true }));

const viewer = { name: "Nama Google", email: "onboarding@example.com" };
const profile: Profile = { fullName: "Nama Baru", campus: "IPB University", studyProgram: "Ilmu Komputer", instagram: "teman.uji", institutionKind: null, completedAt: null, nextStep: 4, revision: 3 };

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("onboarding's community screen with the WhatsApp group open again", () => {
  it("shows the WhatsApp card beside Discord's, and says so in the copy and the artwork", () => {
    const discord = <div className="onboard-invitation"><strong>Server Discord GDGoC IPB</strong><button type="button">Hubungkan Discord</button></div>;
    const { container } = render(<OnboardingFlow viewer={viewer} profile={profile} save={vi.fn()} onComplete={vi.fn()} discord={discord} />);
    expect(screen.getByText(/Grup WhatsApp dan server Discord/)).toBeTruthy();
    expect(screen.getByRole("link", { name: /Gabung grup WhatsApp/ }).getAttribute("href")).toBe(communityLinks.whatsapp);
    expect(screen.getByRole("button", { name: "Hubungkan Discord" })).toBeTruthy();
    expect(container.querySelector(".art-card-kicker")?.textContent).toMatch(/WHATSAPP/);
  });
});
