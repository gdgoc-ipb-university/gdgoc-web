import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { faqText } from "@/lib/faq";
import type { LeagueLinkUrls } from "@/lib/league-status";
import { techLeague } from "@/lib/tech-league";
import { leagueFaq, techLeagueFaq } from "./content";
import { LeagueLanding } from "./landing";
import { LeagueLinks } from "./links";

// A guest, so the main button stays the one the page renders.
vi.mock("@/components/header", () => ({ useNavViewer: () => null }));

// The landing reads the date: before team registration opens.
beforeEach(() => { vi.useFakeTimers({ now: Date.parse("2026-12-01T10:00:00+07:00"), toFake: ["Date"] }); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

const none: LeagueLinkUrls = { guidebookUrl: null, rubricUrl: null, helpdeskUrl: null };
const all = { guidebookUrl: "https://example.com/guidebook", rubricUrl: "https://example.com/rubrik", helpdeskUrl: "https://example.com/helpdesk" };
const answer = (urls: LeagueLinkUrls, question: string) => leagueFaq(urls).find((item) => item.question === question)!.answer;

describe("league landing (#460)", () => {
  it("says who can enter, with no member-only wording and no registration form", () => {
    expect(techLeague).not.toHaveProperty("registrationUrl");
    const { container } = render(<LeagueLanding />);
    const text = container.textContent ?? "";
    // Who may enter is the guidebooks' rule, not "anyone"; membership in the chapter is not required.
    expect(text).toContain("Terbuka untuk siswa aktif SMA/SMK sederajat dan mahasiswa aktif D3, D4, atau S1 di Indonesia, dalam tim 2 sampai 4 orang. Tidak harus member GDGoC IPB.");
    expect(text).not.toMatch(/siapa saja|siapa pun/);
    expect(text).not.toMatch(/sebagai member|Form pendaftaran/);
    expect(screen.getByRole("link", { name: /^Daftar/ }).getAttribute("href")).toBe("/league/daftar");
    // Every link is still null, so none of their buttons shows.
    for (const name of [/guidebook/i, /rubrik/i, /helpdesk/i]) expect(screen.queryByRole("link", { name })).toBeNull();
  });

  it("shows each of the guidebook, rubric and helpdesk once it is set, opening in a new tab", () => {
    const { container, rerender } = render(<div><LeagueLinks urls={none} /></div>);
    expect(container.querySelectorAll("a")).toHaveLength(0);
    rerender(<div><LeagueLinks urls={{ ...none, rubricUrl: all.rubricUrl }} /></div>);
    expect(screen.getAllByRole("link").map((link) => link.textContent?.trim())).toEqual(["Lihat rubrik penilaian"]);
    rerender(<div><LeagueLinks urls={all} /></div>);
    const links = screen.getAllByRole("link");
    expect(links.map((link) => [link.textContent?.trim(), link.getAttribute("href"), link.getAttribute("target")])).toEqual([
      ["Baca guidebook", all.guidebookUrl, "_blank"], ["Lihat rubrik penilaian", all.rubricUrl, "_blank"], ["Tanya helpdesk", all.helpdeskUrl, "_blank"],
    ]);
  });

  it("walks through the steps in the FAQ and adds the links once set, the helpdesk in place of Instagram", () => {
    expect(techLeagueFaq).toEqual(leagueFaq(none));
    expect(faqText(answer(none, "Siapa yang bisa ikut?"))).toContain("Siapa saja, member GDGoC IPB atau bukan.");
    expect(faqText(answer(none, "Bagaimana cara mendaftar?"))).toBe("Pilih Daftar, masuk dengan akun Google, lalu lengkapi profil peserta. Mulai Senin, 7 Desember 2026, 00.00 WIB, bentuk tim atau bergabung dengan kode atau tautan undangan dari kaptenmu. Setelah tim berisi 2 sampai 4 orang dan profil semua anggota lengkap, kapten mendaftarkan tim, lalu membayar biaya pendaftaran di Dashboard Peserta.");
    expect(answer(none, "Di mana aturan lengkapnya?")).toEqual(["Di guidebook Tech League, yang ditautkan di halaman ini setelah terbit."]);
    expect(answer(none, "Saya punya pertanyaan lain.")).toContainEqual(expect.objectContaining({ text: "Instagram @gdgoc.ipb" }));

    expect(answer(all, "Di mana aturan lengkapnya?")).toEqual([
      "Di ", { text: "guidebook Tech League", href: all.guidebookUrl }, ".", " Karya dinilai dengan ", { text: "rubrik penilaian", href: all.rubricUrl }, ".",
    ]);
    expect(answer({ ...none, rubricUrl: all.rubricUrl }, "Di mana aturan lengkapnya?")).toContainEqual({ text: "rubrik penilaian", href: all.rubricUrl });
    expect(answer(all, "Saya punya pertanyaan lain.")).toEqual(["Tanyakan lewat ", { text: "helpdesk Tech League", href: all.helpdeskUrl }, "."]);
    for (const urls of [none, all]) for (const item of leagueFaq(urls)) expect(faqText(item.answer)).not.toMatch(/sebagai member|perkenalan singkat|form pendaftaran/i);
  });
});
