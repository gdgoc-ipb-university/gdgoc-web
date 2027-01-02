import { describe, expect, it } from "vitest";
import { discordRoleMap, discordRolesLabel, managedRoleKeys, roleChanges, wantedRoleKeys } from "gdgoc-api/packages/shared/src/lib/discord-roles";

const memberRole = "1570125291073048617", coreRole = "1570054875054870619", technicalRole = "1570000000000000003";
const read = (value: string | undefined) => discordRoleMap({ DISCORD_ROLE_IDS: value });

describe("DISCORD_ROLE_IDS", () => {
  it("reads key=id pairs separated by commas, spaces or lines, and manages only the keys given", () => {
    expect(read(`member=${memberRole}, core=${coreRole}\ntechnical=${technicalRole}`)).toEqual({ map: { member: memberRole, core: coreRole, technical: technicalRole }, problem: null });
  });

  it("means no role sync when unset or blank", () => {
    expect(read(undefined)).toEqual({ map: null, problem: null });
    expect(read("  ")).toEqual({ map: null, problem: null });
  });

  it("turns the whole map off with a reason when anything is malformed", () => {
    const problem = (value: string) => read(value).problem;
    expect(read(`member=${memberRole},core`).map).toBeNull();
    expect(problem(`member=${memberRole},core`)).toBe("DISCORD_ROLE_IDS tidak valid: isian ke-2 bukan pasangan peran=ID.");
    expect(problem(`admin=${coreRole}`)).toMatch(/^DISCORD_ROLE_IDS tidak valid: peran "admin" tidak dikenal\. Pilihannya: member, core, bod, /);
    expect(problem("member=123")).toBe("DISCORD_ROLE_IDS tidak valid: ID peran member bukan ID Discord.");
    expect(problem(`member=${memberRole}=x`)).toContain("bukan pasangan peran=ID");
    expect(problem(`member=${memberRole},member=${coreRole}`)).toBe("DISCORD_ROLE_IDS tidak valid: peran member disebut dua kali.");
    expect(problem(`member=${memberRole},core=${memberRole}`)).toBe("DISCORD_ROLE_IDS tidak valid: ID peran core sudah dipakai peran lain.");
  });
});

describe("the roles a member should hold", () => {
  const member = { onboarded: true, active: true, memberType: "member" as const, division: null, tagConfirmed: false };

  it("gives every active, onboarded member Member and Verified, and none before onboarding or while deactivated", () => {
    expect(wantedRoleKeys(member)).toEqual(["member", "verified"]);
    expect(wantedRoleKeys({ ...member, onboarded: false })).toEqual([]);
    expect(wantedRoleKeys({ ...member, memberType: "core", division: "Technical", tagConfirmed: true, active: false })).toEqual([]);
  });

  it("adds Core Team or BoD and the division only for a tag staff confirmed", () => {
    expect(wantedRoleKeys({ ...member, memberType: "core", division: "Technical", tagConfirmed: true })).toEqual(["member", "core", "technical", "verified"]);
    expect(wantedRoleKeys({ ...member, memberType: "bod", division: "Media & Creative", tagConfirmed: true })).toEqual(["member", "bod", "media-creative", "verified"]);
    expect(wantedRoleKeys({ ...member, memberType: "bod", division: null, tagConfirmed: true })).toEqual(["member", "bod", "verified"]);
    // A tag chosen before #156 and never confirmed counts for nothing.
    expect(wantedRoleKeys({ ...member, memberType: "core", division: "Technical", tagConfirmed: false })).toEqual(["member", "verified"]);
    expect(wantedRoleKeys({ ...member, memberType: "core", division: "Nonexistent", tagConfirmed: true })).toEqual(["member", "core", "verified"]);
  });

  it("gives anyone in a team this season Tech League and the category's role, member or not (#630)", () => {
    const participant = { onboarded: false, active: true, tagConfirmed: false };
    expect(wantedRoleKeys({ ...participant, leagueTrack: "software" })).toEqual(["league", "league-software"]);
    expect(wantedRoleKeys({ ...participant, leagueTrack: "uiux" })).toEqual(["league", "league-uiux"]);
    expect(wantedRoleKeys({ ...member, leagueTrack: "business" })).toEqual(["member", "verified", "league", "league-business"]);
    expect(wantedRoleKeys({ ...participant, leagueTrack: null })).toEqual([]);
    // A deactivated member account in a team holds nothing.
    expect(wantedRoleKeys({ ...member, active: false, leagueTrack: "software" })).toEqual([]);
  });
});

describe("Flag Hunter (#967)", () => {
  const solver = { onboarded: true, active: true, tagConfirmed: false, flagHunter: true };

  it("goes to active accounts that solved the Discord flag task, beside their other roles", () => {
    expect(wantedRoleKeys(solver)).toEqual(["member", "verified", "flag-hunter"]);
    expect(wantedRoleKeys({ ...solver, flagHunter: false })).toEqual(["member", "verified"]);
    expect(wantedRoleKeys({ ...solver, active: false })).toEqual([]);
  });

  it("is a key DISCORD_ROLE_IDS takes, with a label for staff", () => {
    expect(read(`flag-hunter=${memberRole}`)).toEqual({ map: { "flag-hunter": memberRole }, problem: null });
    expect(discordRolesLabel(["flag-hunter", "member"])).toBe("Member · Flag Hunter");
  });
});

describe("role changes", () => {
  const map = { member: memberRole, core: coreRole, technical: technicalRole };
  const handGiven = "1570999999999999999";

  it("adds managed roles a member lacks and removes managed roles they shouldn't hold, never touching others", () => {
    expect(roleChanges(map, ["member", "core", "technical"], [handGiven])).toEqual({ add: ["member", "core", "technical"], remove: [] });
    expect(roleChanges(map, ["member"], [memberRole, coreRole, technicalRole, handGiven])).toEqual({ add: [], remove: ["core", "technical"] });
    expect(roleChanges(map, [], [memberRole, handGiven])).toEqual({ add: [], remove: ["member"] });
    expect(roleChanges(map, ["member"], [memberRole])).toEqual({ add: [], remove: [] });
  });

  it("leaves a role out of the map unmanaged, even when the member should hold it", () => {
    expect(roleChanges(map, ["member", "bod", "media-creative"], [])).toEqual({ add: ["member"], remove: [] });
    expect(managedRoleKeys(map, [handGiven, technicalRole, memberRole])).toEqual(["member", "technical"]);
  });

  it("labels roles for staff in display order", () => {
    expect(discordRolesLabel(["technical", "member", "core"])).toBe("Member · Core Team · Technical");
    expect(discordRolesLabel([])).toBe("");
  });
});
