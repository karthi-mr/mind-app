import type { Folder } from "@/types/api";

export interface FolderRow {
  folder: Folder;
  depth: number;
}

/** Folders in tree order (each followed by its subfolders), sorted by name at every level. */
export function folderRows(folders: Folder[]): FolderRow[] {
  const byParent = new Map<string | null, Folder[]>();
  const ids = new Set(folders.map((f) => f.id));
  for (const f of folders) {
    // A parent we can't see (shouldn't happen) puts the folder at the top level.
    const parent = f.parent_id && ids.has(f.parent_id) ? f.parent_id : null;
    byParent.set(parent, [...(byParent.get(parent) ?? []), f]);
  }
  const out: FolderRow[] = [];
  const seen = new Set<string>();
  const walk = (parent: string | null, depth: number) => {
    const kids = [...(byParent.get(parent) ?? [])].sort((a, b) => a.name.localeCompare(b.name));
    for (const folder of kids) {
      if (seen.has(folder.id)) continue;
      seen.add(folder.id);
      out.push({ folder, depth });
      walk(folder.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

/** "Work / Q1": the folder's name with its ancestors. */
export function folderPath(folders: Folder[], id: string | null): string {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const names: string[] = [];
  let current = id ? byId.get(id) : undefined;
  while (current && names.length < 50) {
    names.unshift(current.name);
    current = current.parent_id ? byId.get(current.parent_id) : undefined;
  }
  return names.join(" / ");
}
