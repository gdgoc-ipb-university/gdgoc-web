import { describe, expect, it, vi } from "vitest";
import { fitImage, type Encode } from "./league-image";

const MB = 1024 * 1024;
const file = (size: number, type: string, name: string) => new File([new Uint8Array(size)], name, { type, lastModified: 1_700_000_000_000 });
const jpeg = (size: number) => new Blob([new Uint8Array(size)], { type: "image/jpeg" });

describe("fitImage", () => {
  it("leaves a file that already fits, a PDF and anything that is not a picture exactly as it is", async () => {
    const encode = vi.fn<Encode>();
    const small = file(MB, "image/png", "twibbon.png");
    expect(await fitImage(small, 2 * MB, encode)).toBe(small);
    const pdf = file(5 * MB, "application/pdf", "kartu.pdf");
    expect(await fitImage(pdf, 2 * MB, encode)).toBe(pdf);
    const heic = file(5 * MB, "image/heic", "foto.heic");
    expect(await fitImage(heic, 2 * MB, encode)).toBe(heic);
    expect(encode).not.toHaveBeenCalled();
  });

  it("turns a screenshot over the limit into a JPG that fits, from the gentlest step that does", async () => {
    const sizes = [3 * MB, 2.5 * MB, 1.5 * MB];
    const encode = vi.fn<Encode>(async () => jpeg(sizes.shift()!));
    const big = file(4 * MB, "image/png", "Screenshot 2026-12-24.png");
    const fitted = await fitImage(big, 2 * MB, encode);
    expect(fitted).not.toBe(big);
    expect([fitted.name, fitted.type, fitted.size, fitted.lastModified]).toEqual(["Screenshot 2026-12-24.jpg", "image/jpeg", 1.5 * MB, 1_700_000_000_000]);
    expect(encode.mock.calls.map(([, edge, quality]) => [edge, quality])).toEqual([[2560, 0.85], [2048, 0.8], [1600, 0.75]]);
  });

  it("converts a WebP even when it is small, since the document fields do not take WebP", async () => {
    const fitted = await fitImage(file(100_000, "image/webp", "bukti.webp"), 2 * MB, async () => jpeg(80_000));
    expect([fitted.name, fitted.type]).toEqual(["bukti.jpg", "image/jpeg"]);
  });

  it("gives the original back when nothing fits, the browser cannot encode, or encoding fails", async () => {
    const huge = file(30 * MB, "image/png", "poster.png");
    const tries = vi.fn<Encode>(async () => jpeg(3 * MB));
    expect(await fitImage(huge, 2 * MB, tries)).toBe(huge);
    expect(tries).toHaveBeenCalledTimes(5);
    expect(await fitImage(huge, 2 * MB, async () => null)).toBe(huge);
    // Wrong type back (an older Safari answers PNG), an empty result and a thrown error are all "cannot".
    expect(await fitImage(huge, 2 * MB, async () => new Blob([new Uint8Array(100)], { type: "image/png" }))).toBe(huge);
    expect(await fitImage(huge, 2 * MB, async () => jpeg(0))).toBe(huge);
    const boom = vi.fn<Encode>(async () => { throw new Error("decode"); });
    expect(await fitImage(huge, 2 * MB, boom)).toBe(huge);
    expect(boom).toHaveBeenCalledTimes(1);
  });

  it("names a file without an extension and keeps a dotted name whole", async () => {
    expect((await fitImage(file(3 * MB, "image/png", "tangkapan"), 2 * MB, async () => jpeg(MB))).name).toBe("tangkapan.jpg");
    expect((await fitImage(file(3 * MB, "image/png", "bukti.final.v2.PNG"), 2 * MB, async () => jpeg(MB))).name).toBe("bukti.final.v2.jpg");
  });
});
