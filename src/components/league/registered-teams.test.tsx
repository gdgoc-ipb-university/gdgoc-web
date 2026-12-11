import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";

const convex = vi.hoisted(() => ({ query: vi.fn(), made: vi.fn() }));
vi.mock("convex/browser", () => ({
  ConvexHttpClient: class {
    constructor(...args: unknown[]) { convex.made(...args); }
    query = convex.query;
  },
}));

import { forgetCount, RegisteredTeams } from "./registered-teams";

// The count is remembered for a few minutes at module level, so each test starts without it.
beforeEach(() => { forgetCount(); convex.query.mockReset(); convex.made.mockReset(); });
afterEach(cleanup);

describe("the count of registered teams on the league home (#854)", () => {
  it("says how many teams have registered, in total, once the number is read", async () => {
    convex.query.mockResolvedValue(128);
    const { container } = render(<RegisteredTeams />);
    expect(container.textContent).toBe("");
    expect(await screen.findByText("tim sudah terdaftar", { exact: false })).toBeTruthy();
    expect(container.textContent).toBe("128 tim sudah terdaftar");
    // One number for every category together: the line names no category.
    expect(container.textContent).not.toMatch(/software|ui\/ux|business|kategori/i);
    expect(convex.query).toHaveBeenCalledTimes(1);
    expect((await axe.run(container)).violations).toEqual([]);
  });

  it("groups thousands the Indonesian way", async () => {
    convex.query.mockResolvedValue(1204);
    const { container } = render(<RegisteredTeams />);
    await waitFor(() => expect(container.textContent).toBe("1.204 tim sudah terdaftar"));
  });

  it.each([
    ["no team has registered yet", () => convex.query.mockResolvedValue(0)],
    ["the read fails", () => convex.query.mockRejectedValue(new Error("offline"))],
    ["the number is still loading", () => convex.query.mockReturnValue(new Promise(() => {}))],
  ])("says nothing while or when %s, and keeps the line's height", async (_case, answer) => {
    answer();
    const { container } = render(<RegisteredTeams />);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(container.querySelector("p")).toBeNull();
    expect(container.querySelector(".league-hero-registered")).not.toBeNull();
  });

  it("reads the number once for the pages that follow, and again after a failed read", async () => {
    convex.query.mockRejectedValueOnce(new Error("offline")).mockResolvedValue(7);
    render(<RegisteredTeams />);
    await waitFor(() => expect(convex.query).toHaveBeenCalledTimes(1));
    cleanup();
    const second = render(<RegisteredTeams />);
    await waitFor(() => expect(second.container.textContent).toBe("7 tim sudah terdaftar"));
    cleanup();
    render(<RegisteredTeams />);
    await waitFor(() => expect(screen.getByText("tim sudah terdaftar", { exact: false })).toBeTruthy());
    expect(convex.query).toHaveBeenCalledTimes(2);
  });
});
