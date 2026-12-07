import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { getFunctionName, type FunctionReference } from "convex/server";
import { GogoTeachers } from "./teachers";
import { GogoChannels } from "./channels";
import { ViewerContext, type DashboardViewer } from "../viewer";
import { keysFor } from "../viewer.testing";

const teacherId = "123456789012345678";
let results: Record<string, unknown> = {};
const mutations: Record<string, ReturnType<typeof vi.fn>> = {
  "gogo:allowTeacher": vi.fn(async () => null), "gogo:removeTeacher": vi.fn(async () => null),
  "gogo:saveChannel": vi.fn(async () => null), "gogo:resetChannels": vi.fn(async () => null),
};
vi.mock("convex/react", () => ({
  useQuery: (ref: FunctionReference<"query">, args: unknown) => (args === "skip" ? undefined : results[getFunctionName(ref)]),
  useMutation: (ref: FunctionReference<"mutation">) => mutations[getFunctionName(ref)],
}));

const viewer: DashboardViewer = { id: "me" as DashboardViewer["id"], name: "Saya", email: "me@example.com", role: "owner", active: true, onboarded: true, permissions: keysFor("owner"), roles: [], memberType: "core", division: "Technical", tagConfirmed: false, campus: "", studyProgram: "", instagram: "", doorHelper: false, photo: null, photoUploaded: false };
const show = (ui: React.ReactNode, extra: Partial<DashboardViewer> = {}) => render(<ViewerContext.Provider value={{ ...viewer, ...extra }}>{ui}</ViewerContext.Provider>);
const accessible = async (container: HTMLElement) => {
  const result = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map(({ id, nodes }) => ({ id, elements: nodes.map((node) => node.html) }))).toEqual([]);
};

afterEach(() => { cleanup(); vi.unstubAllGlobals(); results = {}; Object.values(mutations).forEach((fn) => fn.mockClear()); });

const teachers = {
  teachers: [
    { discordId: teacherId, name: "Raka Wibisono", allowedAt: 1, allowedBy: { via: "discord", name: "Admin Server" } },
    { discordId: "223456789012345678", name: null, allowedAt: 2, allowedBy: { via: "dashboard", name: "Nadia" } },
  ],
};

// Who may change the teachers comes with the overview (#673): owners and Moderator Discord.
const manages = { "gogo:overview": { canManageTeachers: true } };
const sees = { "gogo:overview": { canManageTeachers: false } };

