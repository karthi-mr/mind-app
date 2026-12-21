import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MarkerGlyph } from "@/icons/MarkerGlyph";
import { groupOf, MARKER_GROUPS, markerById } from "@/icons/markerDefs";
import { sanitizeNoteHtml } from "@/lib/sanitize";

const all = MARKER_GROUPS.flatMap((g) => g.markers);

describe("marker set", () => {
  it("covers priority 1–9, progress, flags, stars, people, arrows, smileys and symbols", () => {
    expect(MARKER_GROUPS.map((g) => g.id)).toEqual([
      "priority",
      "progress",
      "flag",
      "star",
      "person",
      "arrow",
      "smiley",
      "symbol",
    ]);
    expect(MARKER_GROUPS[0]?.markers.map((m) => m.id)).toEqual(
      Array.from({ length: 9 }, (_, i) => `priority-${i + 1}`),
    );
  });

  it("uses unique ids the server accepts", () => {
    const ids = all.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    expect(markerById("flag-red")?.label).toBe("Red flag");
    expect(groupOf("progress-50")?.exclusive).toBe(true);
  });

  it("draws every marker", () => {
    for (const m of all) {
      const { container, unmount } = render(<MarkerGlyph id={m.id} size={20} />);
      const svg = container.querySelector("svg");
      expect(svg?.children.length, m.id).toBeGreaterThan(0);
      // Unknown ids fall back to a plain square, so check real glyphs aren't that fallback.
      expect(svg?.querySelector('rect[x="2"][y="2"][width="16"]'), m.id).toBeNull();
      unmount();
    }
  });
});

describe("note sanitising", () => {
  it("keeps formatting and strips scripts, handlers and styles", () => {
    const dirty =
      '<p><strong>Bold</strong> <a href="https://ok.test">ok</a></p>' +
      '<img src=x onerror="alert(1)"><script>alert(2)</script>' +
      '<a href="javascript:alert(3)">bad</a><p style="position:fixed">s</p>';
    const clean = sanitizeNoteHtml(dirty);
    expect(clean).toContain("<strong>Bold</strong>");
    expect(clean).toContain('href="https://ok.test"');
    expect(clean).not.toMatch(/onerror|<script|javascript:|style=/);
  });
});
