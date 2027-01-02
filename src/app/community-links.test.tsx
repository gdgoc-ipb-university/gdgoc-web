import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { communityLinks } from "gdgoc-api/packages/shared/src/lib/community";
import JoinPage, { metadata } from "./bergabung/page";

vi.mock("@/components/header", () => ({ Header: () => null }));
vi.mock("@/components/join-footer", () => ({ JoinFooter: () => null }));

afterEach(cleanup);

/** The chapter's Discord server through its permanent invite (#264), beside the WhatsApp group. */
describe("/bergabung", () => {
  it("says the WhatsApp group is full and points to Discord, with no invite to the group (#530)", async () => {
    render(await JoinPage());
    const card = screen.getByRole("heading", { name: "Grup WhatsApp komunitas" }).closest("li")!;
    expect(card.textContent).toMatch(/Sudah penuh/);
    expect(within(card).getByRole("link", { name: "server Discord" }).getAttribute("href")).toBe(communityLinks.discord);
    expect(document.querySelector(`a[href="${communityLinks.whatsapp}"]`)).toBeNull();
    expect(screen.queryByRole("link", { name: /Gabung grup WhatsApp/ })).toBeNull();
    expect(String(metadata.description)).not.toMatch(/WhatsApp/);
  });
});
