import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { putFile } from "@/lib/upload";
import axe from "axe-core";
import { getFunctionName, type FunctionReference } from "convex/server";
import { techLeague } from "@/lib/tech-league";
import { PesertaShell, PesertaStatus } from "./peserta";
import { PesertaWorks } from "./peserta-sections";

// Karya on Dashboard Peserta (#180) against a fake backend: every state of the section, and the captain's form.
const backend = vi.hoisted(() => ({ elysia: false }));
vi.mock("@/lib/backend/config", async (original) => ({
  ...await original<object>(), get elysia() { return backend.elysia; },
}));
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
vi.mock("@/lib/backend/hooks", () => ({
  useBackendAuth: () => ({ isLoading: false, isAuthenticated: true }),
  useQuery: (ref: FunctionReference<"query">, args: unknown) => args === "skip" ? undefined : queries[getFunctionName(ref)],
  useMutation: (ref: FunctionReference<"mutation">) => call(ref),
  useAction: (ref: FunctionReference<"action">) => call(ref),
}));
vi.mock("@/lib/auth-client", () => ({ authClient: { signOut: vi.fn(), useSession: () => ({ data: { user: { email: "rania@example.com", image: null } } }) } }));
const puts: [string, string][] = [];
vi.mock("@/lib/upload", () => ({ putFile: vi.fn(async (url: string, _file: Blob, type: string, onProgress: (fraction: number) => void) => { puts.push([url, type]); onProgress(1); }) }));

const profile = { fullName: "Rania Putri", institutionKind: "campus", campus: "IPB University", studyProgram: "Ilmu Komputer" } as const;
const member = (id: string, name: string, extra: object = {}) => ({ _id: id, name, captain: false, you: false, joinedAt: 1, profile: true, ...extra });
const paid = { amount: 71281, price: 69000, fee: 2281, paidAt: Date.parse("2026-12-10T10:00:00+07:00"), reference: "TL23456789ABCDEFGHJK", method: "qris" };
const team = (extra: object = {}) => ({
  _id: "t1", name: "Tim Hujan", track: "software", trackName: "Software Development", captain: true, inviteCode: "ABCD2345", trackLocked: false, accepted: false, withdrawnAt: null, works: { submittedAt: null, changed: false }, documents: { needed: 6, accepted: 0, waiting: 6, again: 0, missing: 0, complete: false, submitted: true },
  standing: "complete", size: { min: 2, max: 4 }, lock: null, registration: null, paid, members: [member("m1", "Rania Putri", { captain: true, you: true }), member("m2", "Bima Sakti")], ...extra,
});
const mine = (teamExtra: object | null = {}, extra: object = {}) => ({ eligible: true as const, openEarly: false, paymentConfigured: true, paymentTest: false, submissionsOpenEarly: false, submissionsClosesAt: Date.parse("2027-01-06T23:59:59.999+07:00"), documentsClosesAt: Date.parse("2027-01-04T23:59:59.999+07:00"), member: false, profile, team: teamExtra && team(teamExtra), ...extra });
const sha = (field: string) => [...field].map((letter) => letter.charCodeAt(0).toString(16)).join("").padEnd(64, "0");
const stored = (field: string, name = `${field}.pdf`) => ({ field, uploadId: `u-${field}`, name, size: 1_258_291, type: "application/pdf", sha256: sha(field), uploadedAt: Date.parse("2026-12-22T09:00:00+07:00") });
const softwareLinks = [{ field: "repositori", url: "https://github.com/tim/proyek" }, { field: "aplikasi", url: "https://tim.example.com/" }, { field: "video", url: "https://youtu.be/abc" }];
const softwareFiles = ["proposal", "poster", "orisinalitas"].map((field) => stored(field));
const submission = (extra: object = {}) => ({ early: false, uploadsReady: true, registered: true, captain: true, track: "software", guidebook: false, documentsMissing: 0, draft: null, final: null, versions: 0, unsent: false, changed: false, ...extra });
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

beforeEach(() => { vi.spyOn(Math, "random").mockReturnValue(0.5); });
afterEach(() => { backend.elysia = false; vi.restoreAllMocks(); });
beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); at("2026-12-22T10:00:00+07:00"); });
afterEach(() => { cleanup(); vi.useRealTimers(); calls.length = 0; puts.length = 0; for (const key of Object.keys(answers)) delete answers[key]; for (const key of Object.keys(queries)) delete queries[key]; });

