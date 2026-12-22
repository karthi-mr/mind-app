"""FreeMind and Freeplane maps (.mm): nodes, notes, folding, icons, links and arrow links."""

from collections import Counter
from xml.etree.ElementTree import Element

from defusedxml import ElementTree
from defusedxml.common import DefusedXmlException

from app.importers.common import (
    ImportResult,
    UnreadableFileError,
    clean_labels,
    clean_note,
    clean_title,
    finish,
    safe_url,
    stem,
)
from app.services.sheet_builder import Extras, Node

# Their built-in icons that have an equivalent among our markers.
_ICONS = {
    **{f"full-{n}": f"priority-{n}" for n in range(1, 10)},
    **{f"{p}%": f"progress-{p}" for p in (0, 25, 50, 75, 100)},
    "flag": "flag-red",
    "flag-orange": "flag-orange",
    "flag-yellow": "flag-yellow",
    "flag-green": "flag-green",
    "flag-blue": "flag-blue",
    "flag-pink": "flag-purple",
    "flag-black": "flag-gray",
    "star": "star-yellow",
    "bookmark": "star-yellow",
    "button_ok": "symbol-check",
    "button_cancel": "symbol-cross",
    "help": "symbol-question",
    "yes": "symbol-exclamation",
    "messagebox_warning": "symbol-exclamation",
    "info": "symbol-info",
    "idea": "symbol-idea",
    "clock": "symbol-clock",
    "launch": "symbol-bolt",
    "ksmiletris": "smiley-happy",
    "smiley-neutral": "smiley-neutral",
    "smiley-oh": "smiley-surprised",
    "smiley-angry": "smiley-angry",
    "smily_bad": "smiley-sad",
    "up": "arrow-up",
    "down": "arrow-down",
    "back": "arrow-left",
    "forward": "arrow-right",
    "male1": "person-blue",
    "female1": "person-red",
    "family": "person-green",
    "group": "person-orange",
}

_BLOCKS = {"p", "div", "br", "li", "tr", "h1", "h2", "h3", "h4", "h5", "h6", "pre"}


def _local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1].lower()


def _rich_text(element: Element) -> str:
    """Plain text of an HTML fragment, with a line break per paragraph, list item or <br>."""
    parts: list[str] = []
    stack: list[tuple[Element, bool]] = [(element, False)]
    while stack:
        el, closing = stack.pop()
        if closing:
            if _local(el.tag) in _BLOCKS:
                parts.append("\n")
            if el.tail:
                parts.append(el.tail)
            continue
        if _local(el.tag) in ("head", "style", "script"):
            if el.tail:
                parts.append(el.tail)
            continue
        if el.text:
            parts.append(el.text)
        stack.append((el, True))
        for child in reversed(list(el)):
            stack.append((child, False))
    lines = (" ".join(line.split()) for line in "".join(parts).split("\n"))
    return "\n".join(line for line in lines if line)


def _rich(element: Element, kind: str) -> str:
    for rich in element.findall("richcontent"):
        if (rich.get("TYPE") or "").upper() == kind:
            text_child = rich.find("text")  # Freeplane's plain/markdown notes
            if text_child is not None and text_child.text:
                return text_child.text.strip()
            return _rich_text(rich)
    return ""


class _Reader:
    def __init__(self) -> None:
        self.extras = Extras()
        self.skipped_icons: Counter[str] = Counter()
        self.skipped_links = 0
        self.keys: set[str] = set()
        self.topic_links: list[tuple[Node, str]] = []

    def node(self, element: Element) -> Node:
        """Iterative, so very deep maps can't exhaust the stack."""
        root = Node("")
        stack = [(element, root)]
        while stack:
            el, node = stack.pop()
            self.fill(el, node)
            for child in el.findall("node"):
                child_node = Node("")
                node.children.append(child_node)
                stack.append((child, child_node))
        return root

    def fill(self, el: Element, node: Node) -> None:
        title = el.get("TEXT") or _rich(el, "NODE") or el.get("LOCALIZED_TEXT") or ""
        node.title = clean_title(title)
        node.collapsed = (el.get("FOLDED") or "").lower() == "true"
        node_id = el.get("ID")
        if node_id:
            node.key = node_id
            self.keys.add(node_id)

        note_parts = [_rich(el, "NOTE"), _rich(el, "DETAILS")]
        attributes = [
            f"{a.get('NAME', '').strip()}: {a.get('VALUE', '').strip()}"
            for a in el.findall("attribute")
            if a.get("NAME")
        ]
        if attributes:
            note_parts.append("\n".join(attributes))
        node.note = clean_note("\n\n".join(p for p in note_parts if p))

        markers: list[str] = []
        for icon in el.findall("icon"):
            name = (icon.get("BUILTIN") or "").strip()
            if not name:
                continue
            if name in _ICONS:
                markers.append(_ICONS[name])
            else:
                self.skipped_icons[name] += 1
        node.markers = markers
        # Freeplane tags (1.11+) become labels.
        tags = [t.get("TEXT") or (t.text or "") for t in el.findall("tags/tag")]
        node.labels = clean_labels([t for t in tags if t])

        link = (el.get("LINK") or "").strip()
        if link.startswith("#") and len(link) > 1:
            self.topic_links.append((node, link[1:]))
        elif link:
            url = safe_url(link)
            if url:
                node.link = ("url", url)
            else:
                self.skipped_links += 1

        if node_id:
            for arrow in el.findall("arrowlink"):
                target = arrow.get("DESTINATION")
                if target:
                    label = clean_title(arrow.get("MIDDLE_LABEL") or "")[:200]
                    self.extras.relationships.append((node_id, target, label))

    def problems(self) -> list[str]:
        out: list[str] = []
        if self.skipped_icons:
            names = ", ".join(sorted(self.skipped_icons)[:8])
            total = sum(self.skipped_icons.values())
            out.append(f"{total} icons with no matching marker ({names})")
        if self.skipped_links:
            out.append(
                f"{self.skipped_links} links to files or other apps (only web links are kept)"
            )
        return out


def parse_freemind(data: bytes, filename: str) -> ImportResult:
    try:
        doc = ElementTree.fromstring(data)
    except (ElementTree.ParseError, DefusedXmlException) as e:
        raise UnreadableFileError("This isn't a valid FreeMind or Freeplane file") from e
    top = doc.find("node")
    if doc.tag != "map" or top is None:
        raise UnreadableFileError("This isn't a FreeMind or Freeplane map (no <map> and <node>)")
    reader = _Reader()
    root = reader.node(top)
    for node, target in reader.topic_links:
        if target in reader.keys:
            node.link = ("topic", target)
    # Arrow links to nodes that aren't in the map are dropped by build_sheet.
    problems = reader.problems()
    title = root.title or stem(filename)
    content = finish(root, problems, extras=reader.extras)
    return ImportResult(title, [{"title": "Sheet 1", "content": content}], problems)
