/** The "[[query" being typed just before the caret, if any. */
export function linkQueryAt(value: string, caret: number): string | null {
  const m = /\[\[([^[\]\n]{0,80})$/.exec(value.slice(0, caret));
  return m ? (m[1] ?? "") : null;
}
