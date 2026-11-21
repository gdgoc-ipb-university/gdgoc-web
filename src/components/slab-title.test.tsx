import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SlabTitle } from "./slab-title";

afterEach(cleanup);

describe("slab title", () => {
  it("keeps both lines as real text in their written case, under one heading", () => {
    render(<SlabTitle id="t" lead="Kenalan dengan" accent="GDGoC IPB" color="green" />);
    const heading = screen.getByRole("heading", { level: 2, name: "Kenalan dengan GDGoC IPB" });
    expect(heading.id).toBe("t");
    expect(heading.textContent).toBe("Kenalan dengan GDGoC IPB");
  });

  it("puts only the accent line on a slab, in the given colour", () => {
    const { container } = render(<SlabTitle lead="Tiga misi," accent="satu perjalanan" color="red" />);
    const [lead, accent] = Array.from(container.querySelectorAll(".slab-line"));
    expect(lead.classList.contains("slab")).toBe(false);
    expect(lead.hasAttribute("data-color")).toBe(false);
    expect(accent.classList.contains("slab")).toBe(true);
    expect(accent.getAttribute("data-color")).toBe("red");
  });

  it("can decode and enter without changing the heading's text", () => {
    const { container } = render(<SlabTitle lead="Dari IPB" accent="untuk Bogor" color="blue" decode enter />);
    const heading = screen.getByRole("heading", { level: 2, name: "Dari IPB untuk Bogor" });
    expect(heading.textContent).toBe("Dari IPB untuk Bogor");
    expect(heading.getAttribute("data-enter")).toBe("");
    expect(container.querySelectorAll("[data-decode] .decode-fx[aria-hidden='true']")).toHaveLength(2);
  });

  it("gives the first line a slab of its own when it has a colour, as in the hero", () => {
    const { container } = render(<SlabTitle as="h1" lead="Belajar teknologi" leadColor="blue" accent="bareng GDGoC IPB" color="red" className="x" />);
    expect(screen.getByRole("heading", { level: 1, name: "Belajar teknologi bareng GDGoC IPB" }).className).toBe("slab-title x");
    expect(Array.from(container.querySelectorAll(".slab"), (slab) => slab.getAttribute("data-color"))).toEqual(["blue", "red"]);
  });
});
