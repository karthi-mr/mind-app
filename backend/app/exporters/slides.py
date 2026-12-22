"""Whole-map exports for slides and docs: PowerPoint (.pptx) and Mermaid mind maps.

PowerPoint: a title slide, then for every sheet one slide per main branch, its subtopics as
nested bullets and its note as the speaker notes. A long branch carries on over "(cont.)"
slides. Mermaid: one fenced `mindmap` block per sheet, in a Markdown file that GitHub, GitLab,
Obsidian and Notion render as a diagram.
"""

import io
from typing import Any

from pptx import Presentation
from pptx.util import Inches, Pt

from app.exporters.outline import Sheet, _note, _one_line, walk

LINES_PER_SLIDE = 12
MAX_LEVEL = 4  # bullet levels the default slide layout styles


def _title(topic: dict[str, Any]) -> str:
    return _one_line(topic.get("title") or "") or "Untitled topic"


def _branches(content: dict[str, Any]) -> list[tuple[dict[str, Any], list[tuple[int, str]]]]:
    """Each main branch (and floating topic) with its subtopics as (level, text) lines."""
    out: list[tuple[dict[str, Any], list[tuple[int, str]]]] = []
    for depth, topic in walk(content):
        if depth == 1:
            out.append((topic, []))
        elif depth > 1 and out:
            out[-1][1].append((min(depth - 2, MAX_LEVEL), _title(topic)))
    return out


def _place(shape: Any, left: float, top: float, width: float, height: float) -> None:
    shape.left, shape.top = Inches(left), Inches(top)
    shape.width, shape.height = Inches(width), Inches(height)


def to_pptx(title: str, sheets: list[Sheet]) -> bytes:
    prs = Presentation()
    prs.slide_width, prs.slide_height = Inches(13.333), Inches(7.5)  # 16:9
    cover, bullets = prs.slide_layouts[0], prs.slide_layouts[1]

    first = prs.slides.add_slide(cover)
    _place(first.shapes.title, 0.9, 2.3, 11.5, 1.6)
    first.shapes.title.text = _one_line(title) or "Untitled map"
    sub = first.placeholders[1]
    _place(sub, 0.9, 4.0, 11.5, 1.2)
    names = [_one_line(s.get("title") or "") for s in sheets]
    sub.text = " · ".join(n for n in names if n) if len(sheets) > 1 else ""

    for sheet in sheets:
        content = sheet["content"]
        root = content["topics"].get(content["rootTopicId"]) or {}
        branches = _branches(content)
        if not branches:
            slide = prs.slides.add_slide(cover)
            _place(slide.shapes.title, 0.9, 2.3, 11.5, 1.6)
            slide.shapes.title.text = _title(root)
            slide.placeholders[1].text = _one_line(sheet.get("title") or "")
            continue
        for branch, lines in branches:
            chunks = [lines[i : i + LINES_PER_SLIDE] for i in range(0, len(lines), LINES_PER_SLIDE)]
            for n, chunk in enumerate(chunks or [[]]):
                slide = prs.slides.add_slide(bullets)
                _place(slide.shapes.title, 0.7, 0.4, 11.9, 1.1)
                slide.shapes.title.text = _title(branch) + (" (cont.)" if n else "")
                body = slide.placeholders[1]
                _place(body, 0.7, 1.7, 11.9, 5.3)
                frame = body.text_frame
                frame.clear()
                for i, (level, text) in enumerate(chunk):
                    para = frame.paragraphs[0] if i == 0 else frame.add_paragraph()
                    para.text = text
                    para.level = level
                    para.font.size = Pt(24 - 2 * min(level, 3))
                note = _note(branch)
                if note and n == 0:
                    slide.notes_slide.notes_text_frame.text = note
    out = io.BytesIO()
    prs.save(out)
    return out.getvalue()


def _mermaid_text(text: str) -> str:
    """Text inside a quoted Mermaid label: entity codes for # and the quote mark."""
    return text.replace("#", "#35;").replace('"', "#quot;")


def to_mermaid(title: str, sheets: list[Sheet]) -> str:
    parts = [f"# {_one_line(title) or 'Untitled map'}\n"]
    for sheet in sheets:
        content = sheet["content"]
        if len(sheets) > 1:
            parts.append(f"## {_one_line(sheet.get('title') or '') or 'Sheet'}\n")
        lines = ["```mermaid", "mindmap"]
        for n, (depth, topic) in enumerate(walk(content)):
            label = _mermaid_text(_title(topic))
            indent = "  " * (depth + 1)
            lines.append(f'{indent}root(("{label}"))' if n == 0 else f'{indent}n{n}["{label}"]')
        lines.append("```\n")
        parts.append("\n".join(lines))
    return "\n".join(parts)
