import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { ConvexError } from "convex/values";
import { getFunctionName, type FunctionReference } from "convex/server";
import { ParticipantProfileForm } from "./profile";

// The participant profile (#458), against a fake Convex.
const saveProfile = vi.fn<(values: unknown) => Promise<null>>(async () => null);
const queries: Record<string, unknown> = {};
vi.mock("convex/react", () => ({
  useConvexAuth: () => ({ isLoading: false, isAuthenticated: true }),
  useQuery: (ref: FunctionReference<"query">, args: unknown) => args === "skip" ? undefined : queries[getFunctionName(ref)],
  useMutation: (ref: FunctionReference<"mutation">) => getFunctionName(ref) === "league:saveProfile" ? saveProfile : vi.fn(async () => null),
}));
vi.mock("@/lib/auth-client", () => ({ authClient: { signOut: vi.fn(), signIn: { social: vi.fn() } } }));

const accessible = async (container: HTMLElement) => {
  const result = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map(({ id, nodes }) => ({ id, elements: nodes.map((node) => node.html) }))).toEqual([]);
};
// A focused picker opens its list and hides the rest from the accessibility tree, as a modal would, so look past that.
const combo = (name: RegExp) => screen.getByRole("combobox", { name, hidden: true }) as HTMLInputElement;
const member = { fullName: "Rania Putri", institutionKind: "campus", campus: "IPB University", studyProgram: "Ilmu Komputer" } as const;

afterEach(() => { cleanup(); saveProfile.mockReset(); for (const key of Object.keys(queries)) delete queries[key]; });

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
    saveProfile.mockRejectedValueOnce(new ConvexError({ code: "VALIDATION", message: "Periksa isian yang ditandai, lalu simpan lagi.", fields: { fullName: "Maksimal 120 karakter." } }));
    render(<ParticipantProfileForm initial={member} submitLabel="Simpan profil" />);
    await userEvent.click(screen.getByRole("button", { name: "Simpan profil" }));
    expect(screen.getByRole("alert").textContent).toContain("Periksa isian yang ditandai");
    expect(screen.getByLabelText(/^Nama lengkap/).getAttribute("aria-invalid")).toBe("true");
  });
});
