/**
 * The styles and fonts equations need, as CSS that stands on its own. A picture can't load
 * anything from outside, so the fonts in use are written into it.
 */
import { blobToDataUrl } from "./raster";

const plain = (family: string) => family.replace(/["']/g, "").trim();

function rulesOf(sheet: CSSStyleSheet): CSSRule[] {
  try {
    return Array.from(sheet.cssRules);
  } catch {
    return []; // a style sheet from another site (a browser extension's, say)
  }
}

async function fontRule(rule: CSSFontFaceRule, base: string): Promise<string> {
  const src = rule.style.getPropertyValue("src");
  const file = /url\(\s*["']?([^"')]+\.woff2[^"')]*)["']?\s*\)/.exec(src)?.[1];
  if (!file) return "";
  const res = await fetch(new URL(file, base).href);
  if (!res.ok) return "";
  const data = await blobToDataUrl(await res.blob());
  const get = (name: string) => rule.style.getPropertyValue(name);
  return (
    `@font-face{font-family:${get("font-family")};font-style:${get("font-style") || "normal"};` +
    `font-weight:${get("font-weight") || "normal"};src:url(${data}) format("woff2")}`
  );
}

export async function equationCss(): Promise<string> {
  // Equations are on this page already, so the fonts they use are the ones it has asked for.
  const inUse = new Set<string>();
  document.fonts?.forEach((f) => {
    if (f.status !== "unloaded") inUse.add(`${plain(f.family)}|${f.style}|${f.weight}`);
  });
  const weight = (w: string) => (w === "bold" ? "700" : w === "normal" || !w ? "400" : w);
  const used = new Set([...inUse].map((k) => k.replace(/\|([^|]*)$/, (_, w) => `|${weight(w)}`)));
  const css: Promise<string>[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    const base = sheet.href ?? document.baseURI;
    for (const rule of rulesOf(sheet)) {
      if (rule instanceof CSSFontFaceRule) {
        const family = plain(rule.style.getPropertyValue("font-family"));
        const style = rule.style.getPropertyValue("font-style") || "normal";
        const key = `${family}|${style}|${weight(rule.style.getPropertyValue("font-weight"))}`;
        if (family.startsWith("KaTeX") && used.has(key))
          css.push(fontRule(rule, base).catch(() => ""));
      } else if (rule instanceof CSSStyleRule && rule.selectorText.includes(".katex")) {
        css.push(Promise.resolve(rule.cssText));
      }
    }
  }
  return (await Promise.all(css)).join("\n");
}
