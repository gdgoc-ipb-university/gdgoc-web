import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import { getFunctionName, type FunctionReference } from "convex/server";
import { documentProgress, type DocumentReview } from "@/lib/league-document";
import { PesertaShell, PesertaStatus } from "./peserta";
import { PesertaDocuments } from "./peserta-sections";

// Dokumen on Dashboard Peserta (#520) against a fake backend: every state of the section, for the captain and a teammate.
const queries: Record<string, unknown> = {};
const calls: [string, unknown][] = [];
const answers: Record<string, (args: never) => unknown> = {};
const call = (ref: FunctionReference<"mutation" | "action">) => async (args: unknown) => {
  const name = getFunctionName(ref);
  calls.push([name, args]);
  return answers[name]?.(args as never) ?? null;
};
let pathname = "/league/peserta/dokumen";
vi.mock("next/navigation", () => ({ usePathname: () => pathname, useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));
vi.mock("@/lib/backend/hooks", () => ({
  useBackendAuth: () => ({ isLoading: false, isAuthenticated: true }),
  useQuery: (ref: FunctionReference<"query">, args: unknown) => args === "skip" ? undefined : queries[getFunctionName(ref)],
  useMutation: (ref: FunctionReference<"mutation">) => call(ref),
  useAction: (ref: FunctionReference<"action">) => call(ref),
}));
vi.mock("@/lib/auth-client", () => ({ authClient: { signOut: vi.fn(), useSession: () => ({ data: { user: { email: "rania@example.com", image: null } } }) } }));
const puts: [string, string][] = [];
/** How many of the next PUTs fail as a dropped connection does (XHR reports status 0). */
let putFails = 0;
vi.mock("@/lib/upload", () => ({ putFile: vi.fn(async (url: string, _file: Blob, type: string, onProgress: (fraction: number) => void) => {
  if (putFails > 0) { putFails -= 1; throw Object.assign(new Error("Unggahan gagal. Periksa koneksi, lalu coba lagi."), { status: 0 }); }
  puts.push([url, type]); onProgress(1);
}) }));
// A picture over the limit shrinks to exactly 1 MB here; jsdom has no canvas to encode with.
vi.mock("@/lib/league-image", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/league-image")>();
  return { ...real, fitImage: (file: File, limit: number) => real.fitImage(file, limit, async () => new Blob([new Uint8Array(1024 * 1024)], { type: "image/jpeg" })) };
});
// The real steps wait one to four seconds between tries; `instant` runs each once, so "Coba lagi" can be reached.
let instant = false;
vi.mock("@/lib/league-upload", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/league-upload")>();
  return { ...real, uploadStep: <T,>(send: () => Promise<T>, signal: AbortSignal, waiting: (attempt: number) => void) => instant ? send() : real.uploadStep(send, signal, waiting) };
});

