/**
 * Turns a streamed outline ("- idea" lines, indented by level) into topics as each line
 * completes. Indentation is read relative to the lines before it, so 2 or 4 spaces and
 * tabs all work; lines without a bullet count as items too.
 */

const BULLET = /^(?:[-*+•]|\d+[.)]|#{1,6})\s+/;
const MAX_TITLE = 200;

export interface OutlineLine {
  /** Indent width (tabs count as 4). */
  indent: number;
  title: string;
}

/** Clean one line of model output into a topic title; null for blank or chatter lines. */
export function outlineLine(raw: string): OutlineLine | null {
  const line = raw.replace(/\r$/, "");
  if (!line.trim()) return null;
  const lead = /^[ \t]*/.exec(line)?.[0] ?? "";
  const indent = [...lead].reduce((w, ch) => w + (ch === "\t" ? 4 : 1), 0);
  let title = line
    .trim()
    .replace(BULLET, "")
    .replace(/^\[[ xX]\]\s+/, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/__(.+?)__/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .trim();
  if (title.endsWith(":") && title.length > 1) title = title.slice(0, -1).trim();
  if (!title || /^[-=*_]{3,}$/.test(title)) return null;
  return { indent, title: title.slice(0, MAX_TITLE) };
}

export class OutlineStream {
  private buffer = "";
  private stack: { indent: number; id: string }[] = [];
  count = 0;

  /**
   * @param rootId topic the outline's top-level items go under
   * @param add creates a topic under `parentId` and returns its id, or null to stop
   * @param limit most topics one run may add
   */
  constructor(
    private rootId: string,
    private add: (parentId: string, title: string) => string | null,
    private limit = 300,
  ) {}

  /** Feed text as it arrives; complete lines become topics. Returns false once stopped. */
  push(text: string): boolean {
    this.buffer += text;
    let nl: number;
    while ((nl = this.buffer.indexOf("\n")) >= 0) {
      const line = this.buffer.slice(0, nl);
      this.buffer = this.buffer.slice(nl + 1);
      if (!this.line(line)) return false;
    }
    return true;
  }

  /** The reply is complete: the last line needs no newline. */
  finish(): void {
    if (this.buffer) this.line(this.buffer);
    this.buffer = "";
  }

  private line(raw: string): boolean {
    const parsed = outlineLine(raw);
    if (!parsed) return true;
    if (this.count >= this.limit) return false;
    while (this.stack.length && (this.stack[this.stack.length - 1]?.indent ?? 0) >= parsed.indent) {
      this.stack.pop();
    }
    const parent = this.stack[this.stack.length - 1]?.id ?? this.rootId;
    const id = this.add(parent, parsed.title);
    if (id === null) return false;
    this.count++;
    this.stack.push({ indent: parsed.indent, id });
    return true;
  }
}
