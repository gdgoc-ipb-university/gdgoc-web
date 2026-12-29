import { describe, expect, it } from "vitest";
import { normalizeParticipant, participantPrefill, validateParticipant } from "gdgoc-api/packages/shared/src/lib/league-participant";

describe("league participant profile", () => {
  it("checks the name, the level and the campus or school with onboarding's rules, and never asks for Instagram", () => {
    expect(validateParticipant({ fullName: "", campus: "", studyProgram: "" })).toEqual({
      fullName: "Isi nama yang ingin kamu pakai.", institutionKind: "Pilih kamu mahasiswa atau siswa SMA/SMK.",
      campus: "Isi atau pilih nama kampusmu.", studyProgram: "Isi atau pilih program studimu.",
    });
    expect(validateParticipant({ fullName: "Rania", institutionKind: "school", campus: "", studyProgram: "IPA" })).toEqual({ campus: "Isi atau pilih nama sekolahmu." });
    expect(validateParticipant({ fullName: "Rania", institutionKind: "campus", campus: "x".repeat(151), studyProgram: "Ilmu Komputer" })).toEqual({ campus: "Maksimal 150 karakter." });
    expect(validateParticipant({ fullName: " Rania ", institutionKind: "campus", campus: "IPB University", studyProgram: "Ilmu Komputer" })).toEqual({});
    expect(normalizeParticipant({ fullName: "  Rania   Putri ", institutionKind: "campus", campus: " IPB  University", studyProgram: "Ilmu Komputer " }))
      .toEqual({ fullName: "Rania Putri", institutionKind: "campus", campus: "IPB University", studyProgram: "Ilmu Komputer" });
  });

  it("prefills from a finished member profile, reading an old one without a level as a campus, else from the Google name", () => {
    const member = { fullName: "Rania Putri", campus: "IPB University", studyProgram: "Ilmu Komputer", completedAt: 1 };
    expect(participantPrefill(member, "Rania")).toEqual({ fromMember: true, values: { fullName: "Rania Putri", institutionKind: "campus", campus: "IPB University", studyProgram: "Ilmu Komputer" } });
    expect(participantPrefill({ ...member, institutionKind: "school", campus: "SMAN 1 Bogor", studyProgram: "IPA" }, "Rania").values).toMatchObject({ institutionKind: "school" });
    // Onboarding not finished: not a member yet, so only the Google name.
    expect(participantPrefill({ ...member, completedAt: undefined }, " Rania P ")).toEqual({ fromMember: false, values: { fullName: "Rania P", campus: "", studyProgram: "" } });
    expect(participantPrefill(null, "Rania")).toEqual({ fromMember: false, values: { fullName: "Rania", campus: "", studyProgram: "" } });
  });
});
