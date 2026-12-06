import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import { getFunctionName, type FunctionReference } from "convex/server";
import { techLeague } from "@/lib/tech-league";
import { PesertaShell, PesertaStatus } from "./peserta";
import { PesertaWorks } from "./peserta-sections";

// Karya on Dashboard Peserta (#180) against a fake Convex: every state of the section, and the captain's form.
let pathname = "/league/peserta/karya";
const queries: Record<string, unknown> = {};
const calls: [string, unknown][] = [];
const answers: Record<string, (args: never) => unknown> = {};
const call = (ref: FunctionReference<"mutation" | "action">) => async (args: unknown) => {
  const name = getFunctionName(ref);
  calls.push([name, args]);
  return answers[name]?.(args as never) ?? null;
};
vi.mock("next/navigation", () => ({ usePathname: () => pathname, useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));
vi.mock("convex/react", () => ({
  useConvexAuth: () => ({ isLoading: false, isAuthenticated: true }),
  useQuery: (ref: FunctionReference<"query">, args: unknown) => args === "skip" ? undefined : queries[getFunctionName(ref)],
  useMutation: (ref: FunctionReference<"mutation">) => call(ref),
  useAction: (ref: FunctionReference<"action">) => call(ref),
}));
vi.mock("@/lib/auth-client", () => ({ authClient: { signOut: vi.fn(), useSession: () => ({ data: { user: { email: "rania@example.com", image: null } } }) } }));
const puts: [string, string][] = [];
vi.mock("@/lib/upload", () => ({ putFile: vi.fn(async (url: string, _file: Blob, type: string, onProgress: (fraction: number) => void) => { puts.push([url, type]); onProgress(1); }) }));

const profile = { fullName: "Rania Putri", institutionKind: "campus", campus: "IPB University", studyProgram: "Ilmu Komputer" } as const;
const member = (id: string, name: string, extra: object = {}) => ({ _id: id, name, captain: false, you: false, joinedAt: 1, profile: true, ...extra });
const paid = { amount: 69000, paidAt: Date.parse("2026-12-10T10:00:00+07:00"), reference: "TL23456789ABCDEFGHJK", method: "qris" };
const team = (extra: object = {}) => ({
  _id: "t1", name: "Tim Hujan", track: "software", trackName: "Software Development", captain: true, inviteCode: "ABCD2345", trackLocked: false, accepted: false, withdrawnAt: null, works: { draft: false, version: null, submittedAt: null }, documents: { needed: 6, accepted: 0, waiting: 6, again: 0, missing: 0, complete: false, submitted: true },
  standing: "complete", size: { min: 2, max: 4 }, lock: null, registration: null, paid, members: [member("m1", "Rania Putri", { captain: true, you: true }), member("m2", "Bima Sakti")], ...extra,
});
const mine = (teamExtra: object | null = {}, extra: object = {}) => ({ eligible: true as const, openEarly: false, paymentConfigured: true, paymentTest: false, submissionsOpenEarly: false, submissionsClosesAt: Date.parse("2027-01-06T23:59:59.999+07:00"), documentsClosesAt: Date.parse("2027-01-04T23:59:59.999+07:00"), member: false, profile, team: teamExtra && team(teamExtra), ...extra });
const sha = (field: string) => [...field].map((letter) => letter.charCodeAt(0).toString(16)).join("").padEnd(64, "0");
const stored = (field: string, name = `${field}.pdf`) => ({ field, uploadId: `u-${field}`, name, size: 1_258_291, type: "application/pdf", sha256: sha(field), uploadedAt: Date.parse("2026-12-22T09:00:00+07:00") });
const softwareLinks = [{ field: "repositori", url: "https://github.com/tim/proyek" }, { field: "aplikasi", url: "https://tim.example.com/" }, { field: "video", url: "https://youtu.be/abc" }];
const softwareFiles = ["proposal", "poster", "orisinalitas"].map((field) => stored(field));
const submission = (extra: object = {}) => ({ early: false, uploadsReady: true, registered: true, captain: true, track: "software", guidebook: false, documentsMissing: 0, draft: null, final: null, versions: 0, unsent: false, ...extra });
const final = { version: 1, receipt: "KR23456789AB", submittedAt: Date.parse("2026-12-22T09:30:00+07:00"), submittedBy: "Rania Putri", draftRevision: 4, links: softwareLinks, files: softwareFiles };

function show(data = mine(), current: object | undefined = submission()) {
  queries["league:mine"] = data;
  queries["leagueSubmissions:current"] = current;
  return render(<PesertaShell><PesertaWorks /></PesertaShell>);
}
const section = () => screen.getByRole("region", { name: "Pengumpulan karya" });
const accessible = async (container: HTMLElement) => {
  const result = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map(({ id, nodes }) => ({ id, elements: nodes.map((node) => node.html) }))).toEqual([]);
};
const at = (iso: string) => vi.setSystemTime(Date.parse(iso));
const choose = (label: RegExp, file: File) => fireEvent.change(screen.getByLabelText(label), { target: { files: [file] } });

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); at("2026-12-22T10:00:00+07:00"); });
afterEach(() => { cleanup(); vi.useRealTimers(); calls.length = 0; puts.length = 0; for (const key of Object.keys(answers)) delete answers[key]; for (const key of Object.keys(queries)) delete queries[key]; });

