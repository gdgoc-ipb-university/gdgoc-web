// Registration documents take a JPG, a PNG or a PDF of at most 2 MB (`leagueDocuments` in league-document.ts). A phone
// screenshot is often a PNG of 1 to 4 MB, so the captain would be turned away on a picture that is perfectly readable.
// `fitImage` shrinks such a picture in the browser into a JPG that fits, and leaves everything else as it is.

const pictureTypes = ["image/png", "image/jpeg", "image/webp"];

/** The longest edge and JPEG quality to try, from the gentlest to the smallest. A phone screen stays readable at 1024. */
const steps: readonly (readonly [edge: number, quality: number])[] = [[2560, 0.85], [2048, 0.8], [1600, 0.75], [1280, 0.7], [1024, 0.65]];

/** Re-encodes a picture as a JPEG, or null when this browser cannot. `edge` is the longest side; a smaller picture keeps its size. */
export type Encode = (file: File, edge: number, quality: number) => Promise<Blob | null>;

export const encodeJpeg: Encode = async (file, edge, quality) => {
  if (typeof createImageBitmap !== "function") return null;
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height));
    const [width, height] = [Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale))];
    const canvas = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(width, height) : Object.assign(document.createElement("canvas"), { width, height });
    const context = canvas.getContext("2d") as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
    if (!context) return null;
    // A JPEG has no transparency: a transparent PNG would come out black.
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0, width, height);
    return canvas instanceof HTMLCanvasElement
      ? await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality))
      : await canvas.convertToBlob({ type: "image/jpeg", quality });
  } finally {
    bitmap.close();
  }
};

function jpgName(name: string) {
  const dot = name.lastIndexOf(".");
  return `${dot > 0 ? name.slice(0, dot) : name}.jpg`;
}

/**
 * The file as a JPG that fits `limit` bytes when it is a picture that is too large, or a WebP (which the document
 * fields do not take); otherwise the file itself. Never throws. When nothing fits, or the browser cannot decode the
 * picture, the original comes back and the usual refusal says what is wrong. A PDF cannot be shrunk here and passes
 * through.
 */
export async function fitImage(file: File, limit: number, encode: Encode = encodeJpeg): Promise<File> {
  if (!pictureTypes.includes(file.type)) return file;
  if (file.size <= limit && file.type !== "image/webp") return file;
  for (const [edge, quality] of steps) {
    try {
      const blob = await encode(file, edge, quality);
      if (blob && blob.type === "image/jpeg" && blob.size > 0 && blob.size <= limit) {
        return new File([blob], jpgName(file.name), { type: "image/jpeg", lastModified: file.lastModified });
      }
    } catch {
      return file;
    }
  }
  return file;
}
