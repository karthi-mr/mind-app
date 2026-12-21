/** Small PNG thumbnails of a map's first sheet for the dashboard. */
import { putThumbnail } from "@/api/io";
import type { ThemeMode } from "@/themes/themes";
import type { SheetContent } from "@/types/sheet";
import { svgToPng } from "./raster";
import { renderSheetSvg } from "./renderSvg";

const WIDTH = 480;
const HEIGHT = 300;

export async function makeThumbnail(sheet: SheetContent, mode: ThemeMode): Promise<Blob> {
  const rendered = await renderSheetSvg(sheet, { mode, withoutEquations: true });
  // Fit the whole map into the thumbnail box, never enlarging a small map past 1×.
  const k = Math.min(1, WIDTH / rendered.width, HEIGHT / rendered.height);
  return svgToPng(rendered.svg, rendered.width, rendered.height, Math.max(k, 0.05));
}

export async function uploadThumbnail(
  mapId: string,
  sheet: SheetContent,
  mode: ThemeMode,
): Promise<void> {
  await putThumbnail(mapId, await makeThumbnail(sheet, mode));
}
