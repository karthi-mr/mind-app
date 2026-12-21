/** Save a Blob as a file through a temporary link. */

export function safeFileName(title: string, ext: string): string {
  const printable = Array.from(title)
    .map((c) => (c.charCodeAt(0) < 32 || '\\/:*?"<>|'.includes(c) ? " " : c))
    .join("");
  const base = printable.replace(/\s+/g, " ").trim();
  return `${(base || "map").slice(0, 120)}.${ext}`;
}

export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
