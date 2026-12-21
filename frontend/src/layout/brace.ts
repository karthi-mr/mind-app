/** Brace map: each topic's children are grouped by a curly brace. Variants: right, left. */
import { sideTree } from "./branch";
import type { StructureFn } from "./engine";

export const braceMap: StructureFn = (ctx, id, depth, variant) => {
  const side = variant === "left" ? "left" : "right";
  return sideTree(ctx, id, depth, side, "brace", { type: "brace", variant: side });
};
