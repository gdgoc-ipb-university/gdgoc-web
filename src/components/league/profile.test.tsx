import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { apiError } from "@/lib/backend/api-error.stub";
import { getFunctionName, type FunctionReference } from "convex/server";
import { LeagueRegistration } from "./daftar";
import { ParticipantProfileForm } from "./profile";

// The participant profile (#458) and the Daftar states around it, against a fake backend.
const saveProfile = vi.fn<(values: unknown) => Promise<null>>(async () => null);
const queries: Record<string, unknown> = {};
vi.mock("@/lib/backend/hooks", () => ({
  useBackendAuth: () => ({ isLoading: false, isAuthenticated: true }),
  useQuery: (ref: FunctionReference<"query">, args: unknown) => args === "skip" ? undefined : queries[getFunctionName(ref)],
  useMutation: (ref: FunctionReference<"mutation">) => getFunctionName(ref) === "league:saveProfile" ? saveProfile : vi.fn(async () => null),
}));
const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
vi.mock("@/lib/auth-client", () => ({ authClient: { signOut: vi.fn(), signIn: { social: vi.fn() } } }));

const accessible = async (container: HTMLElement) => {
  const result = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map(({ id, nodes }) => ({ id, elements: nodes.map((node) => node.html) }))).toEqual([]);
};
// A focused picker opens its list and hides the rest from the accessibility tree, as a modal would, so look past that.
const combo = (name: RegExp) => screen.getByRole("combobox", { name, hidden: true }) as HTMLInputElement;
const member = { fullName: "Rania Putri", institutionKind: "campus", campus: "IPB University", studyProgram: "Ilmu Komputer" } as const;

afterEach(() => { cleanup(); saveProfile.mockReset(); replace.mockClear(); window.history.replaceState(null, "", "/"); for (const key of Object.keys(queries)) delete queries[key]; });