describe("Karya before a team can hand in", () => {
  it("says when it opens and closes from the season's settings, with a countdown", async () => {
    at("2026-12-07T09:30:00+07:00");
    expect(techLeague.submission.closesAt).toBe(techLeague.timeline.find((item) => item.label === "Batas pengumpulan karya dan poster")?.start);
    const { container } = show(mine({ paid: null }), submission({ registered: false }));
    expect(section().textContent).toContain("Dibuka 21 Desember 2026");
    expect(section().textContent).toContain("Pengumpulan ditutup Rabu, 6 Januari 2027, 23.59 WIB.");
    expect(section().textContent).toContain("Dibuka Senin, 21 Desember 2026, 00.00 WIB");
    expect(section().textContent).toContain("13 hari 14 jam lagi");
    // Not registered: why, and where to finish it.
    const registration = within(section()).getByRole("link", { name: "menu Pendaftaran" });
    expect(registration.getAttribute("href")).toBe("/league/peserta/pendaftaran");
    expect(registration.closest("p")?.textContent).toBe("Karya bisa dikumpulkan setelah Tim Hujan terdaftar. Selesaikan pendaftarannya di menu Pendaftaran sebelum Senin, 4 Januari 2027, 23.59 WIB.");
    expect(within(section()).queryByRole("button")).toBeNull();
    expect(section().querySelector("input")).toBeNull();
    await accessible(container);
  });

  it("keeps an unregistered team out while the window is open, and a registered one waiting before it", () => {
    show(mine({ paid: null }), submission({ registered: false }));
    expect(section().textContent).toContain("Karya bisa dikumpulkan setelah Tim Hujan terdaftar.");
    expect(section().querySelector("form")).toBeNull();
    cleanup();
    at("2026-12-12T10:00:00+07:00");
    show();
    expect(section().textContent).toContain("Tim Hujan sudah terdaftar. Sambil menunggu, kerjakan karya Software Development timmu.");
    expect(section().querySelector("form")).toBeNull();
    cleanup();
    show(mine(null), undefined);
    expect(within(section()).getByRole("link", { name: "Bentuk atau gabung ke tim di Status Tim" }).getAttribute("href")).toBe("/league/peserta");
  });

  it("opens before 21 December only under staging's switch", () => {
    at("2026-12-06T10:00:00+07:00");
    show();
    expect(section().querySelector("form")).toBeNull();
    cleanup();
    show(mine({}, { submissionsOpenEarly: true }), submission({ early: true }));
    expect(section().querySelector("form")).not.toBeNull();
    expect(section().textContent).toContain("Sebelum Rabu, 6 Januari 2027, 23.59 WIB");
  });

  it("follows the close the deployment gives, so staging can pull the deadline forward", () => {
    const moved = { submissionsClosesAt: Date.parse("2026-12-22T15:00:00+07:00") };
    show(mine({}, moved));
    expect(section().textContent).toContain("sebelum Selasa, 22 Desember 2026, 15.00 WIB");
    expect(section().textContent).toContain("5 jam lagi");
    expect(section().querySelector("form")).not.toBeNull();
    cleanup();
    at("2026-12-22T15:01:00+07:00");
    show(mine({}, moved));
    expect(section().textContent).toContain("Pengumpulan karya dan poster ditutup Selasa, 22 Desember 2026, 15.00 WIB.");
    expect(section().querySelector("form")).toBeNull();
  });
});

