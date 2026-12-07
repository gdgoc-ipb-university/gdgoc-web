import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import DashboardError from "./error";

afterEach(cleanup);

describe("dashboard error page (#686)", () => {
  it("takes the failed page's place inside the shell's main, and tries again", () => {
    const retry = vi.fn();
    const { container } = render(<DashboardError retry={retry} />);
    expect(container.querySelector("main")).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain("Halaman ini belum bisa dimuat.");
    screen.getByRole("button", { name: "Coba lagi" }).click();
    expect(retry).toHaveBeenCalledOnce();
  });
});