describe("participant profile form", () => {
  it("shows a member their member profile's answers to confirm, and saves them as they are", async () => {
    const { container } = render(<ParticipantProfileForm initial={member} fromMember submitLabel="Konfirmasi profil" />);
    expect((screen.getByLabelText(/^Nama lengkap/) as HTMLInputElement).value).toBe("Rania Putri");
    expect((screen.getByRole("radio", { name: "Mahasiswa" }) as HTMLInputElement).checked).toBe(true);
    expect(combo(/^Kampus/).value).toBe("IPB University");
    expect(combo(/^Program studi/).value).toBe("Ilmu Komputer");
    expect(screen.getByText(/Mengubahnya di sini tidak mengubah profil member-mu/)).toBeTruthy();
    expect(screen.queryByText(/Instagram/)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Konfirmasi profil" }));
    expect(saveProfile).toHaveBeenCalledWith(member);
    await accessible(container);
  });

  it("asks a newcomer for the level, then the school and major, before saving", async () => {
    const user = userEvent.setup();
    render(<ParticipantProfileForm initial={{ fullName: "Rania", campus: "", studyProgram: "" }} submitLabel="Simpan profil" />);
    expect(screen.queryByRole("combobox")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Simpan profil" }));
    expect(screen.getByText("Pilih kamu mahasiswa atau siswa SMA/SMK.")).toBeTruthy();
    expect(saveProfile).not.toHaveBeenCalled();

    await user.click(screen.getByRole("radio", { name: "Siswa SMA/SMK" }));
    await user.click(screen.getByRole("button", { name: "Simpan profil" }));
    expect(screen.getByText("Isi atau pilih nama sekolahmu.")).toBeTruthy();
    fireEvent.change(combo(/^Sekolah/), { target: { value: "SMAN 1 Bogor" } });
    fireEvent.change(combo(/^Jurusan/), { target: { value: "IPA" } });
    await user.type(screen.getByLabelText(/^Nama lengkap/), "  Putri ");
    await user.click(screen.getByRole("button", { name: "Simpan profil" }));
    expect(saveProfile).toHaveBeenCalledWith({ fullName: "Rania Putri", institutionKind: "school", campus: "SMAN 1 Bogor", studyProgram: "IPA" });
  });

  it("marks the fields the server refused", async () => {
    saveProfile.mockRejectedValueOnce(apiError({ code: "VALIDATION", message: "Periksa isian yang ditandai, lalu simpan lagi.", fields: { fullName: "Maksimal 120 karakter." } }));
    render(<ParticipantProfileForm initial={member} submitLabel="Simpan profil" />);
    await userEvent.click(screen.getByRole("button", { name: "Simpan profil" }));
    expect(screen.getByRole("alert").textContent).toContain("Periksa isian yang ditandai");
    expect(screen.getByLabelText(/^Nama lengkap/).getAttribute("aria-invalid")).toBe("true");
  });
});

describe("Daftar", () => {
  const viewer = { id: "u1", name: "Rania Putri", email: "rania@example.com", memberType: null, isAdmin: false, owner: false };
  const eligible = { eligible: true, openEarly: false, member: false, profile: member, team: null };
  const withoutProfile = { eligible: false, reason: "profile", openEarly: false, prefill: { fromMember: false, values: { fullName: "Rania Putri", campus: "", studyProgram: "" } }, teamName: null };
  // Registration is open unless a test moves the clock; production does not open early.
  beforeEach(() => { vi.useFakeTimers({ now: Date.parse("2026-12-08T10:00:00+07:00"), toFake: ["Date"] }); queries["league:opensEarly"] = false; });
  afterEach(() => { vi.useRealTimers(); });

  describe("before registration opens at 14.00 WIB on 7 December (Aldio, 7 December 2026)", () => {
    const opening = () => screen.getByRole("heading", { level: 1, name: "Pendaftaran dibuka Senin, 7 Desember 2026, 14.00 WIB." });
    beforeEach(() => { vi.setSystemTime(Date.parse("2026-12-07T13:59:59+07:00")); });

    it("offers a signed-out visitor no sign-in, only when it opens, the countdown and the pages already open", async () => {
      queries["auth:viewer"] = null;
      queries["league:mine"] = { eligible: false, reason: "signedOut", openEarly: false };
      const { container } = render(<LeagueRegistration />);
      expect(opening()).toBeTruthy();
      expect(screen.queryByRole("button")).toBeNull();
      expect(document.body.textContent).not.toMatch(/Lanjutkan dengan Google/);
      expect(container.querySelector(".league-countdown")).toBeTruthy();
      expect(screen.getByRole("link", { name: /^Buat twibbon/ }).getAttribute("href")).toBe("/league/twibbon");
      expect(screen.getByRole("link", { name: /^Lihat jadwal/ }).getAttribute("href")).toBe("/league/jadwal");
      await accessible(container);
    });

    it("shows a visitor already signed in the same, with Keluar, and no profile form or way to the dashboard", () => {
      for (const mine of [withoutProfile, eligible]) {
        queries["auth:viewer"] = viewer;
        queries["league:mine"] = mine;
        render(<LeagueRegistration />);
        expect(opening()).toBeTruthy();
        expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual(["Keluar"]);
        expect(screen.queryByLabelText(/^Nama lengkap/)).toBeNull();
        expect(replace).not.toHaveBeenCalled();
        cleanup();
      }
    });

    it("opens at 14.00.00 on the page's own clock, without a reload", async () => {
      queries["auth:viewer"] = null;
      queries["league:mine"] = { eligible: false, reason: "signedOut", openEarly: false };
      render(<LeagueRegistration />);
      expect(opening()).toBeTruthy();
      vi.setSystemTime(Date.parse("2026-12-07T14:00:00+07:00"));
      await vi.waitFor(() => expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Masuk untuk ikut Tech League."), { timeout: 2500 });
      expect(screen.getByRole("button", { name: /Lanjutkan dengan Google/ })).toBeTruthy();
    });

    it("opens early where staging sets LEAGUE_TEAMS_OPEN", () => {
      queries["league:opensEarly"] = true;
      queries["auth:viewer"] = null;
      queries["league:mine"] = { eligible: false, reason: "signedOut", openEarly: true };
      render(<LeagueRegistration />);
      expect(screen.getByRole("heading", { level: 1 }).textContent).toMatch(/^Masuk/);
    });
  });

  it("asks for the participant profile on the league, never sending anyone to member onboarding", async () => {
    queries["auth:viewer"] = viewer;
    queries["league:mine"] = { eligible: false, reason: "profile", prefill: { fromMember: false, values: { fullName: "Rania Putri", campus: "", studyProgram: "" } }, teamName: null };
    const { container } = render(<LeagueRegistration />);
    expect(screen.getByRole("button", { name: "Simpan profil" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: /dashboard/ })).toBeNull();
    expect(document.body.textContent).not.toMatch(/kenalan|perkenalan/);
    await accessible(container);
  });

  it("tells a member already in a team to confirm the profile prefilled from their member profile", () => {
    queries["auth:viewer"] = viewer;
    queries["league:mine"] = { eligible: false, reason: "profile", prefill: { fromMember: true, values: member }, teamName: "Tim Hujan" };
    render(<LeagueRegistration />);
    expect(screen.getByText(/Kamu sudah ada di Tim Hujan\./)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Konfirmasi profil" })).toBeTruthy();
  });

  it("refuses a deactivated member account", () => {
    queries["auth:viewer"] = viewer;
    queries["league:mine"] = { eligible: false, reason: "deactivated" };
    render(<LeagueRegistration />);
    expect(screen.getByRole("status").textContent).toContain("Akun ini sedang dinonaktifkan");
    expect(screen.queryByRole("button", { name: /profil/ })).toBeNull();
  });

  it("sends a participant with a complete profile on to Dashboard Peserta, and nobody else", () => {
    queries["auth:viewer"] = viewer;
    queries["league:mine"] = { eligible: false, reason: "profile", prefill: { fromMember: false, values: { fullName: "Rania Putri", campus: "", studyProgram: "" } }, teamName: null };
    render(<LeagueRegistration />);
    expect(replace).not.toHaveBeenCalled();
    cleanup();
    queries["league:mine"] = eligible;
    render(<LeagueRegistration />);
    expect(replace).toHaveBeenCalledWith("/league/peserta");
    expect(screen.getByRole("status").textContent).toContain("Membuka Dashboard Peserta");
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
  });

  it("keeps an invite in the address open on Daftar for a participant, greeted by their profile name", async () => {
    window.history.replaceState(null, "", "/daftar?undangan=ABCD2345");
    queries["auth:viewer"] = viewer;
    queries["league:mine"] = { ...eligible, member: true, profile: { ...member, fullName: "Putri Rania" } };
    queries["league:invite"] = null;
    render(<LeagueRegistration />);
    expect((await screen.findByRole("heading", { level: 1 })).textContent).toBe("Halo, Putri.");
    expect(replace).not.toHaveBeenCalled();
    expect(screen.getByRole("link", { name: /^Dashboard Peserta/ }).getAttribute("href")).toBe("/league/peserta");
    // The chapter's member dashboard is linked from Dashboard Peserta, not from an invite.
    expect(screen.queryByRole("link", { name: /dashboard member/i })).toBeNull();
  });

  it("asks a signed-out visitor to sign in", () => {
    queries["auth:viewer"] = null;
    queries["league:mine"] = { eligible: false, reason: "signedOut" };
    render(<LeagueRegistration />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toMatch(/^Masuk/);
  });
});
