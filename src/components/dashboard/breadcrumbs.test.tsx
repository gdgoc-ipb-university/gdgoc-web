import { cleanup, render, screen, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, describe, expect, it } from "vitest";
import { Breadcrumbs } from "./breadcrumbs";

afterEach(cleanup);

describe("breadcrumbs (#686)", () => {
  it("links each parent, keeping its list's URL, and marks the page itself", async () => {
    const { container } = render(<Breadcrumbs trail={[{ label: "Kelola tugas", href: "/dashboard/tugas" }, { label: "Desain poster", href: "/dashboard/tugas/desain-poster" }, { label: "Ubah tugas" }]} />);
    const nav = screen.getByRole("navigation", { name: "Lokasi halaman" });
    expect(within(nav).getAllByRole("listitem").map((item) => item.textContent)).toEqual(["Kelola tugas", "Desain poster", "Ubah tugas"]);
    expect(within(nav).getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["/dashboard/tugas", "/dashboard/tugas/desain-poster"]);
    expect(within(nav).getByText("Ubah tugas").getAttribute("aria-current")).toBe("page");
    const audit = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false } } });
    expect(audit.violations.map(({ id }) => id)).toEqual([]);
  });

  it("shows only the parent while the page is loading", () => {
    render(<Breadcrumbs trail={[{ label: "Anggota", href: "/dashboard/anggota?page=2" }]} />);
    expect(screen.getByRole("link", { name: "Anggota" }).getAttribute("href")).toBe("/dashboard/anggota?page=2");
    expect(document.querySelector("[aria-current]")).toBeNull();
  });
});
