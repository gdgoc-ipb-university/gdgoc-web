import { useEffect, useReducer } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { getFunctionName, type FunctionReference } from "convex/server";
import { pageOf } from "@/lib/list-params";
import { parseRichDoc } from "@/lib/rich-text";
import { TechSupportPage } from "./tech-support";

// The Tech Support pages against a fake backend.
const at = (value: string) => Date.parse(`${value}+07:00`);
const mine = [
  { _id: "r2", competition: "Gemastik 2026", competitionUrl: "https://gemastik.kemdikbud.go.id", deadline: "2099-11-20", participation: "team", teamName: "Tim Dino", helpKinds: ["Ideasi", "Review pitch deck"], progress: "Prototipe.", status: "matched", whatsapp: null, discord: null, mentorName: "Dika Aprilio Wibowo", submittedAt: at("2026-10-28T10:00:00"), updatedAt: 0 },
  { _id: "r1", competition: "Hology", competitionUrl: "https://hology.ub.ac.id", deadline: "2099-12-01", participation: "solo", teamName: null, helpKinds: ["Mock judging"], progress: "Ide.", status: "new", whatsapp: null, discord: null, mentorName: null, submittedAt: at("2026-10-30T10:00:00"), updatedAt: 0 },
];
const queries: Record<string, unknown> = { "techSupport:mine": mine };
type Request = (typeof mine)[number] & { whatsapp: string | null; discord: string | null };
// `techSupport:mine` is the member's requests, newest first; the server's page (#787) is cut from them, with the open
// count and the newest contact. Each set of arguments gives the same object, as the query cache does.
const pages = new WeakMap<object, Map<string, unknown>>();
const asked: { page: number; pageSize: number }[] = [];
function minePage(list: Request[], args: (typeof asked)[number]) {
  asked.push(args);
  if (!pages.has(list)) pages.set(list, new Map());
  const cache = pages.get(list)!, key = JSON.stringify(args);
  if (!cache.has(key)) {
    const shown = pageOf(list, args.page, args.pageSize), last = list.find((row) => row.whatsapp);
    cache.set(key, {
      rows: shown.rows.map((row) => ({ ...row, whatsapp: undefined, discord: undefined })), open: list.filter((row) => row.status !== "closed").length,
      contact: last ? { whatsapp: last.whatsapp, discord: last.discord } : null, total: shown.total, page: shown.page, pageSize: shown.pageSize, pageCount: shown.pageCount,
    });
  }
  return cache.get(key);
}
const mutations: Record<string, ReturnType<typeof vi.fn>> = { "techSupport:submit": vi.fn(async () => "r3") };
vi.mock("@/lib/backend/hooks", () => ({
  useQuery: (ref: FunctionReference<"query">, args: "skip" | (typeof asked)[number]) => {
    if (args === "skip") return undefined;
    const name = getFunctionName(ref), result = queries[name];
    return name === "techSupport:mine" && Array.isArray(result) ? minePage(result, args) : result;
  },
  useMutation: (ref: FunctionReference<"mutation">) => mutations[getFunctionName(ref)] ?? vi.fn(async () => null),
}));
vi.mock("./rich-text-editor", async () => ({ RichTextEditor: (await import("./rich-text-editor.stub")).RichTextEditorStub }));

const accessible = async (container: HTMLElement) => {
  const result = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map(({ id, nodes }) => ({ id, elements: nodes.map((node) => node.html) }))).toEqual([]);
};

// Next updates `useSearchParams` after pushState and replaceState; the fake does the same with an event.
vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => {
    const [, rerender] = useReducer((count: number) => count + 1, 0);
    useEffect(() => { window.addEventListener("test:url", rerender); return () => window.removeEventListener("test:url", rerender); }, []);
    return new URLSearchParams(window.location.search);
  },
}));
beforeEach(() => {
  for (const method of ["pushState", "replaceState"] as const) {
    const original = window.history[method].bind(window.history);
    vi.spyOn(window.history, method).mockImplementation((...args) => { original(...args); window.dispatchEvent(new Event("test:url")); });
  }
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); Object.values(mutations).forEach((fn) => fn.mockClear()); queries["techSupport:mine"] = mine; asked.length = 0; });

