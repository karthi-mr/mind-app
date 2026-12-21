import { addChild, blankSheet } from "@/store/topicOps";
import type { SheetContent } from "@/types/sheet";

/**
 * Build a sheet from a nested spec, e.g. { A: { A1: {}, A2: {} }, B: {} }.
 * Topic ids equal their titles (the root is "t_root").
 */
export type Spec = { [title: string]: Spec };

export function sheetFrom(spec: Spec, rootTitle = "Root"): SheetContent {
  const s = blankSheet(rootTitle);
  const add = (parent: string, children: Spec) => {
    for (const [title, sub] of Object.entries(children)) {
      addChild(s, parent, title, title);
      add(title, sub);
    }
  };
  add(s.rootTopicId, spec);
  return s;
}

/** A broad, deep tree: `breadth` children per topic, `depth` levels below the root. */
export function bigSheet(breadth: number, depth: number): SheetContent {
  const s = blankSheet();
  let n = 0;
  const grow = (parent: string, level: number) => {
    if (level > depth) return;
    for (let i = 0; i < breadth; i++) {
      const id = `n${n++}`;
      addChild(s, parent, id, `Topic ${id} ${"word ".repeat(i % 4)}`);
      grow(id, level + 1);
    }
  };
  grow(s.rootTopicId, 1);
  return s;
}
