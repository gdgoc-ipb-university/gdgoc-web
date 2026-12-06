import { describe, expect, it } from "vitest";
import { leagueTracks } from "./league-team";
import {
  acceptOf, declaredType, fileFormats, fileProblem, fileRule, imageProblem, leagueWorks, linkProblem, matchesFormat, megabytes, missingWorks, normalizeLink, storedFileName, submissionClosesAt, submissionOpensAt, submissionWindow, workField, type FileField, type LinkField,
} from "./league-submission";

const fieldOf = <Kind extends "file" | "link">(track: keyof typeof leagueWorks, key: string) => workField(track, key) as Extract<FileField | LinkField, { kind: Kind }>;
const keys = (track: keyof typeof leagueWorks, kind: "file" | "link") => leagueWorks[track].filter((field) => field.kind === kind).map((field) => field.key);

describe("what each Tech League category hands in", () => {
  it("lists Program & Development's items per category, as their guidebooks give them", () => {
    expect([keys("software", "file"), keys("software", "link")]).toEqual([["proposal", "poster", "orisinalitas"], ["repositori", "aplikasi", "video"]]);
    expect([keys("uiux", "file"), keys("uiux", "link")]).toEqual([["proposal", "riwayat", "poster", "orisinalitas"], ["desain", "design-system"]]);
    expect([keys("business", "file"), keys("business", "link")]).toEqual([["proposal", "bmc", "keuangan", "poster", "orisinalitas"], []]);
    // Formats and sizes: a 10 MB proposal, a 5 MB poster and a 2 MB statement everywhere; Business Plan's own two.
    for (const { key } of leagueTracks) {
      expect([fileRule(fieldOf<"file">(key, "proposal")), fileRule(fieldOf<"file">(key, "poster")), fileRule(fieldOf<"file">(key, "orisinalitas"))])
        .toEqual(["PDF, maksimal 10 MB", "JPG atau PNG, maksimal 5 MB", "PDF, maksimal 2 MB"]);
    }
    expect([fileRule(fieldOf<"file">("business", "bmc")), fileRule(fieldOf<"file">("business", "keuangan"))]).toEqual(["PDF, maksimal 5 MB", "Excel (.xlsx), maksimal 5 MB"]);
    // Only UI/UX Design's separate design system link may stay empty.
    expect(leagueTracks.flatMap(({ key }) => leagueWorks[key].filter((field) => !field.required).map((field) => `${key}:${field.key}`))).toEqual(["uiux:design-system"]);
  });

  it("gives every item of a category its own key, so a draft holds one value per item", () => {
    for (const { key } of leagueTracks) expect(new Set(leagueWorks[key].map((field) => field.key)).size).toBe(leagueWorks[key].length);
  });

  it("refuses a file of another type, an empty one, and one over the item's limit", () => {
    const proposal = fieldOf<"file">("software", "proposal");
    expect(fileProblem(proposal, "application/pdf", 10 * 1024 * 1024)).toBeNull();
    expect(fileProblem(proposal, "application/pdf", 10 * 1024 * 1024 + 1)).toBe("Proposal Teknis berukuran 10 MB. Maksimal 10 MB.");
    expect(fileProblem(proposal, "application/pdf", 12.5 * 1024 * 1024)).toBe("Proposal Teknis berukuran 12,5 MB. Maksimal 10 MB.");
    expect(fileProblem(proposal, "image/png", 1000)).toBe("Proposal Teknis harus berupa PDF.");
    expect(fileProblem(proposal, "application/pdf", 0)).toBe("Berkas ini kosong.");
    expect(fileProblem(fieldOf<"file">("uiux", "riwayat"), "application/zip", 10)).toBe("Bukti riwayat pengerjaan terakhir harus berupa JPG atau PNG atau PDF.");
  });

  it("declares a type from the extension when the browser gives none or another", () => {
    const model = fieldOf<"file">("business", "keuangan");
    expect([declaredType(model, "Model.XLSX", ""), declaredType(model, "model.xlsx", "application/octet-stream")]).toEqual([fileFormats.xlsx.type, fileFormats.xlsx.type]);
    expect(declaredType(fieldOf<"file">("business", "poster"), "poster.JPEG", "")).toBe("image/jpeg");
    expect(declaredType(model, "model.pdf", "application/pdf")).toBe("application/pdf");
    expect(acceptOf(fieldOf<"file">("business", "poster"))).toBe(".jpg,image/jpeg,.png,image/png");
  });

  it("tells a real file from a renamed one by its first bytes", () => {
    const bytes = (text: string) => new TextEncoder().encode(text);
    expect(matchesFormat("pdf", bytes("%PDF-1.7\n"))).toBe(true);
    expect(matchesFormat("pdf", bytes("PK\u0003\u0004 not a pdf"))).toBe(false);
    expect(matchesFormat("xlsx", bytes("PK\u0003\u0004"))).toBe(true);
    expect(matchesFormat("png", new Uint8Array(fileFormats.png.magic))).toBe(true);
    expect(matchesFormat("jpg", new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe(true);
    expect(matchesFormat("jpg", new Uint8Array([0xff, 0xd8]))).toBe(false);
  });

  it("checks the poster's pixel size and 4:5 ratio from the picture itself", () => {
    const poster = fieldOf<"file">("business", "poster");
    expect([imageProblem(poster, { width: 1080, height: 1350 }), imageProblem(poster, { width: 2160, height: 2700 }), imageProblem(poster, { width: 1085, height: 1350 })]).toEqual([null, null, null]);
    expect(imageProblem(poster, { width: 800, height: 1000 })).toBe("Poster karya berukuran 800 × 1000 piksel. Minimal 1080 × 1350.");
    expect(imageProblem(poster, { width: 1350, height: 1350 })).toBe("Poster karya berukuran 1350 × 1350 piksel. Rasionya harus 4:5.");
    expect(imageProblem(poster, null)).toBe("Poster karya tidak terbaca sebagai gambar. Simpan ulang sebagai JPG atau PNG.");
    expect(imageProblem(fieldOf<"file">("business", "proposal"), null)).toBeNull();
  });

  it("stores links as https addresses and keeps each to its sites", () => {
    expect(normalizeLink("  github.com/tim/proyek ")).toBe("https://github.com/tim/proyek");
    expect(["http://github.com/a/b", "javascript:alert(1)", "https://user:pw@github.com/a", "tidak ada", "https://localhost/x", ""].map(normalizeLink)).toEqual([null, null, null, null, null, null]);
    const repository = fieldOf<"link">("software", "repositori");
    expect([linkProblem(repository, "https://github.com/tim/proyek"), linkProblem(repository, "gitlab.com/tim/proyek"), linkProblem(repository, "")]).toEqual([null, null, null]);
    expect(linkProblem(repository, "https://github.com.evil.example/tim")).toBe("Tautan repositori kode harus beralamat di github.com, gitlab.com.");
    expect(linkProblem(repository, "http://github.com/tim")).toBe("Tulis alamat lengkap yang diawali https://.");
    expect(linkProblem(fieldOf<"link">("software", "video"), "https://www.youtube.com/watch?v=abc")).toBeNull();
    // UI/UX Design's guidebook prefers Figma and does not require it.
    expect(linkProblem(fieldOf<"link">("uiux", "desain"), "https://www.sketch.com/s/abc")).toBeNull();
  });

  it("names the required items a draft still lacks", () => {
    expect(missingWorks("business", { links: [], files: [{ field: "proposal" }, { field: "poster" }] })).toEqual(["Business Model Canvas", "Model Keuangan", "Surat Pernyataan Orisinalitas"]);
    const files = ["proposal", "riwayat", "poster", "orisinalitas"].map((field) => ({ field }));
    expect(missingWorks("uiux", { links: [{ field: "desain" }], files })).toEqual([]);
  });

  it("opens on 21 December and closes after 23.59 WIB on 6 January; staging's switch only opens it early", () => {
    expect([submissionOpensAt, submissionClosesAt]).toEqual([Date.parse("2026-12-21T00:00:00+07:00"), Date.parse("2027-01-06T23:59:59.999+07:00")]);
    const at = (iso: string, early?: boolean) => submissionWindow(Date.parse(iso), early);
    expect([at("2026-12-20T23:59:59+07:00"), at("2026-12-21T00:00:00+07:00"), at("2027-01-06T23:59:59+07:00"), at("2027-01-07T00:00:00+07:00")]).toEqual(["upcoming", "open", "open", "closed"]);
    expect([at("2026-12-06T10:00:00+07:00", true), at("2027-01-06T23:59:59+07:00", true), at("2027-01-07T00:00:00+07:00", true)]).toEqual(["open", "open", "closed"]);
  });

  it("names a stored file by the team's code, its category and the item", () => {
    expect(storedFileName("K7M2Q9XA", "software", "proposal", "pdf")).toBe("K7M2Q9XA_SOFTWARE_PROPOSAL.pdf");
    expect(storedFileName("K7M2Q9XA", "uiux", "design-system", "png")).toBe("K7M2Q9XA_UIUX_DESIGN-SYSTEM.png");
  });
});

describe("megabytes", () => {
  it("reads a small file in kilobytes, never as 0 MB", () => {
    expect(megabytes(10 * 1024 * 1024)).toBe("10 MB");
    expect(megabytes(420_205)).toBe("0,4 MB");
    expect(megabytes(23_278)).toBe("23 KB");
    expect(megabytes(200)).toBe("1 KB");
  });
});