type States = [DocumentReview | null, DocumentReview | null, DocumentReview | null];
const kinds = ["pelajar", "instagram", "twibbon"];
const profile = { fullName: "Rania Putri", institutionKind: "campus", campus: "IPB University", studyProgram: "Ilmu Komputer" } as const;
const people = [{ _id: "m1", name: "Rania Putri", captain: true }, { _id: "m2", name: "Bima Sakti", captain: false }];
/** `league.mine` and `leagueDocuments.current` for one team, from each member's three review states, seen by the captain or by Bima. */
function data(states: States[], { captain = true, paid = true, reason = "Fotonya buram.", uploadsReady = true, team = true, works = { submittedAt: null as number | null, changed: false } } = {}) {
  const you = captain ? "m1" : "m2";
  const progress = documentProgress(states);
  const members = people.map((person, index) => ({
    ...person, you: person._id === you,
    documents: states[index].map((review, at) => ({
      kind: kinds[at], review, reason: review === "again" ? reason : null, uploadedAt: review ? Date.parse("2026-12-09T08:00:00+07:00") : null,
      file: review && (captain || person._id === you) ? { documentId: `d-${person._id}-${kinds[at]}`, name: `${kinds[at]}.jpg`, size: 734_003 } : null,
    })),
  }));
  const accepted = progress.complete && paid;
  return {
    mine: {
      eligible: true as const, openEarly: false, paymentConfigured: true, paymentTest: false, submissionsOpenEarly: false, submissionsClosesAt: Date.parse("2027-01-06T23:59:59.999+07:00"), documentsClosesAt: Date.parse("2027-01-04T23:59:59.999+07:00"), member: false, profile,
      team: team ? {
        _id: "t1", name: "Tim Hujan", track: "software", trackName: "Software Development", captain, inviteCode: null, trackLocked: false, standing: "complete", size: { min: 2, max: 4 }, lock: null, registration: null,
        paid: paid ? { amount: 71281, price: 69000, fee: 2281, paidAt: 1, reference: "TL23456789ABCDEFGHJK", method: "qris" } : null, documents: progress, accepted, works,
        members: people.map((person) => ({ ...person, you: person._id === you, joinedAt: 1, profile: true })),
      } : null,
    },
    current: { early: false, closesAt: Date.parse("2027-01-04T23:59:59.999+07:00"), uploadsReady, captain, progress, accepted, members },
  };
}
function show(states: States[], options?: Parameters<typeof data>[1]) {
  const { mine, current } = data(states, options);
  queries["league:mine"] = mine;
  queries["leagueDocuments:current"] = current;
  return render(<PesertaShell><PesertaDocuments /></PesertaShell>);
}
const section = () => screen.getByRole("region", { name: "Dokumen pendaftaran" });
const accessible = async (container: HTMLElement) => {
  const result = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map(({ id, nodes }) => ({ id, elements: nodes.map((node) => node.html) }))).toEqual([]);
};
const at = (iso: string) => vi.setSystemTime(Date.parse(iso));
const none: States = [null, null, null];

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); at("2026-12-10T10:00:00+07:00"); });
afterEach(() => { cleanup(); vi.useRealTimers(); calls.length = 0; puts.length = 0; putFails = 0; instant = false; for (const key of Object.keys(answers)) delete answers[key]; for (const key of Object.keys(queries)) delete queries[key]; });

