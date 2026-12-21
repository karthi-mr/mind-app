/** LaTeX equations: KaTeX renders HTML; its size is measured once in an offscreen element. */
import katex from "katex";

export interface EquationRender {
  html: string;
  width: number;
  height: number;
  error: string | null;
}

export type EquationMeasureFn = (latex: string, fontSize: number) => EquationRender;

/** KaTeX output is trusted markup (no \href / \url, no HTML extensions). */
export function renderEquationHtml(
  latex: string,
  displayMode = true,
): { html: string; error: string | null } {
  try {
    const html = katex.renderToString(latex, {
      displayMode,
      throwOnError: true,
      trust: false,
      strict: "ignore",
      maxSize: 50,
      maxExpand: 500,
      output: "html",
    });
    return { html, error: null };
  } catch (e) {
    const message =
      e instanceof Error ? e.message.replace(/^KaTeX parse error: /, "") : "Invalid LaTeX";
    return { html: "", error: message };
  }
}

/** Rough size, used in tests (jsdom has no layout) and before the DOM is available. */
export const approxEquationSize: EquationMeasureFn = (latex, fontSize) => {
  const { html, error } = renderEquationHtml(latex);
  const rows = latex.split("\\\\").length;
  return {
    html,
    error,
    width: Math.min(600, Math.max(fontSize * 2, latex.length * fontSize * 0.5)),
    height: Math.round(fontSize * 1.8 * rows),
  };
};

function hasRealLayout(): boolean {
  return typeof document !== "undefined" && !navigator.userAgent.includes("jsdom");
}

export function createEquationMeasurer(): EquationMeasureFn {
  if (!hasRealLayout()) return approxEquationSize;
  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  host.style.cssText = "position:absolute;left:-10000px;top:0;visibility:hidden;white-space:nowrap";
  document.body.appendChild(host);

  return (latex, fontSize) => {
    const { html, error } = renderEquationHtml(latex);
    if (error) return { html, error, width: 0, height: 0 };
    host.style.fontSize = `${fontSize}px`;
    host.innerHTML = `<div class="mf-equation">${html}</div>`;
    const inner = host.querySelector(".katex-html") ?? host.firstElementChild;
    const rect = (inner ?? host).getBoundingClientRect();
    host.innerHTML = "";
    return { html, error, width: Math.ceil(rect.width) + 2, height: Math.ceil(rect.height) + 2 };
  };
}
