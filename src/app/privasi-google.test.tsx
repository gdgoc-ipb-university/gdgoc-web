import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { communityLinks } from "gdgoc-api/packages/shared/src/lib/community";
import PrivacyPage from "./privasi/page";

vi.mock("@/components/header", () => ({ Header: () => null }));

afterEach(cleanup);

function googleSection() {
  render(<PrivacyPage />);
  return screen.getByRole("region", { name: "Data dari akun Google" });
}

/**
 * What Google's OAuth verification asks a privacy policy to say about Google user data (#435): what is accessed, how
 * it is used, who sees it, how it is protected, how long it is kept and how to delete it, in Indonesian and English.
 */
describe("/privasi: Data dari akun Google", () => {
  it("comes first, under an anchor the landing footer links to", () => {
    const section = googleSection();
    expect(section.id).toBe("data-google");
    expect(screen.getAllByRole("heading", { level: 2 })[0].textContent).toBe("Data dari akun Google");
  });

  it("names the accounts sign-in is for, the data and the scopes, and nothing beyond them", () => {
    const text = googleSection().textContent!;
    expect(text).toMatch(/login Google hanya untuk akun member GDGoC IPB dan akun peserta Tech League/);
    expect(text).toMatch(/nama, alamat email, foto profil, dan ID akun Google-mu, lewat izin dasar openid, email, dan profile/);
    expect(text).toMatch(/tidak meminta akses ke Gmail, Drive, Kalender, kontak, atau data Google lainnya/);
  });

  it("says how it is used, and rules out ads, selling and AI training", () => {
    const text = googleSection().textContent!;
    expect(text).toMatch(/mencocokkan email dengan daftar peserta program/);
    expect(text).toMatch(/tidak memakainya untuk iklan, tidak menjualnya, dan tidak memakainya untuk melatih model AI/);
  });

  it("says who sees it, the services that run the site, and that Gogo never gets it", () => {
    const text = googleSection().textContent!;
    expect(text).toMatch(/Cloudflare untuk koneksi dan salinan cadangan/);
    expect(text).toMatch(/Google Developer Groups jika kamu menyetujuinya/);
    expect(text).toMatch(/Bot Discord Gogo tidak bisa membacanya/);
  });

  it("explains protection and the separate lifetime of backup copies", () => {
    const text = googleSection().textContent!;
    expect(text).toMatch(/token dari Google disimpan terenkripsi/);
    expect(text).toMatch(/Data disimpan selama akunmu ada/);
    expect(text).toContain("salinan cadangan yang memuatnya ikut terhapus saat masa simpannya berakhir");
  });

  it("gives the email and Instagram for deletion, and Google's page for revoking access", () => {
    const section = googleSection();
    const email = within(section).getAllByRole("link", { name: communityLinks.email });
    expect(email.map((link) => link.getAttribute("href"))).toEqual([`mailto:${communityLinks.email}`, `mailto:${communityLinks.email}`]);
    expect(within(section).getAllByRole("link", { name: "@gdgoc.ipb" }).every((link) => link.getAttribute("href") === communityLinks.instagram)).toBe(true);
    expect(within(section).getByRole("link", { name: "akun Google-mu" }).getAttribute("href")).toBe("https://myaccount.google.com/connections");
    expect(section.textContent).toMatch(/Mencabut akses tidak menghapus data yang sudah kami simpan/);
  });

  it("repeats all of it in English, marked as English", () => {
    const section = googleSection();
    const english = within(section).getByRole("heading", { level: 3, name: "Google user data" }).parentElement!;
    expect(english.getAttribute("lang")).toBe("en");
    const text = english.textContent!;
    expect(text).toMatch(/Sign in with Google only for GDGoC IPB member accounts and Tech League participant accounts/);
    expect(text).toMatch(/through the basic openid, email and profile scopes/);
    expect(text).toMatch(/do not use it for advertising, do not sell it, and do not use it to train AI models/);
    expect(text).toMatch(/The Gogo Discord bot cannot read it/);
    expect(text).toMatch(/the tokens from Google are stored encrypted/);
    expect(text).toContain("backups that contain it are deleted when their retention period ends");
    expect(within(english).getByRole("link", { name: "your Google Account" }).getAttribute("href")).toBe("https://myaccount.google.com/connections");
  });
});

describe("/privasi: contact for data requests", () => {
  it("distinguishes the AWS database, web host, private backups and anonymous measurements", () => {
    render(<PrivacyPage />);
    const section = (name: string) => screen.getByRole("heading", { level: 2, name }).closest("section")!.textContent;
    expect(section("Penyimpanan dan layanan")).toMatch(/PostgreSQL.*AWS.*Sydney.*server terpisah.*privat Cloudflare R2/);
    const visits = section("Statistik kunjungan");
    expect(visits).toMatch(/Umami tidak memakai cookie.*Do Not Track.*UTM.*Web Vitals/);
    expect(visits).toMatch(/tidak menyimpan alamat IP.*negara dan kota.*berganti setiap hari.*tidak kami bagikan atau jual/);
  });


  it("gives the email beside Instagram where the page asks members to get in touch", () => {
    render(<PrivacyPage />);
    for (const name of ["Bot Discord Gogo", "Mengubah atau menghapus data"]) {
      const section = screen.getByRole("heading", { level: 2, name }).closest("section")!;
      expect(within(section).getByRole("link", { name: communityLinks.email }).getAttribute("href")).toBe(`mailto:${communityLinks.email}`);
    }
  });
});