describe("the captain's form", () => {
  it("takes each file in its item's formats, and leaves out the draft button where the category has no links", async () => {
    const { container } = show();
    const proposal = screen.getByLabelText(/^Proposal Teknis/) as HTMLInputElement;
    expect([proposal.type, proposal.accept]).toEqual(["file", ".pdf,application/pdf"]);
    await accessible(container);
    cleanup();
    show(mine({ track: "business", trackName: "Business Plan" }), submission({ track: "business" }));
    // No link items, so nothing to save by hand: files save as they upload.
    expect(within(section()).queryByRole("button", { name: "Simpan draf" })).toBeNull();
  });

  it("saves the links as a draft, and ties a wrong link's error to its field", async () => {
    answers["leagueSubmissions:saveDraft"] = () => 1;
    show();
    const repository = screen.getByLabelText(/^Tautan repositori kode/);
    fireEvent.change(repository, { target: { value: "https://bitbucket.org/tim/proyek" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan draf" }));
    await waitFor(() => expect(repository.getAttribute("aria-invalid")).toBe("true"));
    expect(document.getElementById(repository.getAttribute("aria-describedby")!.split(" ")[1])?.textContent).toBe("Tautan repositori kode harus beralamat di github.com, gitlab.com.");
    expect(document.activeElement).toBe(repository);
    expect(calls).toEqual([]);
    fireEvent.change(repository, { target: { value: "github.com/tim/proyek" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan draf" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Draf tersimpan."));
    expect(calls).toEqual([["leagueSubmissions:saveDraft", { links: [{ field: "repositori", url: "github.com/tim/proyek" }, { field: "aplikasi", url: "" }, { field: "video", url: "" }] }]]);
  });

  it("uploads a chosen file straight to the signed address, then has the server check it", async () => {
    answers["leagueUploads:request"] = () => ({ uploadId: "u1", url: "https://bucket.example/put?sig=1" });
    answers["leagueUploads:confirm"] = () => ({});
    show();
    choose(/^Proposal Teknis/, new File(["%PDF-1.7"], "Proposal Tim Hujan.pdf", { type: "application/pdf" }));
    await waitFor(() => expect(calls.map(([name]) => name)).toEqual(["leagueUploads:request", "leagueUploads:confirm"]));
    expect(calls[0][1]).toEqual({ field: "proposal", name: "Proposal Tim Hujan.pdf", type: "application/pdf", size: 8 });
    expect(puts).toEqual([["https://bucket.example/put?sig=1", "application/pdf"]]);
    expect(calls[1][1]).toEqual({ uploadId: "u1" });
  });

  it("refuses a wrong type or size in the browser, and shows what the server refused, under the field", async () => {
    show();
    const proposal = screen.getByLabelText(/^Proposal Teknis/);
    choose(/^Proposal Teknis/, new File(["x"], "proposal.docx", { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }));
    await waitFor(() => expect(within(section()).getByRole("alert").textContent).toBe("Proposal Teknis harus berupa PDF."));
    expect(proposal.getAttribute("aria-describedby")).toBe("league-work-proposal-hint league-work-proposal-error");
    expect(calls).toEqual([]);
    answers["leagueUploads:request"] = () => ({ uploadId: "u2", url: "https://bucket.example/put" });
    answers["leagueUploads:confirm"] = () => ({ error: "Poster karya berukuran 800 × 1000 piksel. Minimal 1080 × 1350." });
    choose(/^Poster karya/, new File(["png"], "poster.png", { type: "image/png" }));
    await waitFor(() => expect(within(section()).getAllByRole("alert").map((alert) => alert.textContent)).toContain("Poster karya berukuran 800 × 1000 piksel. Minimal 1080 × 1350."));
  });

  it("says uploads are not ready without a bucket, and still saves links", async () => {
    answers["leagueSubmissions:saveDraft"] = () => 1;
    show(mine(), submission({ uploadsReady: false }));
    expect(section().textContent).toContain("Unggahan berkas belum siap. Tautan sudah bisa disimpan; berkasnya menyusul begitu unggahan dibuka.");
    expect([...section().querySelectorAll<HTMLInputElement>('input[type="file"]')].map((input) => input.disabled)).toEqual([true, true, true]);
    fireEvent.change(screen.getByLabelText(/^Tautan aplikasi berjalan/), { target: { value: "https://tim.example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan draf" }));
    await waitFor(() => expect(calls).toHaveLength(1));
  });

  it("names what is missing instead of handing in, then hands in the revision on the page", async () => {
    answers["leagueSubmissions:submit"] = () => ({ version: 1, receipt: "KR23456789AB", submittedAt: Date.now() });
    show(mine(), submission({ draft: { revision: 3, updatedAt: Date.now(), links: softwareLinks, files: softwareFiles.slice(0, 2) } }));
    expect(section().textContent).toContain("Draf tersimpan");
    expect(section().textContent).toContain("proposal.pdf · 1,2 MB · diunggah Selasa, 22 Desember 2026, 09.00 WIB");
    fireEvent.click(screen.getByRole("button", { name: /^Kumpulkan karya/ }));
    expect(within(section()).getByRole("alert").textContent).toBe("Belum lengkap: Surat Pernyataan Orisinalitas.");
    cleanup();
    show(mine(), submission({ draft: { revision: 4, updatedAt: Date.now(), links: softwareLinks, files: softwareFiles } }));
    fireEvent.click(screen.getByRole("button", { name: /^Kumpulkan karya/ }));
    expect(within(section()).getByRole("alert").textContent).toBe("Centang pernyataan di atas tombol Kumpulkan.");
    fireEvent.click(screen.getByRole("checkbox", { name: "Karya ini hasil kerja tim kami dan mengikuti ketentuan lomba." }));
    fireEvent.click(screen.getByRole("button", { name: /^Kumpulkan karya/ }));
    await waitFor(() => expect(calls).toEqual([["leagueSubmissions:submit", { revision: 4, accepted: true }]]));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Karya terkumpul sebagai versi 1."));
  });

  it("says so under each item that holds the same file as another, and waits to hand in", () => {
    const files = ["proposal", "bmc", "keuangan", "poster", "orisinalitas"].map((field) => ({ ...stored(field), ...(field === "bmc" || field === "orisinalitas" ? { sha256: sha("proposal") } : {}) }));
    show(mine({ track: "business", trackName: "Business Plan" }), submission({ track: "business", draft: { revision: 3, updatedAt: Date.now(), links: [], files } }));
    const canvas = screen.getByLabelText(/^Business Model Canvas/);
    expect(document.getElementById(canvas.getAttribute("aria-describedby")!.split(" ")[1])?.textContent).toBe("Berkas ini sama persis dengan Proposal dan Surat Pernyataan Orisinalitas. Tiap butir perlu berkasnya sendiri.");
    expect(screen.getByLabelText(/^Model Keuangan/).getAttribute("aria-invalid")).toBe("false");
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: /^Kumpulkan karya/ }));
    expect(screen.getByText("Proposal, Business Model Canvas, dan Surat Pernyataan Orisinalitas berisi berkas yang sama persis. Unggah berkas yang benar untuk tiap butir, lalu kumpulkan.")).toBeTruthy();
    expect(calls).toEqual([]);
  });

  it("keeps the draft open but waits to hand in while registration documents are missing, and points to Dokumen", () => {
    show(mine(), submission({ documentsMissing: 4, draft: { revision: 3, updatedAt: Date.now(), links: softwareLinks, files: softwareFiles } }));
    const submit = within(section()).getByRole("group", { name: "Kumpulkan" });
    expect(submit.textContent).toContain("Dokumen pendaftaran dulu. 4 dokumen anggota timmu belum diunggah.");
    expect(within(submit).getByRole("link", { name: "menu Dokumen" }).getAttribute("href")).toBe("/league/peserta/dokumen");
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: /^Kumpulkan karya/ }));
    expect(screen.getByRole("alert").textContent).toBe("Dokumen pendaftaran timmu belum lengkap: 4 dokumen belum diunggah. Unggah dulu di menu Dokumen, lalu kumpulkan karya.");
    expect(calls).toEqual([]);
  });
});

