import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { communityLinks } from "@/lib/community";
import sitemap from "./sitemap";
import TermsPage from "./ketentuan/page";

vi.mock("@/components/header", () => ({ Header: () => null }));

afterEach(cleanup);

/** The terms of use (#426), which Google's OAuth branding page links to. */
describe("/ketentuan", () => {
  it("states the date it takes effect, and is listed in the sitemap", () => {
    render(<TermsPage />);
    expect(screen.getByText(/^Berlaku sejak \d{1,2} \S+ \d{4}\./)).toBeTruthy();
    expect(sitemap().map((entry) => new URL(entry.url).pathname)).toContain("/ketentuan");
  });

  it.each([
    { rule: "GDGoC IPB is not Google", pattern: /GDGoC IPB bukan Google/ },
    // The participant profile (#458): open to non-members, and not a membership.
    { rule: "a Tech League participant profile is not a membership", pattern: /tidak menjadikannya member GDGoC IPB/ },
    // Payment (#461): the captain pays through Ngonlenin, and the site makes no refunds.
    { rule: "who processes the registration fee", pattern: /diproses Ngonlenin/ },
    { rule: "the site makes no refunds", pattern: /Website ini tidak memproses pengembalian dana/ },
    // The payment service fee (#611): the team pays it on top, it is the provider's, and neither fee is refunded.
    { rule: "the team pays the payment service fee on top", pattern: /Biaya pendaftaran belum termasuk biaya layanan pembayaran: kapten membayar keduanya/ },
    { rule: "the service fee is the payment provider's", pattern: /biaya penyedia pembayaran, bukan biaya panitia/ },
    { rule: "neither fee is refunded", pattern: /Biaya pendaftaran dan biaya layanan pembayaran yang sudah dibayar tidak dikembalikan/ },
    // Registration documents (#520): real, the member's own, and what "diterima" needs.
    { rule: "registration documents are real and the member's own", pattern: /Unggah hanya dokumen yang asli dan milik anggota yang bersangkutan/ },
    { rule: "a team is accepted once paid with every document accepted", pattern: /diterima setelah pembayarannya lunas dan semua dokumen anggotanya diterima panitia/ },
    { rule: "members keep their own work", pattern: /tetap milikmu/ },
    { rule: "Apresiasi submissions are published only with consent", pattern: /hanya kalau kamu memberi persetujuan/ },
    { rule: "which model and service answer for Gogo", pattern: /DeepSeek V4\.1 Flash lewat ExosAI/ },
    { rule: "Gogo's answers can be wrong and are not official", pattern: /bukan keputusan resmi GDGoC IPB/ },
  ])("says $rule", ({ pattern }) => {
    render(<TermsPage />);
    expect(document.body.textContent).toMatch(pattern);
  });

  it("no longer says the committee bears the payment service fee (#611)", () => {
    render(<TermsPage />);
    expect(document.body.textContent).not.toMatch(/ditanggung panitia/);
  });

  it("names no payment date, since the terms take effect before payment opens (#502)", () => {
    render(<TermsPage />);
    expect(document.body.textContent).not.toMatch(/10 Desember/);
  });

  it("links Privasi for data, and @gdgoc.ipb for questions", () => {
    render(<TermsPage />);
    const privacy = screen.getAllByRole("link", { name: "Privasi" });
    expect(privacy.length).toBeGreaterThan(0);
    for (const link of privacy) expect(link.getAttribute("href")).toBe("/privasi");
    const contact = within(screen.getByRole("heading", { level: 2, name: "Kontak" }).closest("section")!).getByRole("link", { name: "@gdgoc.ipb" });
    expect(contact.getAttribute("href")).toBe(communityLinks.instagram);
  });
});
