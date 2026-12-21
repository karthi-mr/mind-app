/**
 * Show focus rings only for keyboard navigation. Tab turns them on (an attribute on <html>
 * that the CSS checks); any mouse, touch or pen press turns them off again.
 */
export function trackFocusModality(doc: Document = document): () => void {
  const root = doc.documentElement;
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Tab") root.setAttribute("data-keyboard-nav", "");
  };
  const onPointer = () => root.removeAttribute("data-keyboard-nav");
  doc.addEventListener("keydown", onKey, true);
  doc.addEventListener("pointerdown", onPointer, true);
  return () => {
    doc.removeEventListener("keydown", onKey, true);
    doc.removeEventListener("pointerdown", onPointer, true);
  };
}
