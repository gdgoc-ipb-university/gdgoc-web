import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { anyGuidebook, guidebookDownload, guidebookFor, type Guidebooks } from "gdgoc-api/packages/shared/src/lib/league-guidebook";
import { techLeague } from "gdgoc-api/packages/shared/src/lib/tech-league";

const none: Guidebooks = { general: null, software: null, uiux: null, business: null };

describe("the guidebooks (#512)", () => {
  it("links only guidebooks that open: an https link, or a PDF in public/ that exists", () => {
    for (const url of Object.values(techLeague.guidebooks)) {
      if (!url) continue;
      if (url.startsWith("/")) expect(existsSync(join(process.cwd(), "public", url))).toBe(true);
      else expect(new URL(url).protocol).toBe("https:");
    }
  });

  it("gives a team its category's guidebook, else the general one", () => {
    const books = { ...none, uiux: "https://example.com/uiux.pdf", general: "https://example.com/umum.pdf" };
    expect(guidebookFor("uiux", books)).toBe("https://example.com/uiux.pdf");
    expect(guidebookFor("software", books)).toBe("https://example.com/umum.pdf");
    expect(guidebookFor("software", none)).toBeNull();
    expect(anyGuidebook(books)).toBe(true);
  });

  it("downloads a Google Drive file through Drive's direct-download address for its id", () => {
    const direct = "https://drive.google.com/uc?export=download&id=1AbC-d_9xYz";
    expect(guidebookDownload("https://drive.google.com/file/d/1AbC-d_9xYz/view?usp=sharing")).toBe(direct);
    expect(guidebookDownload("https://drive.google.com/file/d/1AbC-d_9xYz/view")).toBe(direct);
    expect(guidebookDownload("https://drive.google.com/open?id=1AbC-d_9xYz")).toBe(direct);
    expect(guidebookDownload("https://drive.google.com/uc?export=view&id=1AbC-d_9xYz")).toBe(direct);
  });

  it("downloads a Google Docs document as its PDF export", () => {
    const pdf = "https://docs.google.com/document/d/1DoC-x_42/export?format=pdf";
    for (const url of [
      "https://docs.google.com/document/d/1DoC-x_42/edit?usp=sharing",
      "https://docs.google.com/document/d/1DoC-x_42/edit#heading=h.abc",
      "https://docs.google.com/document/d/1DoC-x_42/view",
      "https://docs.google.com/document/d/1DoC-x_42/preview",
      "https://docs.google.com/document/d/1DoC-x_42",
      "https://docs.google.com/document/d/1DoC-x_42/",
    ]) expect(guidebookDownload(url)).toBe(pdf);
  });

  it("downloads a link to a PDF as it is, and offers no download where a plain one isn't possible", () => {
    expect(guidebookDownload("https://example.com/guidebook/software.pdf")).toBe("https://example.com/guidebook/software.pdf");
    expect(guidebookDownload("https://example.com/Guidebook.PDF?v=2")).toBe("https://example.com/Guidebook.PDF?v=2");
    expect(guidebookDownload("/league/guidebook/business-plan.pdf")).toBe("/league/guidebook/business-plan.pdf");
    expect(guidebookDownload("//example.com/guidebook.pdf")).toBeNull();
    expect(guidebookDownload("https://drive.google.com/drive/folders/1AbC-d_9xYz")).toBeNull();
    expect(guidebookDownload("https://www.canva.com/design/abc/view")).toBeNull();
    expect(guidebookDownload("http://example.com/guidebook.pdf")).toBeNull();
    expect(guidebookDownload("bukan tautan")).toBeNull();
  });
});
