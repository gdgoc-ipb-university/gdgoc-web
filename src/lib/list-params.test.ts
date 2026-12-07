import { describe, expect, it } from "vitest";
import { changedFilters, listParamsString, readListParams } from "./list-params";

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
