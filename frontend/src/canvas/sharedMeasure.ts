/** One text measurer for the session, shared by the editor canvas and presentation mode. */
import { createEquationMeasurer } from "@/layout/equation";
import { createMeasurer, type MeasureFn } from "@/layout";

let shared: MeasureFn | null = null;

export const getMeasure = (): MeasureFn =>
  (shared ??= createMeasurer(undefined, createEquationMeasurer()));

/** Web fonts (KaTeX, Inter) change text sizes once loaded: measure again from scratch. */
export const resetMeasure = (): void => {
  shared = null;
};