describe("Dokumen", () => {
  it("says when it opens and what to prepare before registration opens, with nothing to press", async () => {
    at("2026-12-06T09:30:00+07:00");
    const { container } = show([none, none]);
    expect(section().textContent).toContain("Dibuka 7 Desember 2026");
    expect(section().textContent).toContain("Dibuka Senin, 7 Desember 2026, 14.00 WIB");
    expect(section().textContent).toContain("Tim Hujan berisi 2 anggota.");
    expect(within(section()).getAllByRole("listitem").map((item) => item.textContent?.split(".")[0])).toEqual(["Bukti pelajar atau mahasiswa aktif", "Bukti mengikuti Instagram @gdgoc", "Bukti unggahan twibbon"]);
    // The twibbon proof leads to the league's twibbon maker (#512).
    expect(within(section()).getByRole("link", { name: "Buat twibbon" }).getAttribute("href")).toBe("/league/twibbon");
    expect(section().querySelector("input, button")).toBeNull();
    await accessible(container);
    cleanup();
    show([none, none], { team: false });
    expect(within(section()).getByRole("link", { name: "Bentuk atau gabung ke tim di Status Tim" }).getAttribute("href")).toBe("/league/peserta");
  });

  it("gives the captain one file field per member and document, except an accepted one, and the reason for one asked again", async () => {
    const { container } = show([["accepted", "waiting", null], ["again", null, null]]);
    expect(section().textContent).toContain("Diminta ulang");
    expect(section().textContent).toContain("1 dokumen diminta ulang. Baca alasan panitia di bawah, lalu unggah berkas penggantinya.");
    expect(section().textContent).toContain("Sebelum Senin, 4 Januari 2027, 23.59 WIB");
    const bima = within(section()).getByRole("region", { name: "Bima Sakti" });
    expect(bima.textContent).toContain("Alasan panitia: Fotonya buram.");
    expect([...section().querySelectorAll('input[type="file"]')].map((input) => input.getAttribute("aria-label"))).toEqual([
      "Bukti mengikuti Instagram @gdgoc.ipb untuk Rania Putri", "Bukti unggahan twibbon untuk Rania Putri",
      "Bukti pelajar atau mahasiswa aktif untuk Bima Sakti", "Bukti mengikuti Instagram @gdgoc.ipb untuk Bima Sakti", "Bukti unggahan twibbon untuk Bima Sakti",
    ]);
    expect(within(section()).getByRole("region", { name: "Rania Putri (kamu) · kapten" }).textContent).toContain("1 dari 3 dokumen diterima.");
    expect(within(section()).getByRole("link", { name: "Kebijakan Privasi" })).toBeTruthy();
    await accessible(container);
  });

  it("uploads a chosen file for that member straight to the signed address, and shows what the server refused", async () => {
    show([none, none]);
    answers["leagueDocuments:request"] = () => ({ documentId: "d9", url: "https://bucket.example/put?sig=1" });
    answers["leagueDocuments:confirm"] = () => ({ error: "Isi berkas ini bukan JPG. Simpan ulang dalam format itu, lalu unggah lagi." });
    const field = screen.getByLabelText("Bukti unggahan twibbon untuk Bima Sakti");
    fireEvent.change(field, { target: { files: [new File(["x".repeat(500)], "twibbon.jpg", { type: "image/jpeg" })] } });
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Isi berkas ini bukan JPG. Simpan ulang dalam format itu, lalu unggah lagi."));
    expect(calls).toEqual([["leagueDocuments:request", { memberId: "m2", kind: "twibbon", name: "twibbon.jpg", type: "image/jpeg", size: 500 }], ["leagueDocuments:confirm", { documentId: "d9" }]]);
    expect(puts).toEqual([["https://bucket.example/put?sig=1", "image/jpeg"]]);
    expect(field.getAttribute("aria-describedby")?.split(" ").map((id) => document.getElementById(id)?.textContent).at(-1)).toContain("bukan JPG");
    // A wrong type never leaves the browser.
    calls.length = 0;
    fireEvent.change(field, { target: { files: [new File(["x"], "twibbon.heic", { type: "image/heic" })] } });
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("twibbon.heic: Bukti unggahan twibbon harus berupa JPG, PNG, atau PDF. Simpan atau tangkap layar ulang sebagai JPG atau PNG."));
    expect(calls).toEqual([]);
  });

  it("shrinks a screenshot over 2 MB into a JPG and says so, and sends that file", async () => {
    show([none, none]);
    answers["leagueDocuments:request"] = () => ({ documentId: "d9", url: "https://bucket.example/put?sig=1" });
    answers["leagueDocuments:confirm"] = () => ({});
    fireEvent.change(screen.getByLabelText("Bukti unggahan twibbon untuk Bima Sakti"), { target: { files: [new File([new Uint8Array(3 * 1024 * 1024)], "Screenshot.png", { type: "image/png" })] } });
    await waitFor(() => expect(calls.map(([name]) => name)).toEqual(["leagueDocuments:request", "leagueDocuments:confirm"]));
    expect(calls[0][1]).toEqual({ memberId: "m2", kind: "twibbon", name: "Screenshot.jpg", type: "image/jpeg", size: 1024 * 1024 });
    expect(puts).toEqual([["https://bucket.example/put?sig=1", "image/jpeg"]]);
    expect(section().textContent).toContain("Screenshot.png diperkecil dari 3 MB menjadi 1 MB (JPG) supaya muat 2 MB.");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("refuses a PDF over 2 MB by name, since only a picture can be shrunk, and sends nothing", async () => {
    show([none, none]);
    fireEvent.change(screen.getByLabelText("Bukti pelajar atau mahasiswa aktif untuk Bima Sakti"), { target: { files: [new File([new Uint8Array(3 * 1024 * 1024)], "ktm.pdf", { type: "application/pdf" })] } });
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("ktm.pdf: Bukti pelajar atau mahasiswa aktif berukuran 3 MB. Maksimal 2 MB. Perkecil dulu, atau kirim sebagai gambar JPG atau PNG."));
    expect(calls).toEqual([]);
  });

  it("tries a dropped step again by itself and says so", async () => {
    show([none, none]);
    const failures = [new TypeError("Failed to fetch")];
    answers["leagueDocuments:request"] = () => { if (failures.length) throw failures.shift(); return { documentId: "d9", url: "https://bucket.example/put?sig=1" }; };
    answers["leagueDocuments:confirm"] = () => ({});
    fireEvent.change(screen.getByLabelText("Bukti unggahan twibbon untuk Bima Sakti"), { target: { files: [new File(["x".repeat(500)], "twibbon.jpg", { type: "image/jpeg" })] } });
    await waitFor(() => expect(screen.getAllByRole("status").map((item) => item.textContent).join(" ")).toContain("Koneksi terganggu. Mencoba lagi (1/3)…"));
    await waitFor(() => expect(calls.map(([name]) => name)).toEqual(["leagueDocuments:request", "leagueDocuments:request", "leagueDocuments:confirm"]), { timeout: 4000 });
    expect(puts).toHaveLength(1);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("offers Coba lagi after a drop that lasts, and resumes at the check without sending the file twice", async () => {
    instant = true;
    putFails = 1;
    show([none, none]);
    answers["leagueDocuments:request"] = () => ({ documentId: "d9", url: "https://bucket.example/put?sig=1" });
    answers["leagueDocuments:confirm"] = () => ({});
    fireEvent.change(screen.getByLabelText("Bukti unggahan twibbon untuk Bima Sakti"), { target: { files: [new File(["x".repeat(500)], "twibbon.jpg", { type: "image/jpeg" })] } });
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Unggahan gagal. Periksa koneksi, lalu coba lagi."));
    // The PUT never went through, so the retry asks for a fresh address and sends the file once.
    fireEvent.click(screen.getByRole("button", { name: "Coba lagi tanpa memilih ulang, Bukti unggahan twibbon untuk Bima Sakti" }));
    await waitFor(() => expect(calls.map(([name]) => name)).toEqual(["leagueDocuments:request", "leagueDocuments:request", "leagueDocuments:confirm"]));
    expect(puts).toHaveLength(1);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("button", { name: /Coba lagi/ })).toBeNull();
    // A drop at the check keeps the stored PUT: Coba lagi only asks the server again.
    calls.length = 0; puts.length = 0;
    answers["leagueDocuments:confirm"] = (() => { let first = true; return () => { if (first) { first = false; throw new TypeError("Failed to fetch"); } return {}; }; })();
    fireEvent.change(screen.getByLabelText("Bukti pelajar atau mahasiswa aktif untuk Bima Sakti"), { target: { files: [new File(["x".repeat(500)], "ktm.jpg", { type: "image/jpeg" })] } });
    await waitFor(() => expect(screen.getByRole("button", { name: /Coba lagi tanpa memilih ulang/ })).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: /Coba lagi tanpa memilih ulang/ }));
    await waitFor(() => expect(calls.map(([name]) => name)).toEqual(["leagueDocuments:request", "leagueDocuments:confirm", "leagueDocuments:confirm"]));
    expect(puts).toHaveLength(1);
  });

  it("tells a teammate where a missing file goes, and the captain nothing of the kind", () => {
    show([["waiting", "waiting", "waiting"], [null, "waiting", null]], { captain: false });
    // Bima's own page: two of his documents are not there; Rania's are not his to chase.
    expect(section().textContent?.split("Belum ada di sistem. Kirim berkasnya ke kapten timmu; kapten yang mengunggahnya.").length).toBe(3);
    cleanup();
    show([none, none]);
    expect(section().textContent).not.toContain("Belum ada di sistem");
  });

  it("lets the captain delete a stored document after asking once more, and says where to ask about an accepted one (#827)", async () => {
    const { container } = show([["accepted", "waiting", null], ["again", null, null]]);
    answers["leagueDocuments:remove"] = () => null;
    const delete_ = (name: string) => within(section()).getByRole("button", { name: `Hapus unggahan ${name}` });
    // The accepted one is locked and says where to ask; only a stored one that is not accepted can be deleted or replaced.
    expect(within(section()).getByRole("region", { name: "Rania Putri (kamu) · kapten" }).textContent).toContain("Sudah diterima panitia, jadi tidak bisa diganti atau dihapus. Salah berkas? Hubungi panitia lewat menu Bantuan");
    expect(within(section()).getAllByRole("button", { name: /^Hapus unggahan / }).map((button) => button.getAttribute("aria-label"))).toEqual([
      "Hapus unggahan Bukti mengikuti Instagram @gdgoc.ipb untuk Rania Putri", "Hapus unggahan Bukti pelajar atau mahasiswa aktif untuk Bima Sakti",
    ]);
    expect(within(section()).getAllByText("Ganti berkas")).toHaveLength(2);
    await accessible(container);
    // Asking once more sends nothing, and "Batal" leaves the document as it is.
    const target = "Bukti mengikuti Instagram @gdgoc.ipb untuk Rania Putri";
    fireEvent.click(delete_(target));
    expect(section().textContent).toContain("Hapus Bukti mengikuti Instagram @gdgoc.ipb untuk Rania Putri? Berkasnya dihapus dan bisa diunggah lagi.");
    fireEvent.click(within(section()).getByRole("button", { name: "Batal" }));
    expect(calls).toEqual([]);
    fireEvent.click(delete_(target));
    fireEvent.click(within(section()).getByRole("button", { name: "Ya, hapus" }));
    await waitFor(() => expect(calls).toEqual([["leagueDocuments:remove", { documentId: "d-m1-instagram" }]]));
  });

  it("shows what the server said when a deletion is refused (#827)", async () => {
    show([["waiting", null, null], none]);
    answers["leagueDocuments:remove"] = () => { throw Object.assign(new Error("refused"), { data: { code: "CLOSED", message: "Unggahan dokumen sudah ditutup pada Senin, 4 Januari 2027, 23.59 WIB." } }); };
    fireEvent.click(within(section()).getByRole("button", { name: "Hapus unggahan Bukti pelajar atau mahasiswa aktif untuk Rania Putri" }));
    fireEvent.click(within(section()).getByRole("button", { name: "Ya, hapus" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Unggahan dokumen sudah ditutup pada Senin, 4 Januari 2027, 23.59 WIB."));
  });

  it("shows a teammate every status but no file field, and only their own files", () => {
    show([["waiting", "waiting", "accepted"], ["waiting", null, null]], { captain: false });
    expect(section().querySelector('input[type="file"]')).toBeNull();
    expect(section().textContent).toContain("Kapten timmu yang mengunggah dokumen semua anggota.");
    expect(within(section()).getAllByRole("button").map((button) => button.getAttribute("aria-label"))).toEqual(["Unduh Bukti pelajar atau mahasiswa aktif untuk Bima Sakti"]);
    expect(within(section()).getByRole("region", { name: "Rania Putri · kapten" }).textContent).toContain("Terkumpul");
  });

  it("calls the team Diterima once it is paid and everything is accepted, and says what is left otherwise", () => {
    const all: States = ["accepted", "accepted", "accepted"];
    show([all, all]);
    expect(section().textContent).toContain("Tim Hujan diterima. Pembayaran lunas dan semua dokumen anggota diterima panitia.");
    expect(section().querySelector('input[type="file"]')).toBeNull();
    cleanup();
    show([all, all], { paid: false });
    expect(section().textContent).toContain("Semua dokumen diterima. Tim Hujan dinyatakan diterima begitu pembayarannya lunas di menu Pendaftaran.");
    cleanup();
    show([["waiting", "waiting", "waiting"], ["waiting", "waiting", "waiting"]]);
    expect(section().textContent).toContain("Terkumpul");
    expect(section().textContent).not.toContain("Menunggu pemeriksaan");
  });

  it("is read-only after the close, and says how many documents never came", () => {
    at("2027-01-05T08:00:00+07:00");
    show([["accepted", "again", null], none]);
    expect(section().textContent).toContain("Unggahan dokumen ditutup Senin, 4 Januari 2027, 23.59 WIB.");
    expect(section().textContent).toContain("4 dokumen tidak diunggah sampai batas waktu.");
    expect(section().textContent).toContain("Unggahan sudah ditutup; hubungi panitia lewat menu Bantuan.");
    expect(section().querySelector('input[type="file"]')).toBeNull();
  });
});

describe("Status Tim with documents", () => {
  const status = (states: States[], options?: Parameters<typeof data>[1]) => { pathname = "/league/peserta"; queries["league:mine"] = data(states, options).mine; return render(<PesertaShell><PesertaStatus /></PesertaShell>); };
  afterEach(() => { pathname = "/league/peserta/dokumen"; });

  it("points a paid team with missing or asked-again documents to Dokumen before Karya", () => {
    at("2026-12-22T10:00:00+07:00");
    status([["accepted", "again", null], none]);
    const next = screen.getByRole("region", { name: "Unggah ulang dokumen yang diminta" });
    expect(next.textContent).toContain("4 dokumen belum diunggah dan 1 dokumen diminta ulang panitia. Unggah di menu Dokumen; karya baru bisa dikumpulkan setelah semua dokumen diunggah.");
    expect(next.textContent).toContain("Sebelum Senin, 4 Januari 2027, 23.59 WIB");
    expect(within(next).getByRole("link", { name: /^Buka Dokumen/ }).getAttribute("href")).toBe("/league/peserta/dokumen");
    const step = () => document.getElementById("league-step-dokumen")!;
    expect(step().dataset.done).toBe("false");
    expect(step().textContent).toContain("Belum lengkap");
    expect(step().textContent).toContain("2 dari 6 dokumen diunggah · 1 diterima · 1 diminta ulang");
    cleanup();
    // Everything uploaded: the step is done without waiting for the committee, the next step is Karya, and the team is not yet "Diterima".
    status([["waiting", "waiting", "waiting"], ["accepted", "waiting", "waiting"]]);
    expect(screen.getByRole("region", { name: "Kumpulkan karya timmu" })).toBeTruthy();
    expect(step().dataset.done).toBe("true");
    expect(step().textContent).toContain("Terkumpul");
    expect(step().textContent).toContain("6 dari 6 dokumen diunggah · 1 diterima · 5 menunggu pemeriksaan");
    expect(screen.getByText("Belum diterima")).toBeTruthy();
    cleanup();
    // Only a "Minta ulang" opens the step again, saying how many.
    status([["accepted", "again", "again"], ["accepted", "waiting", "waiting"]]);
    expect(step().dataset.done).toBe("false");
    expect(step().textContent).toContain("Diminta ulang (2)");
    expect(screen.getByRole("region", { name: "Unggah ulang dokumen yang diminta" })).toBeTruthy();
  });

  it("has a Karya step after Dokumen that says where the works stand", () => {
    const all: States = ["waiting", "waiting", "waiting"];
    const step = () => document.getElementById("league-step-karya")!;
    at("2026-12-10T10:00:00+07:00");
    status([all, all]);
    expect(step().textContent).toContain("Dibuka 21 Desember");
    expect(step().previousElementSibling?.id).toBe("league-step-dokumen");
    expect(within(step()).getByRole("link", { name: /^Buka Karya/ }).getAttribute("href")).toBe("/league/peserta/karya");
    cleanup();
    at("2026-12-22T10:00:00+07:00");
    status([all, all]);
    expect(step().textContent).toContain("Belum dikumpulkan");
    expect(step().textContent).toContain("Kumpulkan sebelum Rabu, 6 Januari 2027, 23.59 WIB");
    cleanup();
    status([all, all], { works: { submittedAt: Date.parse("2026-12-22T09:30:00+07:00"), changed: false } });
    expect(step().dataset.done).toBe("true");
    expect(step().textContent).toContain("Terkumpul Selasa, 22 Desember 2026, 09.30 WIB");
    expect(step().textContent).not.toMatch(/versi|Draf/);
    cleanup();
    status([all, all], { works: { submittedAt: Date.parse("2026-12-24T20:15:00+07:00"), changed: true } });
    expect(step().textContent).toContain("Terkumpul · terakhir diubah Kamis, 24 Desember 2026, 20.15 WIB");
    expect(step().textContent).not.toMatch(/versi/);
    cleanup();
    at("2027-01-07T10:00:00+07:00");
    status([all, all]);
    expect(step().textContent).toContain("Tidak terkumpul");
  });

  it("shows Diterima once the team is paid and every document is accepted", () => {
    const all: States = ["accepted", "accepted", "accepted"];
    status([all, all]);
    expect(screen.getByText("Status tim").parentElement?.textContent).toBe("Status tim Diterima Pembayaran lunas dan semua dokumen anggota diterima panitia.");
    cleanup();
    status([all, all], { paid: false });
    expect(screen.getByText("Status tim").parentElement?.textContent).toContain("Belum diterima");
  });
});

describe("Dokumen, after payment (#857)", () => {
  const heading = () => section().querySelector(".league-peserta-section-head .app-status")?.textContent;

  it("tells a team that has not paid to pay first, with no file field, and names the formats at the top", async () => {
    const { container } = show([none, none], { paid: false });
    expect(heading()).toBe("Bayar dulu");
    expect(section().querySelector('[role="status"].app-notice')?.textContent).toContain("Bayar pendaftaran dulu.");
    expect(within(section()).getByRole("link", { name: "menu Pendaftaran" }).getAttribute("href")).toBe("/league/peserta/pendaftaran");
    expect(section().querySelector('input[type="file"]')).toBeNull();
    // The formats are in the description before and after payment, and at every point of the window.
    expect(section().textContent).toContain("Berkas berformat JPG, PNG, atau PDF, maksimal 2 MB per dokumen.");
    await accessible(container);
    cleanup();
    show([none, none]);
    expect(heading()).toBe("Dibuka");
    expect(section().textContent).not.toContain("Bayar pendaftaran dulu.");
    expect(section().querySelectorAll('input[type="file"]')).toHaveLength(6);
    expect(section().textContent).toContain("Berkas berformat JPG, PNG, atau PDF, maksimal 2 MB per dokumen.");
    cleanup();
    at("2027-01-05T09:00:00+07:00");
    show([none, none]);
    expect(section().textContent).not.toContain("Berkas berformat");
  });

  it("reads Terkumpul once every document is uploaded, waiting or not, unless the committee asked again or accepted them all", () => {
    const waiting: States = ["waiting", "waiting", "waiting"];
    show([waiting, waiting]);
    expect(heading()).toBe("Terkumpul");
    cleanup();
    show([["accepted", "waiting", "accepted"], waiting]);
    expect(heading()).toBe("Terkumpul");
    cleanup();
    show([["again", "waiting", "accepted"], waiting]);
    expect(heading()).toBe("Diminta ulang");
    cleanup();
    const accepted: States = ["accepted", "accepted", "accepted"];
    show([accepted, accepted]);
    expect(heading()).toBe("Diterima");
    cleanup();
    show([["waiting", "waiting", null], waiting]);
    expect(heading()).toBe("5 dari 6 diunggah");
  });
});

describe("Status Tim's Dokumen step, before payment (#857)", () => {
  afterEach(() => { pathname = "/league/peserta/dokumen"; });
  it("reads Bayar dulu while the team has paid nothing and uploaded nothing, and Terkumpul once all is uploaded", () => {
    pathname = "/league/peserta";
    const step = () => document.getElementById("league-step-dokumen")!;
    queries["league:mine"] = data([none, none], { paid: false }).mine;
    render(<PesertaShell><PesertaStatus /></PesertaShell>);
    expect(step().textContent).toContain("Bayar dulu");
    expect(step().dataset.done).toBe("false");
    cleanup();
    queries["league:mine"] = data([none, none]).mine;
    render(<PesertaShell><PesertaStatus /></PesertaShell>);
    expect(step().textContent).toContain("Belum lengkap");
  });
});