describe("Tech Support request form", () => {
  it("opens ready to fill when onboarding sends the member here (?ajukan=1), and only then", () => {
    Element.prototype.scrollIntoView = vi.fn();
    window.history.replaceState(null, "", "/dashboard/tech-support?ajukan=1");
    const { unmount } = render(<TechSupportPage />);
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: /Nama kompetisi/ }));
    unmount();
    window.history.replaceState(null, "", "/dashboard/tech-support");
    render(<TechSupportPage />);
    expect(document.activeElement).toBe(document.body);
  });

  it("lists the member's requests with status and the matched mentor", async () => {
    const { container } = render(<TechSupportPage />);
    const list = screen.getByRole("region", { name: "Permintaanmu" });
    const [matched, waiting] = within(list).getAllByRole("listitem");
    expect(matched.textContent).toContain("Mentor ditemukan");
    expect(matched.textContent).toContain("Mentor: Dika Aprilio Wibowo");
    expect(matched.textContent).toContain("Tim: Tim Dino");
    expect(waiting.textContent).toContain("Mentor sedang dicarikan.");
    await accessible(container);
  });

  it("marks every required field and sends nothing until they are filled", async () => {
    render(<TechSupportPage />);
    await userEvent.click(screen.getByRole("button", { name: "Kirim permintaan" }));
    expect(mutations["techSupport:submit"]).not.toHaveBeenCalled();
    for (const name of ["Nama kompetisi", "Tautan kompetisi", "Tenggat", "Progres saat ini", "Nomor WhatsApp"]) {
      expect(screen.getByLabelText(new RegExp(name)).getAttribute("aria-invalid"), name).toBe("true");
    }
    expect(screen.getByText("Pilih ikut sebagai tim atau sendiri.")).toBeTruthy();
    expect(screen.getByText("Pilih minimal satu bentuk bantuan.")).toBeTruthy();
    // A team needs its name.
    await userEvent.click(screen.getByRole("radio", { name: "Tim" }));
    await userEvent.click(screen.getByRole("button", { name: "Kirim permintaan" }));
    expect(screen.getByText("Tulis nama timnya.")).toBeTruthy();
  });

  it("prefills the contact from the newest request that has one, and keeps it editable", async () => {
    // The newest request is from before #251; the one under it has a number and a username.
    queries["techSupport:mine"] = [mine[0], { ...mine[1], whatsapp: "+6281234567890", discord: "rania.dev" }];
    render(<TechSupportPage />);
    const whatsapp = screen.getByLabelText(/Nomor WhatsApp/) as HTMLInputElement;
    expect(whatsapp.value).toBe("+62 812-3456-7890");
    expect((screen.getByLabelText(/Username Discord/) as HTMLInputElement).value).toBe("rania.dev");
    expect(screen.getByText(/Dari permintaanmu sebelumnya/)).toBeTruthy();
    await userEvent.clear(whatsapp);
    await userEvent.type(whatsapp, "0857 1234 5678");
    expect(whatsapp.value).toBe("0857 1234 5678");
  });

  it("starts with an empty contact when no request has one", () => {
    render(<TechSupportPage />);
    expect((screen.getByLabelText(/Nomor WhatsApp/) as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText(/Username Discord/) as HTMLInputElement).value).toBe("");
  });

  it("sends a complete request and clears the form", async () => {
    render(<TechSupportPage />);
    await userEvent.type(screen.getByLabelText(/Nama kompetisi/), "Gemastik 2026");
    await userEvent.type(screen.getByLabelText(/Tautan kompetisi/), "https://gemastik.kemdikbud.go.id");
    await userEvent.type(screen.getByLabelText(/Tenggat/), "2099-11-20");
    await userEvent.click(screen.getByRole("radio", { name: "Tim" }));
    await userEvent.type(screen.getByLabelText(/Nama tim/), "Tim Dino");
    await userEvent.click(screen.getByRole("checkbox", { name: "Review pitch deck" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Ideasi" }));
    await userEvent.type(screen.getByLabelText(/Progres saat ini/), "Sudah ada prototipe.{Enter}Butuh review pitch deck.");
    // A landline is refused before anything is sent.
    await userEvent.type(screen.getByLabelText(/Nomor WhatsApp/), "0251 862 1234");
    await userEvent.type(screen.getByLabelText(/Username Discord/), "@Rania.Dev");
    await userEvent.click(screen.getByRole("button", { name: "Kirim permintaan" }));
    expect(screen.getByText("Tulis nomor HP Indonesia, misalnya 0812 3456 7890.")).toBeTruthy();
    expect(mutations["techSupport:submit"]).not.toHaveBeenCalled();
    await userEvent.clear(screen.getByLabelText(/Nomor WhatsApp/));
    await userEvent.type(screen.getByLabelText(/Nomor WhatsApp/), "0812-3456-7890");
    await userEvent.click(screen.getByRole("button", { name: "Kirim permintaan" }));
    const sent = (mutations["techSupport:submit"].mock.calls[0] as unknown as [{ values: { progressDoc: string } }])[0].values;
    expect(sent).toEqual({
      competition: "Gemastik 2026", competitionUrl: "https://gemastik.kemdikbud.go.id", deadline: "2099-11-20", participation: "team",
      teamName: "Tim Dino", helpKinds: ["Ideasi", "Review pitch deck"], progress: "Sudah ada prototipe.\nButuh review pitch deck.", progressDoc: sent.progressDoc, whatsapp: "+6281234567890", discord: "rania.dev",
    });
    // The progress goes as the editor's document too (#288).
    expect(parseRichDoc(sent.progressDoc)?.content).toHaveLength(2);
    // The notice is announced; the pager's range under the list is a status of its own.
    expect((await screen.findByText(/Permintaanmu terkirim/, { selector: "[role=status]" }))).toBeTruthy();
    expect((screen.getByLabelText(/Nama kompetisi/) as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText(/Progres saat ini/) as HTMLTextAreaElement).value).toBe("");
    // The contact stays for the next request.
    expect((screen.getByLabelText(/Nomor WhatsApp/) as HTMLInputElement).value).toBe("+62 812-3456-7890");
  });

  it("holds the form while three requests are open", () => {
    queries["techSupport:mine"] = [...mine, { ...mine[1], _id: "r0" }];
    render(<TechSupportPage />);
    expect(screen.getByText(/sudah punya 3 permintaan yang berjalan/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Kirim permintaan" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("asks for a page of requests, and keeps the open count and the contact from all of them (#787)", async () => {
    // The newest three are still running and the sixth has a contact, all on the first page.
    queries["techSupport:mine"] = Array.from({ length: 30 }, (_, index) => ({
      ...mine[1], _id: `q${index}`, competition: `Lomba ${index + 1}`, status: index < 3 ? "new" : "closed",
      whatsapp: index === 5 ? "+6281234567890" : null, discord: index === 5 ? "rania.dev" : null,
    }));
    window.history.replaceState(null, "", "/dashboard/tech-support?size=10&page=7");
    const { container } = render(<TechSupportPage />);
    expect(asked[0]).toEqual({ page: 7, pageSize: 10 });
    await waitFor(() => expect(window.location.search).toBe("?page=3&size=10"));
    const list = screen.getByRole("heading", { name: "Permintaanmu" }).parentElement!;
    expect(within(list).getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent)).toEqual(Array.from({ length: 10 }, (_, index) => `Lomba ${index + 21}`));
    expect(within(list).getByText(/^Menampilkan/).textContent).toBe("Menampilkan 21–30 dari 30 permintaan");
    expect(screen.getByText(/sudah punya 3 permintaan yang berjalan/)).toBeTruthy();
    expect((screen.getByLabelText(/Nomor WhatsApp/) as HTMLInputElement).value).toBe("+62 812-3456-7890");
    await accessible(container);
    await userEvent.click(within(list).getByRole("button", { name: "Halaman 1" }));
    expect(window.location.search).toBe("?size=10");
    expect(asked.at(-1)).toEqual({ page: 1, pageSize: 10 });
  });
});
