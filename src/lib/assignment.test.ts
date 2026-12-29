import { describe, expect, it } from "vitest";
import { assignmentAudience, audienceLabel, byDeadline, cleanFileName, fileProblem, inAudience, isLate, fromJakartaInput, matchesAssignment, matchesRubric, maxFileBytes, normalizeAssignment, slugify, submissionState, toJakartaInput, validateAssignment } from "gdgoc-api/packages/shared/src/lib/assignment";

describe("assignment rules", () => {
  it("reads and writes deadlines in WIB regardless of the runtime time zone", () => {
    const timestamp = Date.UTC(2026, 9, 1, 16, 59);
    expect(toJakartaInput(timestamp)).toBe("2026-10-01T23:59");
    expect(fromJakartaInput("2026-10-01T23:59")).toBe(timestamp);
    expect(fromJakartaInput("2026-02-30T10:00")).toBeNaN();
    expect(fromJakartaInput("besok")).toBeNaN();
  });

  it("needs no date when the deadline is turned off, and keeps the typed one", () => {
    const base = { title: "Tugas", slug: "", description: "Kerjakan.", dueAt: "", maxScore: "100" };
    expect(validateAssignment(base)).toEqual({ dueAt: "Pilih tanggal dan jam tenggat." });
    expect(validateAssignment({ ...base, noDue: false })).toEqual({ dueAt: "Pilih tanggal dan jam tenggat." });
    expect(validateAssignment({ ...base, noDue: true })).toEqual({});
    expect(validateAssignment({ ...base, dueAt: "besok", noDue: true })).toEqual({});
    expect(normalizeAssignment({ ...base, dueAt: " 2026-10-01T23:59 ", noDue: true })).toMatchObject({ dueAt: "2026-10-01T23:59", noDue: true });
    expect(normalizeAssignment({ ...base, noDue: false })).not.toHaveProperty("noDue");
  });

  it("marks work late only after a deadline, never without one", () => {
    expect(isLate(2, 1)).toBe(true);
    expect(isLate(1, 1)).toBe(false);
    expect(isLate(Date.now(), undefined)).toBe(false);
    expect(isLate(Date.now(), null)).toBe(false);
  });

  it("orders tasks by deadline, those without one last in the order they came", () => {
    const tasks = [{ id: "a" }, { id: "b", dueAt: 30 }, { id: "c", dueAt: null }, { id: "d", dueAt: 10 }];
    expect(tasks.sort(byDeadline).map((task) => task.id)).toEqual(["d", "b", "a", "c"]);
  });

  it.each([
    ["laporan.pdf", "application/pdf"],
    ["Tugas.DOCX", "application/octet-stream"],
    ["kode.zip", "application/x-zip-compressed"],
  ])("accepts %s reported as %s", (name, type) => {
    expect(fileProblem(name, type, 1000)).toBeNull();
  });

  it.each([
    ["foto.png", "application/pdf", 1000, "tidak sesuai"],
    ["foto.png", "application/octet-stream", 1000, "tidak sesuai"],
    ["skrip.html", "text/html", 1000, "Gunakan PDF"],
    ["tanpa-ekstensi", undefined, 1000, "Gunakan PDF"],
    ["kosong.txt", "text/plain", 0, "kosong"],
    ["besar.pdf", "application/pdf", maxFileBytes + 1, "10 MB"],
  ])("refuses %s reported as %s at %i bytes", (name, type, size, problem) => {
    expect(fileProblem(name, type, size)).toContain(problem);
  });

  it("strips path characters and keeps the extension when shortening names", () => {
    expect(cleanFileName("  ../rahasia\\laporan  akhir.pdf ")).toBe("..rahasialaporan akhir.pdf");
    const long = cleanFileName(`${"a".repeat(200)}.pptx`);
    expect(long).toHaveLength(120);
    expect(long.endsWith(".pptx")).toBe(true);
  });

  it("requires a title, description, and valid deadline", () => {
    expect(validateAssignment({ title: " ", slug: "", description: "", dueAt: "", maxScore: "100" })).toEqual({
      title: "Isi judul tugas.", description: "Jelaskan apa yang perlu dikerjakan.", dueAt: "Pilih tanggal dan jam tenggat.",
    });
    expect(validateAssignment({ title: "Tugas", slug: "", description: "Kerjakan.", dueAt: "2026-10-01T23:59", maxScore: "100" })).toEqual({});
    // A cohort task needs a role instead of a community tag.
    const cohortTask = { title: "Tugas", slug: "", description: "Kerjakan.", dueAt: "2026-10-01T23:59", maxScore: "100", audience: [], cohortId: "c1" };
    expect(validateAssignment({ ...cohortTask, cohortRoles: [] })).toEqual({ cohortRoles: "Pilih setidaknya satu peran." });
    expect(validateAssignment({ ...cohortTask, cohortRoles: ["hacker"] })).toEqual({});
    expect(normalizeAssignment({ ...cohortTask, cohortRoles: ["hacker", "hacker"] })).toMatchObject({ cohortId: "c1", cohortRoles: ["hacker"] });
    expect(validateAssignment({ ...cohortTask, cohortId: null, cohortRoles: ["hacker"] })).toEqual({ audience: "Pilih setidaknya satu kelompok." });
  });

  it("reads rich instructions from their document (#288)", () => {
    const base = { title: "Tugas", slug: "", description: "teks lama", dueAt: "2026-10-01T23:59", maxScore: "100" };
    const doc = (...lines: string[]) => JSON.stringify({ type: "doc", content: lines.map((line) => ({ type: "paragraph", ...(line ? { content: [{ type: "text", text: line }] } : {}) })) });
    expect(normalizeAssignment({ ...base, descriptionDoc: doc("Satu", "Dua") })).toMatchObject({ description: "Satu\nDua", descriptionDoc: doc("Satu", "Dua") });
    expect(normalizeAssignment(base)).not.toHaveProperty("descriptionDoc");
    // The limit counts what the editor counts: 6,000 characters in 1,500 lines is within it.
    expect(validateAssignment({ ...base, descriptionDoc: doc(...Array.from({ length: 1500 }, () => "abcd")) })).toEqual({});
    expect(validateAssignment({ ...base, descriptionDoc: doc("x".repeat(6001)) })).toEqual({ description: "Maksimal 6000 karakter." });
    expect(validateAssignment({ ...base, descriptionDoc: doc("") })).toEqual({ description: "Jelaskan apa yang perlu dikerjakan." });
    expect(normalizeAssignment({ ...base, descriptionDoc: doc("") }).descriptionDoc).toBeUndefined();
    expect(validateAssignment({ ...base, descriptionDoc: "{bukan json" })).toEqual({ description: "Format instruksi tidak dikenali. Muat ulang halaman, lalu coba lagi." });
  });

  it("derives the maximum from a rubric and rejects incomplete criteria", () => {
    const base = { title: "Tugas", slug: "", description: "Kerjakan.", dueAt: "2026-10-01T23:59", maxScore: "7" };
    const rubric = [{ name: " Ide ", max: "40" }, { name: "Eksekusi", max: "60" }, { name: "", max: "" }];
    expect(normalizeAssignment({ ...base, rubric })).toMatchObject({ maxScore: "100", rubric: [{ name: "Ide", max: "40" }, { name: "Eksekusi", max: "60" }] });
    expect(validateAssignment({ ...base, rubric })).toEqual({});
    expect(validateAssignment({ ...base, rubric: [{ name: "", max: "10" }] }).rubric).toContain("nama");
    expect(validateAssignment({ ...base, rubric: [{ name: "Ide", max: "0" }] }).rubric).toContain("minimal 1");
    expect(validateAssignment({ ...base, rubric: [{ name: "Ide", max: "2.5" }] }).rubric).toContain("bilangan bulat");
    expect(validateAssignment({ ...base, rubric: [{ name: "Ide", max: "600" }, { name: "Eksekusi", max: "500" }] }).rubric).toContain("maksimal 1000");
    expect(validateAssignment({ ...base, rubric: Array.from({ length: 9 }, (_, i) => ({ name: `K${i}`, max: "1" })) }).rubric).toContain("Maksimal 8");
    expect(validateAssignment({ ...base, rubric: [{ name: "Ide", max: "abc" }] })).not.toHaveProperty("maxScore"); // the derived total is not blamed separately
  });

  it("matches a stored breakdown only against the same criteria in the same order", () => {
    const breakdown = [{ name: "Ide", max: 40, points: 30 }, { name: "Eksekusi", max: 60, points: 50 }];
    expect(matchesRubric(breakdown, [{ name: "Ide", max: 40 }, { name: "Eksekusi", max: 60 }])).toBe(true);
    expect(matchesRubric(breakdown, [{ name: "Ide", max: 50 }, { name: "Eksekusi", max: 50 }])).toBe(false);
    expect(matchesRubric(breakdown, [{ name: "Eksekusi", max: 60 }, { name: "Ide", max: 40 }])).toBe(false);
    expect(matchesRubric(breakdown, [{ name: "Ide", max: 40 }])).toBe(false);
  });

  it("orders and labels audiences, reads old assignments as Core Team, and refuses an empty one", () => {
    const base = { title: "Tugas", slug: "", description: "Isi.", dueAt: "2026-10-01T23:59", maxScore: "100" };
    expect(normalizeAssignment(base).audience).toEqual(["member"]);
    expect(normalizeAssignment({ ...base, audience: ["bod", "member", "bod"] }).audience).toEqual(["member", "bod"]);
    expect(validateAssignment({ ...base, audience: [] }).audience).toBe("Pilih setidaknya satu kelompok.");
    expect(assignmentAudience({})).toEqual(["core"]);
    expect([inAudience({}, "core"), inAudience({}, "member"), inAudience({}, "bod"), inAudience({ audience: ["member"] }, undefined)]).toEqual([true, false, false, false]);
    expect([audienceLabel(["core"]), audienceLabel(["member", "bod"]), audienceLabel(["bod", "core", "member"])]).toEqual(["Core Team", "Member · BoD", "Semua member"]);
  });

  it("derives readable slugs from titles and cleans custom ones", () => {
    expect(slugify("Proyek Akhir: Web & AI")).toBe("proyek-akhir-web-dan-ai");
    expect(slugify("  Café — Désain UI/UX 2026!  ")).toBe("cafe-desain-ui-ux-2026");
    expect(slugify("---")).toBe("");
    expect(slugify("a".repeat(59) + " bb")).toBe("a".repeat(59));
    expect(normalizeAssignment({ title: "Landing Page", slug: "", description: "x", dueAt: "", maxScore: "100" }).slug).toBe("landing-page");
    expect(normalizeAssignment({ title: "Landing Page", slug: "Tugas Pertama!", description: "x", dueAt: "", maxScore: "100" }).slug).toBe("tugas-pertama");
    expect(normalizeAssignment({ title: "ラベル", slug: "", description: "x", dueAt: "", maxScore: "100" }).slug).toBe("tugas");
  });
});

describe("the Kelola tugas search (#685)", () => {
  it("matches the title or slug, ignoring case and spaces around", () => {
    const task = { title: "Desain Poster Acara", slug: "poster-devfest" };
    expect(matchesAssignment(task, " poster ")).toBe(true);
    expect(matchesAssignment(task, "DEVFEST")).toBe(true);
    expect(matchesAssignment(task, "landing")).toBe(false);
    expect(matchesAssignment({ title: "Tanpa slug" }, "")).toBe(true);
  });

  it("places a submission by its review: waiting, reviewed, or sent back for a revision", () => {
    expect(submissionState({ submittedAt: 10 })).toBe("waiting");
    expect(submissionState({ submittedAt: 10, reviewedAt: null, revisionRequestedAt: null })).toBe("waiting");
    expect(submissionState({ submittedAt: 10, reviewedAt: 20 })).toBe("reviewed");
    // Changed after its review, it waits for a new one.
    expect(submissionState({ submittedAt: 30, reviewedAt: 20 })).toBe("waiting");
    expect(submissionState({ submittedAt: 10, reviewedAt: 20, revisionRequestedAt: 20 })).toBe("revision");
  });
});
