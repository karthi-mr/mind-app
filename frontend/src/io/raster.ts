/** Turn an exported SVG into a PNG through a canvas, within the browser's canvas limits. */

/** Browsers refuse canvases much larger than this (sides and total pixels). */
export const MAX_SIDE = 16_000;
export const MAX_PIXELS = 120_000_000;

/** The largest scale ≤ `wanted` that keeps the picture inside the canvas limits. */
export function fitScale(width: number, height: number, wanted: number): number {
  const bySide = MAX_SIDE / Math.max(width, height);
  const byArea = Math.sqrt(MAX_PIXELS / (width * height));
  return Math.max(0.1, Math.min(wanted, bySide, byArea));
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("The map picture could not be drawn"));
    img.src = url;
  });
}

export async function svgToPng(
  svg: string,
  width: number,
  height: number,
  scale: number,
): Promise<Blob> {
  // A data: address, not blob:, because Chrome won't hand back a picture of a blob: SVG that
  // has HTML (equations) in it.
  const url = await blobToDataUrl(new Blob([svg], { type: "image/svg+xml" }));
  const img = await loadImage(url);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser can't make pictures");
  ctx.scale(scale, scale);
  ctx.drawImage(img, 0, 0, width, height);
  // toBlob throws a SecurityError when the browser treats the SVG as tainting the canvas.
  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("PNG failed"))), "image/png");
  });
}

export async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read the picture"));
    reader.readAsDataURL(blob);
  });
}