// The tests set the guidebooks they need; each starts from none set, whatever the season's are.
const seasonBooks = { ...techLeague.guidebooks };
beforeEach(() => { Object.assign(techLeague.guidebooks, { general: null, software: null, uiux: null, business: null }); });
afterEach(() => { Object.assign(techLeague.guidebooks, seasonBooks); });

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
    // The category's guidebook, once Program & Development share it (#512).
    expect(section().textContent).toContain("Ketentuan lengkap tiap butir ada di guidebook Software Development. Guidebook dibagikan di sini setelah terbit.");
    await accessible(container);
  });

  it("links the team's own category's guidebook to view and download (#512)", () => {
    const books = { ...techLeague.guidebooks };
    Object.assign(techLeague.guidebooks, { uiux: "https://example.com/uiux.pdf", software: "https://drive.google.com/file/d/1SwDev/view?usp=sharing" });
    try {
      show(mine({ paid: null }), submission({ registered: false }));
      expect(within(section()).getByRole("link", { name: "Lihat guidebook Software Development" }).getAttribute("href")).toBe("https://drive.google.com/file/d/1SwDev/view?usp=sharing");
      expect(within(section()).getByRole("link", { name: "Unduh guidebook Software Development" }).getAttribute("href")).toBe("https://drive.google.com/uc?export=download&id=1SwDev");
      expect(within(section()).queryByRole("link", { name: /UI\/UX/ })).toBeNull();
    } finally {
      Object.assign(techLeague.guidebooks, books);
    }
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
  const press = (name: RegExp) => fireEvent.click(within(section()).getByRole("button", { name }));
  const alerts = () => within(section()).getAllByRole("alert").map((alert) => alert.textContent);
  const legacy = (files = softwareFiles, links = softwareLinks) => submission({ draft: { revision: 3, updatedAt: 1, links, files } });

  it("takes each file in its item's formats, with one button that hands in the whole form", async () => {
    const { container } = show();
    const proposal = screen.getByLabelText(/^Proposal Teknis/) as HTMLInputElement;
    expect([proposal.type, proposal.accept]).toEqual(["file", ".pdf,application/pdf"]);
    expect(within(section()).getAllByRole("button").map((button) => button.textContent?.trim())).toEqual(["Kumpulkan karya"]);
    expect(section().textContent).toContain("Isian di atas baru tersimpan setelah kamu menekan Kumpulkan karya");
    await accessible(container);
  });

  it("ties a wrong link's error to its field and sends nothing", async () => {
    show(mine(), legacy());
    const repository = screen.getByLabelText(/^Tautan repositori kode/) as HTMLInputElement;
    expect(repository.value).toBe("https://github.com/tim/proyek");
    fireEvent.change(repository, { target: { value: "https://bitbucket.org/tim/proyek" } });
    press(/^Kumpulkan karya/);
    await waitFor(() => expect(repository.getAttribute("aria-invalid")).toBe("true"));
    expect(document.getElementById(repository.getAttribute("aria-describedby")!.split(" ")[1])?.textContent).toBe("Tautan repositori kode harus beralamat di github.com, gitlab.com.");
    expect(document.activeElement).toBe(repository);
    expect(calls).toEqual([]);
  });

  it("uploads a chosen file straight to the signed address, has the server check it, and keeps it in the form only", async () => {
    answers["leagueUploads:request"] = () => ({ uploadId: "u1", url: "https://bucket.example/put?sig=1" });
    answers["leagueUploads:confirm"] = () => ({ file: { ...stored("proposal", "Proposal Tim Hujan.pdf"), uploadId: "u1" } });
    show();
    choose(/^Proposal Teknis/, new File(["%PDF-1.7"], "Proposal Tim Hujan.pdf", { type: "application/pdf" }));
    await waitFor(() => expect(section().textContent).toContain("Proposal Tim Hujan.pdf · 1,2 MB"));
    expect(calls).toEqual([["leagueUploads:request", { field: "proposal", name: "Proposal Tim Hujan.pdf", type: "application/pdf", size: 8 }], ["leagueUploads:confirm", { uploadId: "u1" }]]);
    expect(puts).toEqual([["https://bucket.example/put?sig=1", "application/pdf"]]);
    // "Hapus" takes it out of the form, without a call.
    press(/^Hapus Proposal Teknis/);
    expect(section().textContent).not.toContain("Proposal Tim Hujan.pdf");
    expect(calls).toHaveLength(2);
  });

  it("keeps the file and progress through backoff, then checks the same upload without a second grant", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    at("2026-12-22T10:00:00+07:00");
    const selected = new File(["%PDF-1.7"], "proposal.pdf", { type: "application/pdf" });
    const pending = Promise.withResolvers<unknown>();
    answers["leagueUploads:request"] = () => ({ uploadId: "first", url: "https://bucket.example/first" });
    answers["leagueUploads:confirm"] = () => pending.promise;
    const attempts: Blob[] = [];
    vi.mocked(putFile).mockImplementationOnce(async (_url, body, _type, progress) => {
      attempts.push(body); progress(0.6); throw Object.assign(new Error(), { status: 0 });
    }).mockImplementationOnce(async (_url, body) => { attempts.push(body); throw Object.assign(new Error(), { status: 502 }); })
      .mockImplementationOnce(async (_url, body, _type, progress) => { attempts.push(body); progress(1); });
    show();
    await act(async () => { choose(/^Proposal Teknis/, selected); });
    expect(section().textContent).toContain("Mencoba lagi (1/3)");
    expect(screen.getByRole("progressbar").getAttribute("value")).toBe("0.6");
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(section().textContent).toContain("Mencoba lagi (2/3)");
    await act(() => vi.advanceTimersByTimeAsync(1999));
    expect(attempts).toHaveLength(2);
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(attempts.every((file) => file === selected)).toBe(true);
    expect(section().textContent).toContain("Berkas sedang diperiksa");
    expect((screen.getByLabelText(/^Proposal Teknis/) as HTMLInputElement).disabled).toBe(true);
    await act(async () => pending.resolve({ file: stored("proposal") }));
    expect(section().textContent).toContain("proposal.pdf · 1,2 MB");
    expect(calls.map(([name]) => name)).toEqual(["leagueUploads:request", "leagueUploads:confirm"]);
  });

  it.each([400, 403])("recovers a lost request and renews an expired PUT (%i) for the same selection", async (status) => {
    backend.elysia = true;
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    at("2026-12-22T10:00:00+07:00");
    let attempt = 0;
    answers["leagueUploads:request"] = () => {
      if (++attempt === 1) throw new TypeError("offline");
      return { uploadId: "u-proposal", url: `https://bucket.example/${attempt}` };
    };
    answers["leagueUploads:confirm"] = () => ({ file: stored("proposal") });
    const expired = Object.assign(new Error("Unggahan gagal."), { status });
    vi.mocked(putFile).mockRejectedValueOnce(expired);
    const selected = new File(["%PDF"], "proposal.pdf", { type: "application/pdf" });
    show();
    await act(async () => { choose(/^Proposal Teknis/, selected); });
    await act(() => vi.advanceTimersByTimeAsync(1000));
    const grant = calls[0][1];
    expect(grant).toMatchObject({ requestId: expect.stringMatching(/^[a-f0-9-]{36}$/) });
    expect(calls).toEqual([...Array(3).fill(["leagueUploads:request", grant]), ["leagueUploads:confirm", { uploadId: "u-proposal" }]]);
    const attempts = vi.mocked(putFile).mock.calls.slice(-2);
    expect(attempts.map(([url]) => url)).toEqual(["https://bucket.example/2", "https://bucket.example/3"]);
    expect(attempts.every(([, body]) => body === selected)).toBe(true);
    expect(section().textContent).toContain("proposal.pdf · 1,2 MB");
  });

  it("stops after one renewed URL is also rejected", async () => {
    answers["leagueUploads:request"] = () => ({ uploadId: "u-proposal", url: "/put" });
    const refused = Object.assign(new Error("Unggahan gagal."), { status: 403 });
    vi.mocked(putFile).mockRejectedValueOnce(refused).mockRejectedValueOnce(refused);
    show();
    await act(async () => { choose(/^Proposal Teknis/, new File(["%PDF"], "proposal.pdf", { type: "application/pdf" })); });
    expect(calls.map(([name]) => name)).toEqual(["leagueUploads:request", "leagueUploads:request"]);
    expect(alerts()).toEqual(["Unggahan gagal."]);
  });

  it("lets the captain retry a lost confirmation without reselecting or sending the file again", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    at("2026-12-22T10:00:00+07:00");
    answers["leagueUploads:request"] = () => ({ uploadId: "sent", url: "https://bucket.example/put" });
    answers["leagueUploads:confirm"] = () => { throw new TypeError("offline"); };
    show();
    await act(async () => { choose(/^Proposal Teknis/, new File(["%PDF"], "proposal.pdf", { type: "application/pdf" })); });
    await act(() => vi.advanceTimersByTimeAsync(7000));
    expect(calls.slice(1)).toEqual(Array(4).fill(["leagueUploads:confirm", { uploadId: "sent" }]));
    answers["leagueUploads:confirm"] = () => ({ file: stored("proposal") });
    await act(async () => { press(/Coba lagi tanpa memilih ulang/); });
    expect(calls.at(-1)).toEqual(["leagueUploads:confirm", { uploadId: "sent" }]);
    expect(puts).toHaveLength(1);
    expect(section().textContent).toContain("proposal.pdf · 1,2 MB");
    expect(within(section()).queryByRole("alert")).toBeNull();
  });

  it.each([403, 409, 429])("does not retry a %i refusal or submit the form", async (status) => {
    answers["leagueUploads:request"] = () => { throw Object.assign(new Error(), { status, data: { message: "Ditolak." } }); };
    show();
    choose(/^Proposal Teknis/, new File(["%PDF"], "proposal.pdf", { type: "application/pdf" }));
    await waitFor(() => expect(alerts()).toEqual(["Ditolak."]));
    expect(calls).toHaveLength(1);
    expect(puts).toEqual([]);
    expect(section().textContent).not.toContain("Coba lagi tanpa memilih ulang");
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
    await waitFor(() => expect(alerts()).toContain("Poster karya berukuran 800 × 1000 piksel. Minimal 1080 × 1350."));
  });

  it("says uploads are not ready without a bucket", () => {
    show(mine(), submission({ uploadsReady: false }));
    expect(within(section()).getByRole("status").textContent).toBe("Unggahan berkas belum siap. Coba lagi nanti.");
    expect((screen.getByLabelText(/^Proposal Teknis/) as HTMLInputElement).disabled).toBe(true);
  });

  it("names what is missing instead of handing in, then hands in the whole form in one save", async () => {
    answers["leagueSubmissions:save"] = () => ({ version: 1, receipt: "KR23456789AB", submittedAt: Date.now() });
    show(mine(), legacy(softwareFiles.slice(0, 2)));
    press(/^Kumpulkan karya/);
    expect(alerts()).toEqual(["Belum lengkap: Surat Pernyataan Orisinalitas."]);
    answers["leagueUploads:request"] = () => ({ uploadId: "u-orisinalitas", url: "https://bucket.example/put" });
    answers["leagueUploads:confirm"] = () => ({ file: stored("orisinalitas") });
    choose(/^Surat Pernyataan Orisinalitas/, new File(["%PDF-1.7"], "orisinalitas.pdf", { type: "application/pdf" }));
    await waitFor(() => expect(section().textContent).toContain("orisinalitas.pdf · 1,2 MB"));
    press(/^Kumpulkan karya/);
    expect(alerts()).toEqual(["Centang pernyataan di atas tombol Kumpulkan karya."]);
    fireEvent.click(screen.getByRole("checkbox"));
    press(/^Kumpulkan karya/);
    await waitFor(() => expect(calls.at(-1)?.[0]).toBe("leagueSubmissions:save"));
    expect(calls.at(-1)?.[1]).toEqual({ base: 0, accepted: true, links: softwareLinks, files: ["proposal", "poster", "orisinalitas"].map((field) => ({ field, uploadId: `u-${field}` })) });
  });

  it("lets the captain submit multiple checking files without treating missing hashes as duplicates", async () => {
    answers["leagueUploads:request"] = ({ field }: { field: string }) => ({ uploadId: `u-${field}`, url: "/put" });
    answers["leagueUploads:confirm"] = ({ uploadId }: { uploadId: string }) => ({
      checking: true, file: { ...stored(uploadId.slice(2)), sha256: "" },
    });
    answers["leagueSubmissions:save"] = () => ({ pending: true, submittedAt: Date.now() });
    show(mine(), legacy([softwareFiles[1]]));
    await act(async () => {
      choose(/^Proposal Teknis/, new File(["%PDF"], "p.pdf", { type: "application/pdf" }));
      choose(/^Surat Pernyataan Orisinalitas/, new File(["%PDF"], "o.pdf", { type: "application/pdf" }));
    });
    expect(section().textContent).toContain("Kamu sudah bisa menekan Kumpulkan karya");
    expect(within(section()).getAllByText("Sedang diperiksa")).toHaveLength(2);
    expect(within(section()).queryByRole("button", { name: /Unduh Proposal/ })).toBeNull();
    fireEvent.click(screen.getByRole("checkbox"));
    await act(async () => { press(/^Kumpulkan karya/); });
    expect(calls.at(-1)).toEqual(["leagueSubmissions:save", { base: 0, accepted: true, links: softwareLinks, files: softwareFiles.map(({ field, uploadId }) => ({ field, uploadId })) }]);
  });

  it("removes a rejected checking file and names the failure before save, without a second PUT", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    at("2026-12-22T10:00:00+07:00");
    answers["leagueUploads:request"] = () => ({ uploadId: "u-poster", url: "/put" });
    answers["leagueUploads:confirm"] = () => ({ checking: true, file: stored("poster", "poster.png") });
    show();
    await act(async () => { choose(/^Poster karya/, new File(["png"], "poster.png", { type: "image/png" })); });
    answers["leagueUploads:confirm"] = () => ({ error: "Poster terlalu kecil." });
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(alerts()).toContain("Poster terlalu kecil.");
    expect(within(section()).queryByText("Sedang diperiksa")).toBeNull();
    expect(puts).toHaveLength(1);
  });

  it("says so under each item that holds the same file as another, and waits to hand in", () => {
    const files = ["proposal", "bmc", "keuangan", "poster", "orisinalitas"].map((field) => ({ ...stored(field), ...(field === "bmc" || field === "orisinalitas" ? { sha256: sha("proposal") } : {}) }));
    show(mine({ track: "business", trackName: "Business Plan" }), submission({ track: "business", draft: { revision: 3, updatedAt: Date.now(), links: [], files } }));
    const canvas = screen.getByLabelText(/^Business Model Canvas/);
    expect(document.getElementById(canvas.getAttribute("aria-describedby")!.split(" ")[1])?.textContent).toBe("Berkas ini sama persis dengan Proposal dan Surat Pernyataan Orisinalitas. Tiap butir perlu berkasnya sendiri.");
    expect(screen.getByLabelText(/^Model Keuangan/).getAttribute("aria-invalid")).toBe("false");
    fireEvent.click(screen.getByRole("checkbox"));
    press(/^Kumpulkan karya/);
    expect(screen.getByText("Proposal, Business Model Canvas, dan Surat Pernyataan Orisinalitas berisi berkas yang sama persis. Unggah berkas yang benar untuk tiap butir, lalu kumpulkan.")).toBeTruthy();
    expect(calls).toEqual([]);
  });

  it("waits to hand in while registration documents are missing, and points to Dokumen", () => {
    show(mine(), { ...legacy(), documentsMissing: 2 });
    expect(section().textContent).toContain("Dokumen pendaftaran dulu. 2 dokumen anggota timmu belum diunggah.");
    expect(within(section()).getByRole("link", { name: "menu Dokumen" }).getAttribute("href")).toBe("/league/peserta/dokumen");
    fireEvent.click(screen.getByRole("checkbox"));
    press(/^Kumpulkan karya/);
    expect(alerts()).toEqual(["Dokumen pendaftaran timmu belum lengkap: 2 dokumen belum diunggah. Unggah dulu di menu Dokumen, lalu kumpulkan karya."]);
    expect(calls).toEqual([]);
  });

  it("asks before the page is left with pending edits, and not otherwise", () => {
    show(mine(), legacy());
    const leave = () => { const event = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(event); return event.defaultPrevented; };
    expect(leave()).toBe(false);
    fireEvent.change(screen.getByLabelText(/^Tautan video demonstrasi/), { target: { value: "https://youtu.be/baru" } });
    expect(leave()).toBe(true);
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const link = screen.getAllByRole("link").find((item) => item.getAttribute("target") !== "_blank" && !item.getAttribute("href")!.startsWith("#"))!;
    expect(fireEvent.click(link)).toBe(false);
    expect(confirm).toHaveBeenCalledWith("Perubahan karya belum disimpan. Tinggalkan halaman ini?");
    confirm.mockRestore();
  });
});

