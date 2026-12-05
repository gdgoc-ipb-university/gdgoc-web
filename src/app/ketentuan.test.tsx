import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppreciationFooter } from "@/components/appreciation/shared";
import { LeagueFooter } from "@/components/league/footer";
import { communityLinks } from "@/lib/community";
import { indexablePaths } from "@/lib/site";
import sitemap from "./sitemap";
import TermsPage, { metadata } from "./ketentuan/page";

vi.mock("@/components/header", () => ({ Header: () => null }));

afterEach(cleanup);

/** The terms of use (#426), which Google's OAuth branding page links to. */
describe("/ketentuan", () => {
  it("is the indexable Syarat Penggunaan page, dated, with its canonical URL", () => {
    render(<TermsPage />);
    expect(screen.getByRole("heading", { level: 1, name: "Syarat Penggunaan" })).toBeTruthy();
    expect(screen.getByText(/^Berlaku sejak 6 Desember 2026\./)).toBeTruthy();
    expect(metadata.title).toBe("Syarat Penggunaan");
    expect(JSON.stringify(metadata.alternates)).toContain("/ketentuan");
    expect(indexablePaths).toContain("/ketentuan");
    expect(sitemap().map((entry) => new URL(entry.url).pathname)).toContain("/ketentuan");
  });

  it("covers who runs it, the account, fair use, members' work, Tech League, Gogo, changes and contact", () => {
    render(<TermsPage />);
    const headings = screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);
    expect(headings).toEqual(["Siapa kami", "Akun", "Memakai website dengan baik", "Kiriman dan karyamu", "Tech League", "Bot Discord Gogo", "Perubahan", "Kontak"]);
    const text = document.body.textContent!;
    expect(text).toMatch(/GDGoC IPB bukan Google: website ini, dashboard, dan Gogo dikelola relawan komunitas, bukan oleh Google/);
    expect(text).toMatch(/Kamu masuk dengan akun Google\. Akun Discord hanya bisa dihubungkan ke akunmu, tidak bisa dipakai untuk masuk/);
    expect(text).toMatch(/Satu orang memakai satu akun/);
    expect(text).toMatch(/membagikan atau meminta flag tugas/);
    expect(text).toMatch(/membagikan kode atau tautan undangan tim Tech League ke orang di luar timmu/);
    // The participant profile (#458): open to non-members, and not a membership.
    expect(text).toMatch(/Tech League terbuka untuk siapa pun, member GDGoC IPB atau bukan/);
    expect(text).toMatch(/mengisi profil peserta, yang tidak menjadikannya member GDGoC IPB/);
    expect(text).toMatch(/profil peserta dari halaman Daftar Tech League/);
    expect(text).toMatch(/Kapten mendaftarkan tim atas nama seluruh anggota, setelah menyatakan timnya sudah membaca ketentuan ini, juga guidebook jika sudah terbit/);
    // Payment (#461): once it opens, the captain pays once through Ngonlenin, exactly the price, and the site makes no
    // refunds. The terms take effect before payment opens (#502), so they name no payment date.
    expect(text).toMatch(/Begitu pembayaran dibuka di Dashboard Peserta, biaya pendaftaran dibayar sekali oleh kapten di sana sebelum batas bayar timnya, dengan QRIS atau virtual account yang diproses Ngonlenin/);
    expect(text).not.toMatch(/10 Desember/);
    expect(text).toMatch(/Bayar tepat sejumlah yang tertera/);
    expect(text).toMatch(/Website ini tidak memproses pengembalian dana/);
    expect(text).toMatch(/tetap milikmu/);
    expect(text).toMatch(/Kiriman Apresiasi dipakai untuk materi publikasi hanya kalau kamu memberi persetujuan di form-nya/);
    expect(text).toMatch(/Jawabannya bisa keliru atau tidak terbaru, dan bukan keputusan resmi GDGoC IPB/);
    expect(text).toMatch(/kalau jawaban Gogo berbeda, yang berlaku adalah info resmi itu/);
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

describe("links to the terms", () => {
  it("sit beside Privasi in the dashboard and league footers", () => {
    render(<><AppreciationFooter /><LeagueFooter /></>);
    const [dashboard, league] = screen.getAllByRole("contentinfo");
    expect(within(dashboard).getByRole("link", { name: "Syarat" }).getAttribute("href")).toBe("/ketentuan");
    expect(within(league).getByRole("link", { name: "Syarat" }).getAttribute("href")).toMatch(/\/ketentuan$/);
  });
});