describe("what was handed in", () => {
  it("shows every member the version, the time, the receipt number and each file's hash", async () => {
    const { container } = show(mine({ captain: false }, {}), submission({ captain: false, draft: { revision: 4, updatedAt: Date.now(), links: softwareLinks, files: softwareFiles }, final, versions: 1 }));
    expect(section().textContent).toContain("Terkumpul");
    const receipt = within(section()).getByRole("region", { name: "Karya terkumpul" });
    expect(receipt.textContent).toContain("Versi 1, dikumpulkan Selasa, 22 Desember 2026, 09.30 WIB oleh Rania Putri. Nomor tanda terima KR23456789AB.");
    expect(receipt.textContent).toContain(`proposal.pdf · 1,2 MB UnduhSHA-256 ${sha("proposal")}`);
    expect(within(receipt).getByRole("link", { name: "https://github.com/tim/proyek" }).getAttribute("rel")).toBe("noreferrer");
    // A teammate reads; only the captain has the form.
    expect(section().querySelector("form")).toBeNull();
    expect(section().textContent).toContain("Kapten timmu yang menyimpan dan mengumpulkan karya. Draf tim sama dengan versi yang terkumpul.");
    answers["leagueUploads:download"] = () => "https://bucket.example/get?sig=1";
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign });
    fireEvent.click(within(receipt).getByRole("button", { name: "Unduh Proposal Teknis" }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("https://bucket.example/get?sig=1"));
    expect(calls).toEqual([["leagueUploads:download", { uploadId: "u-proposal" }]]);
    vi.unstubAllGlobals();
    await accessible(container);
  });

  it("leads with what was handed in and keeps the captain's form behind one button", async () => {
    const draft = { revision: 4, updatedAt: Date.now(), links: softwareLinks, files: softwareFiles };
    const { container } = show(mine(), submission({ draft, final, versions: 1 }));
    expect(section().textContent).toContain("Terkumpul");
    expect(section().querySelector("form")).toBeNull();
    expect(section().querySelector("input")).toBeNull();
    fireEvent.click(within(section()).getByRole("button", { name: "Ubah dan kumpulkan ulang" }));
    expect(document.activeElement?.textContent).toBe("Ubah dan kumpulkan ulang");
    expect(section().textContent).toContain("Versi terakhir yang dikumpulkan yang dinilai; versi 1 tetap tersimpan.");
    // Nothing has changed yet, so there is nothing to hand in; "Batal" closes the form again.
    expect(within(section()).queryByRole("button", { name: /^Kumpulkan/ })).toBeNull();
    await accessible(container);
    fireEvent.click(within(section()).getByRole("button", { name: "Batal" }));
    expect(section().querySelector("form")).toBeNull();
    expect(document.activeElement?.textContent).toBe("Ubah dan kumpulkan ulang");
  });

  it("lists the draft's files in the reopened form, and a newer revision with the same content is not a change", () => {
    show(mine(), submission({ draft: { revision: 9, updatedAt: Date.now(), links: softwareLinks, files: softwareFiles }, final, versions: 1 }));
    expect(section().textContent).not.toContain("Ada perubahan");
    fireEvent.click(within(section()).getByRole("button", { name: "Ubah dan kumpulkan ulang" }));
    const form = section().querySelector("form")!;
    for (const file of softwareFiles) expect(form.textContent).toContain(file.name);
    for (const link of softwareLinks) expect(within(form).getByDisplayValue(link.url)).toBeTruthy();
    expect(form.textContent).toContain("Belum ada yang berubah sejak versi 1.");
  });

  it("asks before closing a form whose draft changed, and offers the submitted version back", async () => {
    const draft = { revision: 5, updatedAt: Date.now(), links: softwareLinks, files: softwareFiles.slice(1) };
    const { container } = show(mine(), submission({ draft, final, versions: 1, unsent: true }));
    // Closed, the page says the draft has changes, and offers to carry on or to go back to the version.
    expect(section().querySelector("form")).toBeNull();
    expect(within(section()).getByRole("status").textContent).toContain("Ada perubahan yang belum dikumpulkan.");
    expect(within(section()).getByRole("button", { name: "Kembalikan ke versi 1" })).toBeTruthy();
    fireEvent.click(within(section()).getByRole("button", { name: "Lanjut mengubah dan kumpulkan ulang" }));
    fireEvent.click(within(section()).getByRole("button", { name: "Batal" }));
    const leave = within(section()).getByRole("group", { name: "Draf berbeda dari versi 1." });
    expect(document.activeElement).toBe(leave);
    expect(section().querySelector("form")).not.toBeNull();
    await accessible(container);
    fireEvent.click(within(leave).getByRole("button", { name: "Lanjut mengubah" }));
    expect(within(section()).queryByRole("group", { name: "Draf berbeda dari versi 1." })).toBeNull();
    fireEvent.click(within(section()).getByRole("button", { name: "Batal" }));
    fireEvent.click(within(section()).getByRole("button", { name: "Kembalikan ke versi 1" }));
    await waitFor(() => expect(section().querySelector("form")).toBeNull());
    expect(calls).toEqual([["leagueSubmissions:restore", {}]]);
    // "Tutup, simpan draf" closes without touching the draft.
    calls.length = 0;
    fireEvent.click(within(section()).getByRole("button", { name: "Lanjut mengubah dan kumpulkan ulang" }));
    fireEvent.click(within(section()).getByRole("button", { name: "Batal" }));
    fireEvent.click(within(section()).getByRole("button", { name: "Tutup, simpan draf" }));
    expect(section().querySelector("form")).toBeNull();
    expect(calls).toEqual([]);
  });

  it("says so when the draft has changes that are not handed in, to the captain and to teammates", () => {
    const draft = { revision: 5, updatedAt: Date.now(), links: softwareLinks, files: softwareFiles };
    show(mine(), submission({ draft, final, versions: 1, unsent: true }));
    expect(section().textContent).toContain("Ada perubahan");
    fireEvent.click(within(section()).getByRole("button", { name: "Lanjut mengubah dan kumpulkan ulang" }));
    const submit = within(section()).getByRole("group", { name: "Kumpulkan" });
    expect(submit.textContent).toContain("Ada perubahan yang belum dikumpulkan. Versi 1 yang masih berlaku sampai kamu menekan Kumpulkan ulang.");
    expect(within(submit).getByRole("button", { name: /^Kumpulkan ulang/ })).toBeTruthy();
    cleanup();
    show(mine({ captain: false }), submission({ captain: false, draft, final, versions: 1, unsent: true }));
    expect(section().textContent).toContain("Ada perubahan yang belum dikumpulkan; ini draf terakhirnya.");
    expect(section().querySelector("form")).toBeNull();
  });

  it("is read-only after the deadline, with the receipt or a plain line that nothing was handed in", () => {
    at("2027-01-07T08:00:00+07:00");
    show(mine(), submission({ draft: { revision: 5, updatedAt: 1, links: softwareLinks, files: softwareFiles }, final, versions: 1, unsent: true }));
    expect(section().textContent).toContain("Pengumpulan karya dan poster ditutup Rabu, 6 Januari 2027, 23.59 WIB.");
    expect(section().textContent).toContain("Ini versi yang dinilai. Perubahan draf setelah versi ini tidak ikut terkumpul.");
    expect(section().querySelector("form")).toBeNull();
    expect(within(section()).queryByRole("button", { name: /Ubah|Hapus|Kumpulkan/ })).toBeNull();
    cleanup();
    show(mine(), submission({ draft: { revision: 2, updatedAt: 1, links: softwareLinks, files: [] } }));
    expect(section().textContent).toContain("Tidak terkumpul");
    expect(within(section()).getByRole("status").textContent).toBe("Tidak ada karya yang terkumpul. Tim Hujan tidak mengumpulkan karya sampai batas waktu.");
    expect(section().querySelector("input")).toBeNull();
  });
});

