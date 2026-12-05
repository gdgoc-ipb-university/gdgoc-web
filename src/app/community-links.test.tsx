import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { communityLinks } from "@/lib/community";
import JoinPage, { metadata } from "./bergabung/page";

vi.mock("@/components/header", () => ({ Header: () => null }));
vi.mock("@/components/join-footer", () => ({ JoinFooter: () => null }));

afterEach(cleanup);

/** The chapter's Discord server through its permanent invite (#264), beside the WhatsApp group. */
describe("/bergabung", () => {
  it("has a Server Discord card beside the WhatsApp group, opening the permanent invite in a new tab", async () => {
    render(await JoinPage());
    const cards = within(screen.getByRole("region", { name: "Gabung sekarang" })).getAllByRole("listitem");
    expect(cards.map((card) => within(card).getByRole("heading").textContent)).toEqual(["Member GDGoC IPB", "Grup WhatsApp komunitas", "Server Discord"]);
    const invite = within(cards[2]).getByRole("link", { name: "Gabung server Discord" });
    expect(invite.getAttribute("href")).toBe(communityLinks.discord);
    expect(invite.getAttribute("target")).toBe("_blank");
    expect(invite.getAttribute("rel")).toBe("noreferrer");
  });

  it("doesn't promise roles or member-only channels through the invite", async () => {
    render(await JoinPage());
    const card = screen.getByRole("heading", { name: "Server Discord" }).closest("li")!;
    expect(card.textContent).not.toMatch(/role|peran|khusus member/i);
  });

  it("says the WhatsApp group is full and points to Discord, with no invite to the group (#530)", async () => {
    render(await JoinPage());
    const card = screen.getByRole("heading", { name: "Grup WhatsApp komunitas" }).closest("li")!;
    expect(card.textContent).toMatch(/Sudah penuh\. WhatsApp Community hanya bisa menampung 2\.000 anggota/);
    expect(within(card).getByRole("link", { name: "server Discord" }).getAttribute("href")).toBe(communityLinks.discord);
    expect(document.querySelector(`a[href="${communityLinks.whatsapp}"]`)).toBeNull();
    expect(screen.queryByRole("link", { name: /Gabung grup WhatsApp/ })).toBeNull();
    expect(String(metadata.description)).not.toMatch(/WhatsApp/);
    expect(screen.getByText(/Daftar jadi member serta bergabung di server Discord tidak dipungut biaya/)).toBeTruthy();
  });
});
