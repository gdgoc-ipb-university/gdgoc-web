import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { communityLinks } from "@/lib/community";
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
    expect(text).toMatch(/Website ini memakai login Google hanya untuk akun member GDGoC IPB dan akun peserta Tech League\./);
    expect(text).toMatch(/This site uses Sign in with Google only for GDGoC IPB member accounts and Tech League participant accounts\./);
    expect(text).toMatch(/Google memberi kami nama, alamat email, foto profil, dan ID akun Google-mu, lewat izin dasar openid, email, dan profile/);
    expect(text).toMatch(/Kami tidak meminta akses ke Gmail, Drive, Kalender, kontak, atau data Google lainnya/);
  });

  it("says how it is used, and rules out ads, selling and AI training", () => {
    const text = googleSection().textContent!;
    expect(text).toMatch(/mencocokkan email dengan daftar peserta program dan kapten tim Tech League/);
    expect(text).toMatch(/Kami tidak memakainya untuk iklan, tidak menjualnya, dan tidak memakainya untuk melatih model AI/);
  });

  it("says who sees it, the services that run the site, and that Gogo never gets it", () => {
    const text = googleSection().textContent!;
    expect(text).toMatch(/server yang dikelola GDGoC IPB, serta Cloudflare untuk koneksi dan salinan cadangan/);
    expect(text).toMatch(/Google Developer Groups jika kamu menyetujuinya di form pendaftaran program/);
    expect(text).toMatch(/Bot Discord Gogo tidak bisa membacanya, jadi data ini tidak pernah dikirim ke Anthropic/);
  });

  it("says how it is protected, kept and deleted, with backups gone within 30 days", () => {
    const text = googleSection().textContent!;
    expect(text).toMatch(/Koneksi selalu lewat HTTPS, akses dibatasi sesuai peran, dan token dari Google disimpan terenkripsi/);
    expect(text).toMatch(/Data disimpan selama akunmu ada/);
    expect(text).toMatch(/salinan cadangan yang memuatnya ikut terhapus paling lama 30 hari kemudian/);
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
    expect(text).toMatch(/Google shares your name, email address, profile photo and Google account ID with us, through the basic openid, email and profile scopes/);
    expect(text).toMatch(/We do not use it for advertising, do not sell it, and do not use it to train AI models/);
    expect(text).toMatch(/The Gogo Discord bot cannot read it, so it is never sent to Anthropic/);
    expect(text).toMatch(/the tokens from Google are stored encrypted/);
    expect(text).toMatch(/backups that contain it are deleted within 30 days/);
    expect(within(english).getByRole("link", { name: "your Google Account" }).getAttribute("href")).toBe("https://myaccount.google.com/connections");
  });
});

describe("/privasi: contact for data requests", () => {
  it("says backups in R2 are deleted 30 days after they are made", () => {
    render(<PrivacyPage />);
    const storage = screen.getByRole("heading", { level: 2, name: "Penyimpanan dan layanan" }).closest("section")!;
    expect(storage.textContent).toMatch(/salinan cadangan database disimpan di Cloudflare R2 lalu dihapus otomatis 30 hari setelah dibuat/);
  });


  it("gives the email beside Instagram where the page asks members to get in touch", () => {
    render(<PrivacyPage />);
    for (const name of ["Bot Discord Gogo", "Mengubah atau menghapus data"]) {
      const section = screen.getByRole("heading", { level: 2, name }).closest("section")!;
      expect(within(section).getByRole("link", { name: communityLinks.email }).getAttribute("href")).toBe(`mailto:${communityLinks.email}`);
    }
  });
});
