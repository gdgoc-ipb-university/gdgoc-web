import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import PrivacyPage from "./privasi/page";

vi.mock("@/components/header", () => ({ Header: () => null }));

afterEach(cleanup);

/** "Lihat sebagai" on /privasi (#806, ADR 0024): staff may view the site as a member to fix a problem, read-only and logged. */
describe("/privasi: viewing the site as a member", () => {
  it("says why staff may, that it covers participants, who holds the key, and that opening a file is logged", () => {
    render(<PrivacyPage />);
    const text = screen.getByRole("heading", { level: 2, name: "Melihat situs sebagai member" }).closest("section")!.textContent!;
    for (const pattern of [
      /gagal masuk, pembayaran yang gagal, atau halaman yang tidak terbuka/, /persis seperti yang kamu lihat/,
      /member dan peserta Tech League, termasuk siswa SMA dan SMK/, /hanya dipegang pemilik GDGoC IPB, kecuali pemilik memberikannya ke peran tertentu/,
      /tidak bisa menyimpan, mengirim, membayar, mengunggah, atau mengubah apa pun atas namamu/, /bisa membuka berkas yang bisa kamu buka sendiri/, /setiap berkas yang dibuka tercatat atas nama pengurus itu/,
      /tidak bisa melihat sebagai akun yang memegang izin pengurus yang tidak ia pegang/, /berakhir sendiri paling lama setelah 60 menit dan tidak bisa diperpanjang/,
      /wajib menulis alasannya/, /tercatat di riwayat akses yang dibaca pemilik GDGoC IPB/, /Kamu tidak diberi tahu setiap kali ini terjadi/,
    ]) expect(text).toMatch(pattern);
  });
});