describe("Pengajar", () => {
  it("lists teachers with who allowed them, and is accessible", async () => {
    results = { ...manages, "gogo:teachers": teachers };
    const { container } = show(<GogoTeachers />);
    const rows = within(screen.getByRole("region", { name: "Pengajar Gogo" })).getAllByRole("row").slice(1);
    expect(rows[0].textContent).toContain("di Discord oleh Admin Server");
    expect(rows[1].textContent).toContain("Tanpa nama");
    expect(rows[1].textContent).toContain("di dashboard oleh Nadia");
    await accessible(container);
  });

  it("lets owners search members who linked Discord by name or Discord username and allow one", async () => {
    results = { ...manages, "gogo:teachers": teachers, "gogo:teacherCandidates": [{ discordId: "323456789012345678", name: "Sari Lestari", username: "sari.dev" }] };
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    Element.prototype.scrollIntoView = vi.fn();
    show(<GogoTeachers />);
    const search = screen.getByRole("combobox", { name: "Cari anggota" });
    expect(search.getAttribute("placeholder")).toBe("Nama atau username Discord");
    await userEvent.type(search, "sari.d");
    // The Discord username tells namesakes apart (#673), named for screen readers.
    const option = await screen.findByRole("option", { name: "Sari Lestari" });
    expect(option.textContent).toBe("Sari LestariDiscord: sari.dev");
    expect(document.getElementById(option.getAttribute("aria-describedby")!)?.textContent).toBe("Discord: sari.dev");
    await userEvent.click(option);
    expect((search as HTMLInputElement).value).toBe("Sari Lestari");
    await userEvent.click(screen.getByRole("button", { name: "Izinkan" }));
    expect(mutations["gogo:allowTeacher"]).toHaveBeenCalledWith({ discordId: "323456789012345678" });
  });

  it("lets owners allow by Discord id and remove after a confirmation", async () => {
    results = { ...manages, "gogo:teachers": teachers };
    show(<GogoTeachers />);
    await userEvent.type(screen.getByLabelText("Atau ID Discord"), "12345");
    await userEvent.click(screen.getByRole("button", { name: "Izinkan" }));
    expect(screen.getByRole("alert").textContent).toContain("17 sampai 20 angka");
    expect(mutations["gogo:allowTeacher"]).not.toHaveBeenCalled();
    await userEvent.clear(screen.getByLabelText("Atau ID Discord"));
    await userEvent.type(screen.getByLabelText("Atau ID Discord"), "423456789012345678");
    await userEvent.click(screen.getByRole("button", { name: "Izinkan" }));
    expect(mutations["gogo:allowTeacher"]).toHaveBeenCalledWith({ discordId: "423456789012345678" });

    await userEvent.click(screen.getByRole("button", { name: "Hapus pengajar Raka Wibisono" }));
    await userEvent.click(within(await screen.findByRole("alertdialog", { name: "Hapus pengajar ini?" })).getByRole("button", { name: "Hapus" }));
    expect(mutations["gogo:removeTeacher"]).toHaveBeenCalledWith({ discordId: teacherId });
  });

  it("shows admins the list without the controls", () => {
    results = { ...sees, "gogo:teachers": teachers };
    show(<GogoTeachers />, { role: "member" });
    expect(screen.queryByRole("button", { name: "Izinkan" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Hapus pengajar/ })).toBeNull();
    expect(screen.getByText(/Hanya pemilik dan moderator Discord/)).toBeTruthy();
  });

  it("gives a Moderator Discord who isn't staff the controls (#673)", () => {
    results = { ...manages, "gogo:teachers": teachers };
    show(<GogoTeachers />, { role: "member" });
    expect(screen.getByRole("button", { name: "Izinkan" })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /Hapus pengajar/ })).toHaveLength(2);
  });
});

const channel = { channelId: "1571107405788618853", name: "ngobrol", category: "Komunitas", envChat: true, reads: true, chimes: true, liveliness: "normal", paused: false, pausedUntil: null };

describe("Channel", () => {
  it("says the environment decides until staff save, and shows each channel's env value", async () => {
    results = { "gogo:channels": { configured: false, channels: [channel, { ...channel, channelId: "2", name: "info", envChat: false, reads: false }] } };
    const { container } = show(<GogoChannels />);
    expect(screen.queryByRole("button", { name: "Kembali ke env" })).toBeNull();
    const rows = within(screen.getByRole("region", { name: "Channel Gogo" })).getAllByRole("row").slice(1);
    expect(rows[0].textContent).toContain("Dibaca menurut env");
    expect(rows[1].textContent).toContain("Tidak ada di env");
    expect((within(rows[1]).getByRole("checkbox", { name: "Ikut nimbrung di #info" }) as HTMLInputElement).disabled).toBe(true);
    await accessible(container);
  });

  it("saves a change with the row's other settings", async () => {
    results = { "gogo:channels": { configured: true, channels: [channel] } };
    show(<GogoChannels />);
    await userEvent.click(screen.getByRole("checkbox", { name: "Ikut nimbrung di #ngobrol" }));
    expect(mutations["gogo:saveChannel"]).toHaveBeenCalledWith({ channelId: channel.channelId, reads: true, chimes: false, liveliness: "normal", paused: false, pausedUntil: null });
  });

  it("shows a pause end and hands the choice back to the environment after a confirmation", async () => {
    const until = Date.now() + 3_600_000;
    results = { "gogo:channels": { configured: true, channels: [{ ...channel, paused: true, pausedUntil: until }] } };
    show(<GogoChannels />);
    expect(screen.getByText(/Dijeda sampai/, { selector: ".select-value, .select-value *" })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Kembali ke env" }));
    await userEvent.click(within(await screen.findByRole("alertdialog", { name: "Kembali ke env?" })).getByRole("button", { name: "Kembali ke env" }));
    expect(mutations["gogo:resetChannels"]).toHaveBeenCalledWith({});
  });
});
