/** Logic chart: the whole tree grows to one side with elbow connectors. Variants: right, left. */
import { sideTree } from "./branch";
import type { StructureFn } from "./engine";

export const logic: StructureFn = (ctx, id, depth, variant) => {
  const side = variant === "left" ? "left" : "right";
  return sideTree(ctx, id, depth, side, "elbow", { type: "logic", variant: side });
};
