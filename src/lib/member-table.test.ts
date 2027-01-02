import { describe, expect, it } from "vitest";
import { activeFilterCount, compareMembers, defaultListState, listQueryString, matchesFilters, noFilters, pageSlice, pageWindow, readListState, readsEveryMember } from "gdgoc-api/packages/shared/src/lib/member-table";

describe("members table", () => {
  it("cuts pages and pulls an out-of-range page back into the list", () => {
    expect(pageSlice(53, 1, 25)).toEqual({ page: 1, pageSize: 25, pageCount: 3, start: 0, end: 25 });
    expect(pageSlice(53, 3, 25)).toMatchObject({ page: 3, start: 50, end: 53 });
    expect(pageSlice(53, 9, 25)).toMatchObject({ page: 3, start: 50 });
    expect(pageSlice(0, 4, 25)).toMatchObject({ page: 1, pageCount: 1, start: 0, end: 0 });
    expect(pageSlice(10, 1, 5000)).toMatchObject({ pageSize: 100 });
    expect(pageSlice(10, Number.NaN, 0)).toMatchObject({ page: 1, pageSize: 25 });
  });

  it("shows the first, last, and nearby pages, never a gap for one page", () => {
    expect(pageWindow(1, 1)).toEqual([1]);
    expect(pageWindow(4, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(pageWindow(1, 13)).toEqual([1, 2, 3, 4, 5, "gap", 13]);
    expect(pageWindow(4, 13)).toEqual([1, 2, 3, 4, 5, "gap", 13]);
    expect(pageWindow(7, 13)).toEqual([1, "gap", 6, 7, 8, "gap", 13]);
    expect(pageWindow(10, 13)).toEqual([1, "gap", 9, 10, 11, 12, 13]);
    expect(pageWindow(13, 13)).toEqual([1, "gap", 9, 10, 11, 12, 13]);
    for (let count = 1; count <= 30; count++) for (let page = 1; page <= count; page++) {
      const items = pageWindow(page, count);
      expect(items).toContain(page);
      expect(items.length).toBeLessThanOrEqual(7);
    }
  });

  it("sorts by join date or name, case- and accent-insensitively", () => {
    const rows = [{ fullName: "bima", joinedAt: 2 }, { fullName: "Ádi", joinedAt: 1 }, { fullName: "Citra", joinedAt: 3 }];
    expect([...rows].sort(compareMembers("joined-desc")).map((row) => row.fullName)).toEqual(["Citra", "bima", "Ádi"]);
    expect([...rows].sort(compareMembers("joined-asc")).map((row) => row.fullName)).toEqual(["Ádi", "bima", "Citra"]);
    expect([...rows].sort(compareMembers("name-asc")).map((row) => row.fullName)).toEqual(["Ádi", "bima", "Citra"]);
    expect([...rows].sort(compareMembers("name-desc")).map((row) => row.fullName)).toEqual(["Citra", "bima", "Ádi"]);
  });

  it("round-trips the list state through the URL and drops unknown values", () => {
    const state = {
      search: "budi", sort: "name-asc" as const, page: 3, pageSize: 50,
      filters: { roles: ["owner", "k57a2bq8xh0v1c9n3m4d5e6f7g8h9j0k"], community: ["core" as const, "bod" as const], divisions: ["Media & Creative"], status: "active" as const, tag: "unconfirmed" as const, league: true },
    };
    expect(listQueryString(state)).toBe("?q=budi&role=owner&role=k57a2bq8xh0v1c9n3m4d5e6f7g8h9j0k&community=core&community=bod&division=Media+%26+Creative&status=active&tag=unconfirmed&league=1&sort=name-asc&page=3&size=50");
    expect(readListState(new URLSearchParams(listQueryString(state)))).toEqual(state);
    expect(listQueryString(defaultListState)).toBe("");
    expect(readListState(new URLSearchParams("role=Admin&role=<x>&division=Sales&status=gone&tag=x&league=true&sort=random&page=-2&size=7"))).toEqual(defaultListState);
    // Links from before #702 drop the Akses and Peninjau apresiasi facets.
    expect(readListState(new URLSearchParams("access=admin&reviewer=1&community=core")).filters).toEqual({ ...noFilters, community: ["core"] });
  });

  it("matches AND across facets and OR within one, and counts active facets", () => {
    const member = { owner: false, roles: [] as string[], memberType: "core", division: "Technical", active: true, tagConfirmed: false, league: false };
    expect(matchesFilters(member, noFilters)).toBe(true);
    expect(matchesFilters(member, { ...noFilters, community: ["core", "bod"], divisions: ["Technical"] })).toBe(true);
    expect(matchesFilters(member, { ...noFilters, community: ["core"], roles: ["admin-role"] })).toBe(false);
    // Roles given by hand (#702): any of the chosen; none for a member without one; an owner only as an owner.
    expect(matchesFilters(member, { ...noFilters, roles: ["none"] })).toBe(true);
    expect(matchesFilters({ ...member, roles: ["r1", "r2"] }, { ...noFilters, roles: ["r2", "owner"] })).toBe(true);
    expect(matchesFilters({ ...member, roles: ["r1"] }, { ...noFilters, roles: ["none"] })).toBe(false);
    expect(matchesFilters({ ...member, owner: true, roles: ["r1"] }, { ...noFilters, roles: ["r1"] })).toBe(false);
    expect(matchesFilters({ ...member, owner: true }, { ...noFilters, roles: ["owner"] })).toBe(true);
    expect(matchesFilters(member, { ...noFilters, tag: "unconfirmed" })).toBe(true);
    expect(matchesFilters({ ...member, memberType: "member" }, { ...noFilters, tag: "unconfirmed" })).toBe(false);
    expect(matchesFilters({ ...member, memberType: null }, { ...noFilters, community: ["member"] })).toBe(true);
    expect(activeFilterCount({ ...noFilters, community: ["core", "bod"], status: "deactivated", roles: ["owner", "none"] })).toBe(3);
    // Members who joined through Tech League's path (#464).
    expect(matchesFilters(member, { ...noFilters, league: true })).toBe(false);
    expect(matchesFilters({ ...member, league: true }, { ...noFilters, league: true, community: ["core"] })).toBe(true);
    expect(activeFilterCount({ ...noFilters, league: true })).toBe(1);
  });
});

describe("which views read every member (#471)", () => {
  it("is a filter or a name sort without a search", () => {
    expect(readsEveryMember({ search: "", filters: noFilters, sort: "joined-desc" })).toBe(false);
    expect(readsEveryMember({ search: "", filters: noFilters, sort: "joined-asc" })).toBe(false);
    expect(readsEveryMember({ search: "", filters: noFilters, sort: "name-asc" })).toBe(true);
    expect(readsEveryMember({ search: "", filters: { ...noFilters, league: true }, sort: "joined-desc" })).toBe(true);
    expect(readsEveryMember({ search: " adi ", filters: { ...noFilters, league: true }, sort: "name-desc" })).toBe(false);
  });
});
