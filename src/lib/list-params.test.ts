import { describe, expect, it } from "vitest";
import { changedFilters, listParamKeys, listParamsString, matchesSearch, pageOf, readListParams } from "gdgoc-api/packages/shared/src/lib/list-params";

const spec = { state: ["waiting", "again", "all"], track: ["all", "software", "uiux"] } as const;

describe("list state in the URL", () => {
  it("reads the search, known filter values, the page and the page size, ignoring anything else", () => {
    expect(readListParams(new URLSearchParams("q=kopi&state=again&track=nope&page=3&size=50&other=1"), spec)).toEqual({ search: "kopi", filters: { state: "again", track: "all" }, page: 3, pageSize: 50 });
    expect(readListParams(new URLSearchParams("page=-2&size=7"), spec)).toEqual({ search: "", filters: { state: "waiting", track: "all" }, page: 1, pageSize: 25 });
  });

  it("writes only what differs from the defaults", () => {
    expect(listParamsString({ search: "", filters: { state: "waiting", track: "all" }, page: 1, pageSize: 25 }, spec)).toBe("");
    expect(listParamsString({ search: " kopi ", filters: { state: "all", track: "uiux" }, page: 2, pageSize: 50 }, spec)).toBe("?q=kopi&state=all&track=uiux&page=2&size=50");
    expect(changedFilters({ state: "all", track: "uiux" }, spec)).toBe(2);
  });
});

describe("two lists on one page (#787)", () => {
  it("reads and writes a list's keys behind its prefix, keeping the other list's params", () => {
    const spec = { status: ["all", "open"] } as const;
    const params = new URLSearchParams("q=budi&page=3&tim-page=2&tim-size=50&tim-status=open");
    expect(readListParams(params, spec, "tim-")).toEqual({ search: "", filters: { status: "open" }, page: 2, pageSize: 50 });
    expect(readListParams(params, spec)).toEqual({ search: "budi", filters: { status: "all" }, page: 3, pageSize: 25 });
    const others = [...params.entries()].filter(([key]) => !listParamKeys(spec, "tim-").includes(key));
    expect(listParamsString({ search: "", filters: { status: "all" }, page: 4, pageSize: 50 }, spec, "tim-", others)).toBe("?q=budi&page=3&tim-page=4&tim-size=50");
    expect(listParamKeys(spec, "tim-")).toEqual(["tim-q", "tim-status", "tim-page", "tim-size"]);
  });
});

describe("lists that load at once (#685)", () => {
  it("matches a search in any value, ignoring case and empty values", () => {
    expect(matchesSearch("", "Tim Hujan")).toBe(true);
    expect(matchesSearch("  hujan ", "Tim Hujan", "ABC234")).toBe(true);
    expect(matchesSearch("abc2", null, "ABC234")).toBe(true);
    expect(matchesSearch("pelangi", "Tim Hujan", undefined, null)).toBe(false);
  });

  it("cuts a page, pulling a page past the end back to the last", () => {
    const rows = Array.from({ length: 30 }, (_, index) => index);
    expect(pageOf(rows, 2, 25)).toEqual({ rows: [25, 26, 27, 28, 29], page: 2, pageCount: 2, pageSize: 25, total: 30 });
    expect(pageOf(rows, 9, 25).page).toBe(2);
    expect(pageOf([], 3, 25)).toEqual({ rows: [], page: 1, pageCount: 1, pageSize: 25, total: 0 });
  });
});
