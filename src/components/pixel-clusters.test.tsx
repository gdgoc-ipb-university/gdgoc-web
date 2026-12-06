import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DecodeText } from "./decode-text";
import { PixelClusters, PixelMark } from "./pixel-clusters";

afterEach(cleanup);

describe("pixel parts", () => {
  it("draws the four corner clusters as hidden decoration, each from its own corner", () => {
    const { container } = render(<PixelClusters />);
    expect(container.firstElementChild?.getAttribute("aria-hidden")).toBe("true");
    const clusters = Array.from(container.querySelectorAll("svg.pixel-cluster"));
    // The top-left corner's own cell is drawn at the origin; the bottom-right one at the far end.
    expect(clusters[0].innerHTML).toContain("M0 0h1v1h-1z");
    expect(clusters[3].innerHTML).toContain("M11 8h1v1h-1z");
  });

  it("draws the mark as 54 hidden pixels that know where they sit and where they start", () => {
    const { container } = render(<PixelMark />);
    expect(container.firstElementChild?.getAttribute("aria-hidden")).toBe("true");
    const pixels = Array.from(container.querySelectorAll<HTMLElement>(".pixel-mark i"));
    expect(pixels).toHaveLength(54);
    for (const pixel of pixels)
      for (const name of ["--x", "--y", "--i", "--j", "--d"]) expect(pixel.style.getPropertyValue(name)).not.toBe("");
  });

  it("keeps decoded text as the real text, with an empty hidden layer for the effect", () => {
    const { container } = render(<p><DecodeText>Kenalan dengan</DecodeText></p>);
    expect(container.textContent).toBe("Kenalan dengan");
    expect(container.querySelector(".decode-fx")?.getAttribute("aria-hidden")).toBe("true");
    expect(container.querySelector("[data-decode]")?.getAttribute("data-decode")).toBe("");
  });
});
