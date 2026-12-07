"use client";

// Renders inside the dashboard shell's own `main`, in place of the page that failed; the sidebar stays.
export default function DashboardError({ retry }: { retry: () => void }) {
  return <div className="app-panel" role="alert"><h1>Halaman ini belum bisa dimuat.</h1><p>Periksa koneksi, lalu coba lagi. Tugas dan kiriman yang tersimpan di akunmu tetap ada.</p><button className="button button-blue" onClick={() => retry()}>Coba lagi</button></div>;
}
