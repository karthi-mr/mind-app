import { beforeEach, describe, expect, it } from "vitest";
import { folderPath, folderRows } from "@/features/dashboard/folders";
import { moveInOrder } from "@/features/editor/useSheets";
import { recentMapIds, recordRecentMap, setOpenLastOnStartup, startupMapId } from "@/lib/recent";
import type { Folder } from "@/types/api";

const folder = (id: string, name: string, parent_id: string | null = null): Folder => ({
  id,
  name,
  parent_id,
  created_at: "",
});

describe("folders", () => {
  const folders = [
    folder("w", "Work"),
    folder("q2", "Q2", "w"),
    folder("q1", "Q1", "w"),
    folder("h", "Home"),
    folder("lost", "Orphan", "missing"),
  ];

  it("lists folders in tree order, sorted by name at each level", () => {
    expect(folderRows(folders).map((r) => `${"-".repeat(r.depth)}${r.folder.name}`)).toEqual([
      "Home",
      "Orphan",
      "Work",
      "-Q1",
      "-Q2",
    ]);
  });

  it("names a folder with its path", () => {
    expect(folderPath(folders, "q1")).toBe("Work / Q1");
    expect(folderPath(folders, null)).toBe("");
  });
});

describe("sheet order", () => {
  it("moves a sheet to a new index", () => {
    expect(moveInOrder(["a", "b", "c"], "a", 2)).toEqual(["b", "c", "a"]);
    expect(moveInOrder(["a", "b", "c"], "c", 0)).toEqual(["c", "a", "b"]);
    expect(moveInOrder(["a", "b", "c"], "b", 9)).toEqual(["a", "c", "b"]);
  });
});

describe("recent maps", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it("keeps the most recent first, without duplicates", () => {
    recordRecentMap("a");
    recordRecentMap("b");
    recordRecentMap("a");
    expect(recentMapIds()).toEqual(["a", "b"]);
  });

  it("opens the last map on startup only when asked, once per session", () => {
    localStorage.setItem("mf-recent", JSON.stringify(["m9"]));
    expect(startupMapId()).toBeNull(); // preference off
    sessionStorage.clear();
    setOpenLastOnStartup(true);
    expect(startupMapId()).toBe("m9");
    expect(startupMapId()).toBeNull(); // already started this session
  });

  it("doesn't jump away once a map has been opened this session", () => {
    setOpenLastOnStartup(true);
    recordRecentMap("m1");
    expect(startupMapId()).toBeNull();
  });
});