describe("the next step of a registered team", () => {
  const next = (data: ReturnType<typeof mine>) => { pathname = "/league/peserta"; queries["league:mine"] = data; render(<PesertaShell><PesertaStatus /></PesertaShell>); return screen.getByRole("region", { name: /Kumpulkan|Timmu terdaftar|Karya timmu|Pengumpulan karya/ }); };
  afterEach(() => { pathname = "/league/peserta/karya"; });

  it("waits for 21 December, then sends the team to Karya, and follows staging's switch", () => {
    at("2026-12-12T10:00:00+07:00");
    expect(next(mine()).textContent).toContain("Timmu terdaftar");
    cleanup();
    const early = next(mine({}, { submissionsOpenEarly: true }));
    expect(early.textContent).toContain("Kumpulkan karya timmu");
    expect(within(early).getByRole("link", { name: /^Kumpulkan karya/ }).getAttribute("href")).toBe("/league/peserta/karya");
    expect(early.textContent).toContain("Sebelum Rabu, 6 Januari 2027, 23.59 WIB");
    cleanup();
    at("2026-12-22T10:00:00+07:00");
    expect(within(next(mine({ captain: false }))).getByRole("link", { name: /^Lihat karya tim/ }).getAttribute("href")).toBe("/league/peserta/karya");
    cleanup();
    expect(next(mine({ trackLocked: true })).textContent).toContain("Karya timmu sudah terkumpul");
    cleanup();
    expect(next(mine({}, { submissionsClosesAt: Date.parse("2026-12-23T12:00:00+07:00") })).textContent).toContain("Sebelum Rabu, 23 Desember 2026, 12.00 WIB");
    cleanup();
    at("2027-01-07T08:00:00+07:00");
    expect(next(mine()).textContent).toContain("Pengumpulan karya sudah ditutup");
  });
});