describe("what was handed in", () => {
  const press = (name: RegExp | string) => fireEvent.click(within(section()).getByRole("button", { name }));
  const alerts = () => within(section()).getAllByRole("alert").map((alert) => alert.textContent);
  const handed = (extra: object = {}) => submission({ final, versions: 1, changed: false, ...extra });

  it("shows the on-time hand-in after midnight without promising a receipt or allowing edits", () => {
    at("2027-01-07T00:00:00+07:00");
    const verification = { submittedAt: Date.now() - 1, error: null };
    show(mine(), submission({ verification }));
    expect(section().textContent).toContain("Formulir diterima Rabu, 6 Januari 2027, 23.59 WIB");
    expect(section().textContent).not.toContain("Tidak terkumpul");
    expect(section().textContent).not.toContain("tidak mengumpulkan karya");
    expect(section().textContent).not.toContain("Nomor tanda terima");
    expect(within(section()).queryByRole("button", { name: /Kumpulkan karya/ })).toBeNull();
  });

  it("names the refusal and the earlier form still in contention after close", () => {
    at("2027-01-07T00:00:00+07:00");
    show(mine(), submission({ verification: { submittedAt: Date.now() - 60_001, refused: "Poster terlalu kecil.", error: null } }));
    expect(section().textContent).toContain("Formulir terbaru gagal: Poster terlalu kecil. Formulir sebelumnya sedang diperiksa.");
    expect(section().textContent).toContain("23.58 WIB");
    expect(section().textContent).toContain("formulir terakhir yang lolos pemeriksaan dan diterima tepat waktu");
    expect(within(section()).queryByRole("button", { name: "Ubah formulir" })).toBeNull();
  });

  it("keeps the old receipt and the reason if a pending replacement fails", () => {
    const verification = { submittedAt: Date.now(), error: null, form: { files: softwareFiles, links: softwareLinks } };
    const view = show(mine(), handed({ verification }));
    expect(section().textContent).toContain("Karya ini tetap berlaku sampai perubahan lolos pemeriksaan.");
    expect(within(section()).getByRole("button", { name: "Ubah formulir" })).toBeTruthy();
    queries["leagueSubmissions:current"] = handed({ verification: { ...verification, error: "Poster terlalu kecil." } });
    view.rerender(<PesertaShell><PesertaWorks /></PesertaShell>);
    expect(alerts()[0]).toContain("Poster terlalu kecil. Karya sebelumnya tetap berlaku.");
    expect(section().textContent).toContain(final.receipt);
    expect(within(section()).getByRole("button", { name: "Ubah karya" })).toBeTruthy();
  });

  it.each([false, true])("recovers accepted files and edited links, never the refused poster (previous receipt: %s)", async (previous) => {
    const passing = { ...stored("proposal", "proposal-baru.pdf"), uploadId: "u-baru" };
    const links = [...softwareLinks.slice(0, 2), { field: "video", url: "https://youtu.be/perbaikan" }];
    const verification = { submittedAt: Date.now(), error: "Poster terlalu kecil.", form: { files: [passing, softwareFiles[2]], links } };
    show(mine(), previous ? handed({ verification }) : submission({ verification }));
    if (previous) press("Ubah karya");
    const form = within(section().querySelector("form")!);
    expect(form.getByText(/proposal-baru.pdf/)).toBeTruthy();
    expect(form.queryByRole("button", { name: "Unduh Poster karya" })).toBeNull();
    expect((form.getByLabelText(/^Tautan video demonstrasi/) as HTMLInputElement).value).toBe(links[2].url);
    expect((form.getByRole("checkbox") as HTMLInputElement).checked).toBe(false);
    answers["leagueUploads:request"] = () => ({ uploadId: "u-fixed", url: "/put" });
    answers["leagueUploads:confirm"] = () => ({ file: { ...stored("poster", "fixed.png"), uploadId: "u-fixed" } });
    answers["leagueSubmissions:save"] = () => ({ pending: true, submittedAt: Date.now() });
    await act(async () => { choose(/^Poster karya/, new File(["png"], "fixed.png", { type: "image/png" })); });
    expect(puts).toHaveLength(1);
    expect(calls).toHaveLength(2);
    fireEvent.click(form.getByRole("checkbox"));
    await act(async () => { press(previous ? /^Simpan perubahan/ : /^Kumpulkan karya/); });
    expect(calls.at(-1)).toEqual(["leagueSubmissions:save", { base: previous ? 1 : 0, accepted: true, links, files: [
      { field: "proposal", uploadId: "u-baru" }, { field: "poster", uploadId: "u-fixed" }, { field: "orisinalitas", uploadId: "u-orisinalitas" },
    ] }]);
  });

  it.each([false, true])("lets a captain replace a pending hand-in even if it passes while editing (published: %s)", async (published) => {
    const verification = { submittedAt: Date.now(), error: null, form: { files: softwareFiles, links: softwareLinks } };
    const view = show(mine(), submission({ verification }));
    press("Ubah formulir");
    const url = "https://youtu.be/updated";
    fireEvent.change(screen.getByLabelText(/^Tautan video demonstrasi/), { target: { value: url } });
    if (published) {
      queries["leagueSubmissions:current"] = handed({ final: { ...final, submittedAt: verification.submittedAt } });
      view.rerender(<PesertaShell><PesertaWorks /></PesertaShell>);
    }
    fireEvent.click(screen.getByRole("checkbox"));
    await act(async () => { press(/^Kumpulkan karya/); });
    expect(calls).toEqual([["leagueSubmissions:save", expect.objectContaining({ base: published ? 1 : 0, links: [...softwareLinks.slice(0, 2), { field: "video", url }] })]]);
  });

  it("keeps edits and saves against A's receipt when B fails and A passes while editing B", async () => {
    const b = { submittedAt: Date.now(), error: null, form: { files: softwareFiles, links: softwareLinks } };
    const view = show(mine(), submission({ verification: b }));
    press("Ubah formulir");
    const url = "https://youtu.be/corrected";
    fireEvent.change(screen.getByLabelText(/^Tautan video demonstrasi/), { target: { value: url } });
    queries["leagueSubmissions:current"] = handed({
      final: { ...final, submittedAt: b.submittedAt - 60_000 },
      verification: { ...b, error: "Poster terlalu kecil." },
    });
    view.rerender(<PesertaShell><PesertaWorks /></PesertaShell>);
    expect(section().textContent).not.toContain("diubah dari perangkat lain");
    fireEvent.click(screen.getByRole("checkbox"));
    await act(async () => { press(/^Kumpulkan karya/); });
    expect(calls).toEqual([["leagueSubmissions:save", expect.objectContaining({
      base: 1, links: [...softwareLinks.slice(0, 2), { field: "video", url }],
    })]]);
  });

  it("still blocks a newer receipt from another device while editing a pending form", () => {
    const verification = { submittedAt: Date.now(), error: null, form: { files: softwareFiles, links: softwareLinks } };
    const view = show(mine(), submission({ verification }));
    press("Ubah formulir");
    queries["leagueSubmissions:current"] = handed({ final: { ...final, submittedAt: verification.submittedAt + 1 } });
    view.rerender(<PesertaShell><PesertaWorks /></PesertaShell>);
    expect(alerts()[0]).toContain("diubah dari perangkat lain");
  });

  it("never renders the recovery form for a failed hand-in after close", () => {
    at("2027-01-07T00:00:00+07:00");
    show(mine(), submission({ verification: { submittedAt: Date.now() - 1, error: "Poster terlalu kecil.", form: { files: softwareFiles.slice(0, 1), links: softwareLinks } } }));
    expect(section().querySelector("form")).toBeNull();
    expect(alerts()[0]).toContain("Poster terlalu kecil.");
    expect(section().textContent).not.toContain("kumpulkan ulang");
  });

  it("shows every member the time, the receipt number and each item, never a version number", async () => {
    const { container } = show(mine({ captain: false }), handed({ captain: false }));
    const receipt = within(section()).getByRole("region", { name: "Karya terkumpul" });
    expect(receipt.textContent).toContain("Dikumpulkan Selasa, 22 Desember 2026, 09.30 WIB oleh Rania Putri. Nomor tanda terima KR23456789AB.");
    expect(receipt.textContent).toContain("proposal.pdf · 1,2 MB");
    expect(within(receipt).getByRole("link", { name: "https://youtu.be/abc" })).toBeTruthy();
    expect(within(receipt).getAllByRole("button", { name: /^Unduh/ })).toHaveLength(3);
    expect(receipt.textContent).toContain("Kapten timmu bisa mengubah karya ini sampai batas waktu.");
    expect(section().textContent).not.toMatch(/versi|Versi|SHA-256|draf|Draf/);
    expect(section().querySelector("form")).toBeNull();
    expect(within(section()).queryByRole("button", { name: /Ubah|Hapus|Kumpulkan|Simpan/ })).toBeNull();
    await accessible(container);
    cleanup();
    show(mine({ captain: false }), handed({ captain: false, changed: true, versions: 3, final: { ...final, version: 3, submittedAt: Date.parse("2026-12-24T20:15:00+07:00") } }));
    expect(section().textContent).toContain("Terakhir diubah Kamis, 24 Desember 2026, 20.15 WIB oleh Rania Putri.");
    expect(section().textContent).not.toMatch(/versi|Versi/);
  });

  it("opens the form filled with what is handed in behind \"Ubah karya\", and \"Batal\" drops the edits", async () => {
    show(mine(), handed());
    expect(section().querySelector("form")).toBeNull();
    press("Ubah karya");
    expect(document.activeElement?.textContent).toBe("Ubah karya");
    const video = screen.getByLabelText(/^Tautan video demonstrasi/) as HTMLInputElement;
    expect(video.value).toBe("https://youtu.be/abc");
    expect(section().querySelector("form")?.textContent).toContain("poster.pdf · 1,2 MB");
    fireEvent.change(video, { target: { value: "https://youtu.be/lain" } });
    press(/^Hapus Poster karya/);
    press("Batal");
    expect(section().querySelector("form")).toBeNull();
    expect(document.activeElement?.id).toBe("league-works-receipt-title");
    expect(calls).toEqual([]);
    press("Ubah karya");
    expect((screen.getByLabelText(/^Tautan video demonstrasi/) as HTMLInputElement).value).toBe("https://youtu.be/abc");
    expect(section().querySelector("form")?.textContent).toContain("poster.pdf · 1,2 MB");
  });

  it("refuses a save that leaves an item empty, naming it, then swaps the whole submission on \"Simpan perubahan\"", async () => {
    answers["leagueSubmissions:save"] = () => ({ version: 2, receipt: "KRBBBBBBBBBB", submittedAt: Date.now() });
    show(mine(), handed());
    press("Ubah karya");
    press(/^Simpan perubahan/);
    expect(alerts()).toEqual(["Belum ada yang diubah."]);
    press(/^Hapus Poster karya/);
    press(/^Simpan perubahan/);
    expect(alerts()).toEqual(["Belum lengkap: Poster karya."]);
    answers["leagueUploads:request"] = () => ({ uploadId: "u-baru", url: "https://bucket.example/put" });
    answers["leagueUploads:confirm"] = () => ({ file: { ...stored("poster", "poster-baru.png"), uploadId: "u-baru", sha256: "b".repeat(64) } });
    choose(/^Poster karya/, new File(["png"], "poster-baru.png", { type: "image/png" }));
    await waitFor(() => expect(section().querySelector("form")?.textContent).toContain("poster-baru.png"));
    // What is handed in has not moved yet.
    expect(within(section()).getByRole("region", { name: "Karya terkumpul" }).textContent).toContain("poster.pdf");
    fireEvent.click(screen.getByRole("checkbox"));
    press(/^Simpan perubahan/);
    await waitFor(() => expect(section().querySelector("form")).toBeNull());
    expect(calls.at(-1)).toEqual(["leagueSubmissions:save", { base: 1, accepted: true, links: softwareLinks, files: [{ field: "proposal", uploadId: "u-proposal" }, { field: "poster", uploadId: "u-baru" }, { field: "orisinalitas", uploadId: "u-orisinalitas" }] }]);
    expect(document.activeElement?.id).toBe("league-works-receipt-title");
  });

  it("says so when another device changed the work first, and keeps the form", async () => {
    answers["leagueSubmissions:save"] = () => { throw Object.assign(new Error("x"), { data: { code: "CONFLICT", message: "Karya timmu diubah dari perangkat lain; muat ulang halaman ini, lalu ubah lagi." } }); };
    show(mine(), handed());
    press("Ubah karya");
    fireEvent.change(screen.getByLabelText(/^Tautan video demonstrasi/), { target: { value: "https://youtu.be/lain" } });
    fireEvent.click(screen.getByRole("checkbox"));
    press(/^Simpan perubahan/);
    await waitFor(() => expect(alerts()).toEqual(["Karya timmu diubah dari perangkat lain; muat ulang halaman ini, lalu ubah lagi."]));
    expect(section().querySelector("form")).not.toBeNull();
  });

  it("tells an open form at once that another device saved, keeps what was typed, and sends nothing", () => {
    const view = show(mine(), handed());
    press("Ubah karya");
    fireEvent.change(screen.getByLabelText(/^Tautan video demonstrasi/), { target: { value: "https://youtu.be/lain" } });
    queries["leagueSubmissions:current"] = handed({ changed: true, versions: 2, final: { ...final, version: 2, receipt: "KRBBBBBBBBBB" } });
    view.rerender(<PesertaShell><PesertaWorks /></PesertaShell>);
    expect(alerts()).toEqual(["Karya timmu diubah dari perangkat lain. Formulir ini dibuka sebelum perubahan itu, jadi tidak bisa disimpan. Muat ulang halaman ini, lalu ubah lagi."]);
    expect((screen.getByLabelText(/^Tautan video demonstrasi/) as HTMLInputElement).value).toBe("https://youtu.be/lain");
    fireEvent.click(screen.getByRole("checkbox"));
    press(/^Simpan perubahan/);
    expect(alerts()).toContain("Karya timmu diubah dari perangkat lain; muat ulang halaman ini, lalu ubah lagi.");
    expect(calls).toEqual([]);
    press("Batal");
    expect(section().querySelector("form")).toBeNull();
    expect(within(section()).getByRole("region", { name: "Karya terkumpul" }).textContent).toContain("KRBBBBBBBBBB");
  });

  it("is read-only after the deadline, with the receipt or a plain line that nothing was handed in", () => {
    at("2027-01-07T08:00:00+07:00");
    show(mine(), handed());
    expect(section().textContent).toContain("Pengumpulan karya dan poster ditutup Rabu, 6 Januari 2027, 23.59 WIB.");
    expect(section().textContent).toContain("Ini karya yang dinilai.");
    expect(section().querySelector("form")).toBeNull();
    expect(within(section()).queryByRole("button", { name: /Ubah|Hapus|Kumpulkan|Simpan/ })).toBeNull();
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

  it("does not claim the team missed the deadline or has a receipt while checking", () => {
    at("2027-01-07T00:00:00+07:00");
    expect(next(mine({ trackLocked: true, works: { submittedAt: null, changed: false, verification: "checking" } })).textContent).toContain("Karya timmu sedang diperiksa");
    expect(document.body.textContent).not.toContain("Tidak terkumpul");
    expect(document.body.textContent).not.toContain("sudah terkumpul");
    cleanup();
    expect(next(mine({ works: { submittedAt: final.submittedAt, changed: false, verification: "failed" } })).textContent).toContain("Karya sebelumnya tetap berlaku.");
  });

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
