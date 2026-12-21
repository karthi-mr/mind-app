"""Our own JSON format: {"format": "mindforge", "version": 1, "title", "sheets": [...]}.

A single sheet's content on its own (as stored) is accepted too.
"""

import json
from typing import Any

from pydantic import ValidationError

from app.importers.common import ImportResult, UnreadableFileError, clean_title, stem
from app.schemas.sheet import SheetContent, dump_content
from app.services.sheet_migrations import migrate_content

FORMAT = "mindforge"
VERSION = 1


def _sheet(raw: Any, index: int) -> dict[str, Any]:
    if not isinstance(raw, dict):
        raise UnreadableFileError(f"Sheet {index} isn't an object")
    content = raw.get("content", raw)
    try:
        valid = SheetContent.model_validate(migrate_content(content))
    except (ValidationError, ValueError, TypeError) as e:
        raise UnreadableFileError(f"Sheet {index} isn't valid: {e}".split("\n")[0][:300]) from e
    title = raw.get("title") if "content" in raw else None
    return {"title": str(title or f"Sheet {index}")[:200], "content": dump_content(valid)}


def parse_native(text: str, filename: str) -> ImportResult:
    try:
        data = json.loads(text)
    except (json.JSONDecodeError, RecursionError) as e:
        raise UnreadableFileError("This isn't a valid JSON file") from e
    if isinstance(data, dict) and "rootTopicId" in data:
        sheets = [_sheet(data, 1)]
        title = stem(filename)
    elif isinstance(data, dict) and data.get("format") == FORMAT:
        raw_sheets = data.get("sheets")
        if not isinstance(raw_sheets, list) or not raw_sheets:
            raise UnreadableFileError("The file has no sheets")
        if len(raw_sheets) > 100:
            raise UnreadableFileError("The file has more than 100 sheets")
        sheets = [_sheet(s, i) for i, s in enumerate(raw_sheets, 1)]
        title = clean_title(str(data.get("title") or "")) or stem(filename)
    else:
        raise UnreadableFileError("This JSON file isn't a MindForge map")
    return ImportResult(title, sheets)
