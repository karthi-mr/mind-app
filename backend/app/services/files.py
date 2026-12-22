"""Upload type checks: an allowlist by extension, confirmed by file signature where one exists."""

import re
import unicodedata
from dataclasses import dataclass

IMAGE_MIMES = frozenset({"image/png", "image/jpeg", "image/gif", "image/webp"})

# extension -> canonical MIME type. Anything else is rejected.
ALLOWED_EXTENSIONS: dict[str, str] = {
    "png": "image/png",
    "jpg": "image/jpeg",
    "jpeg": "image/jpeg",
    "gif": "image/gif",
    "webp": "image/webp",
    "pdf": "application/pdf",
    "txt": "text/plain",
    "md": "text/markdown",
    "csv": "text/csv",
    "json": "application/json",
    "zip": "application/zip",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "odt": "application/vnd.oasis.opendocument.text",
    "ods": "application/vnd.oasis.opendocument.spreadsheet",
    "odp": "application/vnd.oasis.opendocument.presentation",
    "mp3": "audio/mpeg",
    "mp4": "video/mp4",
    # Voice notes: what browsers and phone recorders make.
    "weba": "audio/webm",
    "ogg": "audio/ogg",
    "m4a": "audio/mp4",
    "aac": "audio/aac",
    "wav": "audio/wav",
}

_ZIP = (b"PK\x03\x04", b"PK\x05\x06")
_SIGNATURES: dict[str, tuple[bytes, ...]] = {
    "image/png": (b"\x89PNG\r\n\x1a\n",),
    "image/jpeg": (b"\xff\xd8\xff",),
    "image/gif": (b"GIF87a", b"GIF89a"),
    "application/pdf": (b"%PDF-",),
    "application/zip": _ZIP,
    "audio/webm": (b"\x1a\x45\xdf\xa3",),
    "audio/ogg": (b"OggS",),
}
_ZIP_BASED = {"docx", "xlsx", "pptx", "odt", "ods", "odp"}
_TEXT = {"text/plain", "text/markdown", "text/csv", "application/json"}


@dataclass(frozen=True)
class FileCheck:
    mime: str | None
    error: str | None = None


def _extension(filename: str) -> str:
    return filename.rsplit(".", 1)[-1].lower() if "." in filename else ""


def _matches_signature(mime: str, ext: str, data: bytes) -> bool:
    if mime == "image/webp":
        return data[:4] == b"RIFF" and data[8:12] == b"WEBP"
    if mime == "audio/wav":
        return data[:4] == b"RIFF" and data[8:12] == b"WAVE"
    if mime == "audio/mp4":
        return data[4:8] == b"ftyp"
    if mime == "audio/aac":
        return len(data) > 1 and data[0] == 0xFF and data[1] & 0xF6 == 0xF0
    if ext in _ZIP_BASED:
        return data.startswith(_ZIP)
    if mime in _TEXT:
        try:
            data[:65536].decode("utf-8")
        except UnicodeDecodeError as exc:
            # A multi-byte character cut at the boundary is fine; anything else is binary.
            return exc.start >= 65536 - 4
        return b"\x00" not in data[:65536]
    signatures = _SIGNATURES.get(mime)
    return signatures is None or data.startswith(signatures)


def check_upload(filename: str, data: bytes) -> FileCheck:
    """Decide the stored MIME type from the extension, then confirm it from the bytes."""
    ext = _extension(filename)
    mime = ALLOWED_EXTENSIONS.get(ext)
    if mime is None:
        return FileCheck(None, f"File type .{ext or '?'} is not allowed")
    if not data:
        return FileCheck(None, "File is empty")
    if not _matches_signature(mime, ext, data):
        return FileCheck(None, f"File content does not look like a .{ext} file")
    return FileCheck(mime)


_UNSAFE = re.compile(r"[^\w.\- ()\[\]]+")


def safe_filename(name: str) -> str:
    """Keep a readable display name: no paths, control characters or odd punctuation."""
    base = name.replace("\\", "/").rsplit("/", 1)[-1]
    base = unicodedata.normalize("NFKC", base)
    base = _UNSAFE.sub("_", base).strip(" .") or "file"
    if len(base) > 200:
        stem, dot, ext = base.rpartition(".")
        base = (stem[:190] + dot + ext[:9]) if dot else base[:200]
    return base
