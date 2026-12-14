import type { Metadata } from "next";
import Link from "next/link";
import { Header } from "@/components/header";
import { communityLinks } from "@/lib/community";
import { canonical } from "@/lib/metadata";

/** When these terms last changed; shown at the top of the page. */
const termsUpdated = "15 Desember 2026";

export const metadata: Metadata = {
  title: "Syarat Penggunaan",
  description: "Aturan memakai website GDGoC IPB, dashboard member, Tech League, dan bot Discord Gogo: akun, penggunaan yang wajar, kiriman dan karyamu, serta kontak.",
  ...canonical("/ketentuan"),
};

export default function TermsPage() {
  return <><Header /><main id="main" className="privacy-page section-width"><p className="eyebrow">GDGOC IPB · WEBSITE & GOGO</p><h1>Syarat Penggunaan</h1>
    <p>Berlaku sejak {termsUpdated}. Halaman ini berisi aturan memakai website GDGoC IPB, termasuk dashboard member, Tech League, dan bot Discord Gogo. Dengan masuk dan memakainya, kamu menyetujui ketentuan ini. Cara kami memakai dan menyimpan datamu dijelaskan di <Link href="/privasi">Privasi</Link>.</p>
    <section><h2>Siapa kami</h2><p>Website ini dijalankan oleh GDGoC IPB University, komunitas mahasiswa yang menjadi bagian dari Google Developer Groups on Campus, jaringan komunitas developer di kampus yang didukung Google. GDGoC IPB bukan Google: website ini, dashboard, dan Gogo dikelola relawan komunitas, bukan oleh Google. Website bisa sesekali tidak tersedia, misalnya saat pemeliharaan.</p></section>
    <section><h2>Akun</h2><p>Kamu masuk dengan akun Google. Akun Discord hanya bisa dihubungkan ke akunmu, tidak bisa dipakai untuk masuk. Isi perkenalan, profil, dan profil peserta Tech League dengan benar, karena pengurus memakainya untuk keanggotaan, kartu anggota, program, dan lomba. Satu orang memakai satu akun, dan akunmu hanya untuk kamu sendiri.</p><p>Kamu bisa mengubah profilmu kapan saja dari halaman Profil di dashboard, profil peserta dari halaman Daftar Tech League, dan meminta akunmu dihapus seperti dijelaskan di <Link href="/privasi">Privasi</Link>.</p></section>
    <section><h2>Memakai website dengan baik</h2><p>Saat memakai website, dashboard, dan Gogo, kamu tidak boleh:</p><ul>
      <li>menyamar sebagai orang lain atau memakai akun orang lain;</li>
      <li>mengirim isi yang melecehkan, menghina, atau melanggar hukum, termasuk di tugas, Apresiasi, dan obrolan dengan Gogo;</li>
      <li>berbuat curang di tugas atau lomba, misalnya menyalin jawaban orang lain, membagikan atau meminta flag tugas, atau mengakali papan skor;</li>
      <li>membagikan kode atau tautan undangan tim Tech League ke orang di luar timmu;</li>
      <li>mencoba membobol, membebani, atau mengganggu website, Gogo, atau akun orang lain, termasuk mencoba membuat Gogo membocorkan data atau mengabaikan aturannya.</li>
    </ul><p>Pemilik dan admin GDGoC IPB bisa menolak kiriman, menyembunyikan skor dari papan skor, atau menonaktifkan akun yang melanggar ketentuan ini. Program dan lomba seperti Tech League dan Catalyst juga punya aturan sendiri di guidebook dan pengumumannya.</p></section>
    <section><h2>Kiriman dan karyamu</h2><p>Jawaban dan file tugas, cerita dan dokumentasi Apresiasi, serta karya yang kamu buat untuk program GDGoC IPB tetap milikmu. Dengan mengirimnya, kamu mengizinkan GDGoC IPB menyimpannya dan menampilkannya kepada orang yang perlu melihatnya, seperti penilai dan peninjau, sebagaimana dijelaskan di <Link href="/privasi">Privasi</Link>. Kiriman Apresiasi dipakai untuk materi publikasi hanya kalau kamu memberi persetujuan di form-nya. Kirim hanya hal yang memang boleh kamu bagikan, dan jangan unggah data pribadi orang lain.</p></section>
    <section><h2>Tech League</h2><p>Tech League terbuka untuk siapa pun, member GDGoC IPB atau bukan. Setiap anggota tim masuk dengan akun Google-nya sendiri dan mengisi profil peserta, yang tidak menjadikannya member GDGoC IPB. Tulis nama lengkapmu dengan benar, karena nama itu dipakai di tanda terima dan sertifikat. Satu orang hanya ada di satu tim tiap musim. Kapten mendaftarkan tim atas nama seluruh anggota, setelah menyatakan timnya sudah membaca ketentuan ini, juga guidebook jika sudah terbit. Aturan lomba, seperti syarat peserta, ukuran tim, karya, penilaian, dan tenggat, ada di guidebook Tech League dari panitia Program &amp; Development.</p><p>Begitu pembayaran dibuka di Dashboard Peserta, biaya pendaftaran dibayar sekali oleh kapten di sana sebelum batas bayar timnya, dengan QRIS atau virtual account yang diproses Ngonlenin (ngonlenin.id). Biaya pendaftaran belum termasuk biaya layanan pembayaran: kapten membayar keduanya, dan besar biaya layanan pembayaran, yang tergantung cara bayar, ditampilkan sebelum membayar. Biaya layanan pembayaran adalah biaya penyedia pembayaran, bukan biaya panitia. Bayar tepat sejumlah yang tertera, dengan kode yang ditampilkan untuk timmu. Kode bayar berlaku terbatas, dan kapten bisa membuat ulang setelah kedaluwarsa. Tim terdaftar setelah pembayaran diterima. Biaya pendaftaran dan biaya layanan pembayaran yang sudah dibayar tidak dikembalikan. Website ini tidak memproses pengembalian dana; untuk masalah pembayaran, hubungi panitia.</p><p>Selama pendaftaran dibuka, kapten mengunggah dokumen pendaftaran setiap anggota di Dashboard Peserta: bukti pelajar atau mahasiswa aktif, bukti mengikuti Instagram @gdgoc.ipb, dan bukti unggahan twibbon. Unggah hanya dokumen yang asli dan milik anggota yang bersangkutan, dengan persetujuannya. Panitia memeriksa setiap dokumen dan bisa memintanya diunggah ulang dengan menyebut alasannya. Tim dinyatakan diterima setelah pembayarannya lunas dan semua dokumen anggotanya diterima panitia, dan karya baru bisa dikumpulkan setelah semua dokumen anggota diunggah.</p></section>
    <section><h2>Bot Discord Gogo</h2><p>Gogo menjawab dengan model AI DeepSeek V4.1 Flash lewat ExosAI. Jawabannya bisa keliru atau tidak terbaru, dan bukan keputusan resmi GDGoC IPB. Info resmi tentang program, acara, tugas, dan tenggat ada di website ini dan di pengumuman pengurus; kalau jawaban Gogo berbeda, yang berlaku adalah info resmi itu. Jangan kirim data pribadi atau hal rahasia ke Gogo. Apa yang dibaca dan disimpan Gogo dijelaskan di <Link href="/privasi">Privasi</Link>.</p></section>
    <section><h2>Perubahan</h2><p>Ketentuan ini bisa berubah, misalnya saat ada fitur baru. Tanggal di bagian atas halaman ini menunjukkan kapan ketentuan ini terakhir diubah.</p></section>
    <section><h2>Kontak</h2><p>Punya pertanyaan soal ketentuan ini, atau ingin melaporkan pelanggaran? Hubungi <a href={communityLinks.instagram} target="_blank" rel="noreferrer">@gdgoc.ipb</a> di Instagram.</p></section>
    <Link className="button button-blue" href="/dashboard">Ke dashboard</Link>
  </main></>;
}
