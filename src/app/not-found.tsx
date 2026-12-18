import Link from "next/link";
import { privateMetadata } from "@/lib/metadata";

export const metadata = privateMetadata("chapter", "Halaman Tidak Ditemukan", "Periksa kembali alamat halaman atau kembali ke beranda.");

export default function NotFound() {
  return <main id="main" className="privacy-page section-width">
    <h1>Halaman tidak ditemukan.</h1>
    <p>Periksa kembali alamatnya atau <Link href="/">kembali ke beranda</Link>.</p>
  </main>;
}
