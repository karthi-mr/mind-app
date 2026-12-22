"""Sheet content model. Mirrors frontend/src/types/sheet.ts: keep the two in sync.

JSON keys are camelCase (via alias generator); Python attributes are snake_case.
"""

import re
import uuid
from typing import Annotated, Any, Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    SerializerFunctionWrapHandler,
    StringConstraints,
    model_serializer,
    model_validator,
)
from pydantic.alias_generators import to_camel

SCHEMA_VERSION = 1
MAX_TOPICS = 20_000


class CamelModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra="forbid")


class SparseModel(CamelModel):
    """Style objects: unset (None) fields are omitted from the JSON."""

    @model_serializer(mode="wrap")
    def _drop_none(self, handler: SerializerFunctionWrapHandler) -> dict[str, Any]:
        data: dict[str, Any] = handler(self)
        return {k: v for k, v in data.items() if v is not None}


StructureType = Literal[
    "mindmap", "logic", "org", "tree", "brace", "timeline", "fishbone", "matrix", "treeTable"
]
TopicShape = Literal["rect", "rounded", "ellipse", "capsule", "diamond", "underline", "none"]
LineStyle = Literal["curved", "straight", "elbow", "tapered"]
DashStyle = Literal["solid", "dashed", "dotted"]
# Colours are #rgb or #rrggbb: they end up in SVG attributes and CSS.
Color = Annotated[str, StringConstraints(pattern=r"^#[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$")]
FontFamily = Annotated[str, StringConstraints(max_length=200, pattern=r'^[\w\s,"\'.-]*$')]


class Structure(CamelModel):
    type: StructureType = "mindmap"
    variant: str | None = None


class ThemeOverrides(SparseModel):
    mode: Literal["auto", "light", "dark"] | None = None
    rainbow: bool | None = None
    background: Color | None = None
    pattern: Literal["dots", "grid", "lines", "cross", "none"] | None = None
    compact: bool | None = None
    sibling_gap: float | None = Field(default=None, ge=0, le=200)
    level_gap: float | None = Field(default=None, ge=0, le=400)


class ThemeRef(CamelModel):
    id: str = Field(min_length=1, max_length=100, pattern=r"^[a-z0-9-]+$")
    overrides: ThemeOverrides = Field(default_factory=ThemeOverrides)


class Point(CamelModel):
    x: float
    y: float


class TopicStyle(SparseModel):
    shape: TopicShape | None = None
    fill: Color | None = None
    border_color: Color | None = None
    border_width: float | None = Field(default=None, ge=0, le=20)
    border_dash: DashStyle | None = None
    font_family: FontFamily | None = None
    font_size: float | None = Field(default=None, ge=6, le=120)
    font_weight: int | None = Field(default=None, ge=100, le=900)
    italic: bool | None = None
    color: Color | None = None
    text_align: Literal["left", "center", "right"] | None = None
    padding: float | None = Field(default=None, ge=0, le=100)
    line_style: LineStyle | None = None
    line_color: Color | None = None
    line_width: float | None = Field(default=None, ge=0, le=20)
    width: float | None = Field(default=None, ge=20, le=2000)  # manual wrap width


AttachmentRef = Annotated[str, StringConstraints(pattern=r"^[0-9a-f-]{36}$")]
MarkerId = Annotated[str, StringConstraints(pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$", max_length=40)]
Label = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
IsoDate = Annotated[str, StringConstraints(pattern=r"^\d{4}-\d{2}-\d{2}$")]

# Images come from our own upload endpoint or an https URL; never data:, javascript: etc.
_IMAGE_SRC = r"^(/api/attachments/[0-9a-f-]{36}|/stickers/[a-z0-9-]{1,40}\.svg|https://\S+)$"
# Web links: http(s) and mailto only, so a link can never run script when opened.
_SAFE_URL = r"^(https?://\S+|mailto:\S+)$"


class NoteContent(CamelModel):
    html: str = Field(max_length=500_000)
    text: str = Field(max_length=200_000)


class TopicImage(CamelModel):
    src: str = Field(pattern=_IMAGE_SRC, max_length=2000)
    width: float = Field(gt=0, le=4000)
    height: float = Field(gt=0, le=4000)
    attachment_id: AttachmentRef | None = None
    placement: Literal["top", "bottom", "left", "right"] = "top"


class Hyperlink(CamelModel):
    kind: Literal["url", "topic", "sheet", "map"]
    target: str = Field(min_length=1, max_length=2000)

    @model_validator(mode="after")
    def _safe_target(self) -> "Hyperlink":
        if self.kind == "url" and not re.match(_SAFE_URL, self.target, re.IGNORECASE):
            raise ValueError("web links must start with http://, https:// or mailto:")
        return self


TopicId = Annotated[str, StringConstraints(min_length=1, max_length=64)]
FieldId = Annotated[str, StringConstraints(pattern=r"^f_[A-Za-z0-9_-]{1,40}$")]
FieldText = Annotated[str, StringConstraints(max_length=2000)]
FieldNumber = Annotated[float, Field(allow_inf_nan=False)]


class FieldDef(CamelModel):
    """A custom field of a sheet: a column every topic can have a value for."""

    id: FieldId
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60)]
    kind: Literal["text", "number", "date", "choice", "checkbox"] = "text"
    # The choices of a "choice" field.
    options: list[Label] = Field(default_factory=list, max_length=50)
    # A currency sign or a unit such as "h", for numbers.
    unit: str = Field(default="", max_length=12)
    # Numbers: a topic shows its own value plus everything under it.
    total: bool = False
    # Show the value on the topic in the map.
    show: bool = True


class Repeat(CamelModel):
    """A recurring task: ticking it done moves it to its next date instead."""

    every: int = Field(default=1, ge=1, le=99)
    unit: Literal["day", "week", "month", "year"]


class TaskInfo(CamelModel):
    start: IsoDate | None = None
    due: IsoDate | None = None
    assignee: str | None = Field(default=None, max_length=200)
    progress: int | None = Field(default=None, ge=0, le=100)
    done: bool = False
    repeat: Repeat | None = None
    # Topics on this sheet whose tasks must finish first. An id that is gone (or no longer a
    # task) is ignored rather than refused, so deleting a topic never leaves a sheet unsavable.
    after: list[TopicId] = Field(default_factory=list, max_length=50)


class Comment(CamelModel):
    id: str = Field(min_length=1, max_length=64)
    text: str = Field(min_length=1, max_length=5000)
    created_at: str = Field(max_length=40)
    # Who wrote it (on shared maps) and who it @mentions.
    author_id: uuid.UUID | None = None
    author_name: str | None = Field(default=None, max_length=120)
    mentions: list[uuid.UUID] = Field(default_factory=list, max_length=20)
    # A reply names the comment that starts its thread; the thread's first comment
    # carries whether the thread is resolved.
    reply_to: str | None = Field(default=None, max_length=64)
    resolved: bool = False


class Topic(CamelModel):
    id: str = Field(min_length=1, max_length=64)
    title: str = Field(max_length=10_000)
    parent_id: str | None = None
    children: list[str] = Field(default_factory=list)
    collapsed: bool = False
    structure_override: Structure | None = None
    style: TopicStyle = Field(default_factory=TopicStyle)
    notes: NoteContent | None = None
    labels: list[Label] = Field(default_factory=list, max_length=50)
    markers: list[MarkerId] = Field(default_factory=list, max_length=40)
    image: TopicImage | None = None
    hyperlink: Hyperlink | None = None
    attachments: list[AttachmentRef] = Field(default_factory=list, max_length=100)
    equation: str | None = Field(default=None, max_length=5000)
    task: TaskInfo | None = None
    comments: list[Comment] = Field(default_factory=list, max_length=500)
    # Custom field values by field id; one whose field was deleted is ignored.
    fields: dict[FieldId, bool | FieldNumber | FieldText] = Field(
        default_factory=dict, max_length=60
    )
    offset: Point | None = None
    is_floating: bool = False
    position: Point | None = None


class RelationshipStyle(SparseModel):
    color: Color | None = None
    width: float | None = Field(default=None, ge=0, le=20)
    dash: DashStyle | None = None
    arrow_start: bool | None = None
    arrow_end: bool | None = None


class Relationship(CamelModel):
    id: str
    from_: str = Field(alias="from")
    to: str
    label: str = Field(default="", max_length=500)
    control_points: list[Point] = Field(default_factory=list, max_length=2)
    style: RelationshipStyle = Field(default_factory=RelationshipStyle)


class BoundaryStyle(SparseModel):
    fill: Color | None = None
    border_color: Color | None = None
    border_dash: DashStyle | None = None
    shape: Literal["rounded", "rect", "wave"] | None = None


class Boundary(CamelModel):
    id: str
    parent_id: str
    range: tuple[int, int]
    title: str = Field(default="", max_length=200)
    style: BoundaryStyle = Field(default_factory=BoundaryStyle)


class Summary(CamelModel):
    id: str
    parent_id: str
    range: tuple[int, int]
    topic_id: str


class Callout(CamelModel):
    id: str
    topic_id: str
    callout_topic_id: str


class PitchSlide(CamelModel):
    id: str
    topic_id: str
    hidden: bool = False


class Pitch(CamelModel):
    slides: list[PitchSlide] = Field(default_factory=list)


class BrainstormIdea(CamelModel):
    id: str = Field(min_length=1, max_length=64)
    text: str = Field(max_length=2000)
    group_id: str | None = None


class BrainstormGroup(CamelModel):
    id: str = Field(min_length=1, max_length=64)
    title: str = Field(max_length=500)


class Brainstorm(CamelModel):
    """Ideas collected on the brainstorm board before they become branches."""

    ideas: list[BrainstormIdea] = Field(default_factory=list, max_length=5000)
    groups: list[BrainstormGroup] = Field(default_factory=list, max_length=500)

    @model_validator(mode="after")
    def _check_groups(self) -> "Brainstorm":
        groups = {g.id for g in self.groups}
        if len(groups) != len(self.groups):
            raise ValueError("brainstorm group ids must be unique")
        ideas = {i.id for i in self.ideas}
        if len(ideas) != len(self.ideas):
            raise ValueError("brainstorm idea ids must be unique")
        for idea in self.ideas:
            if idea.group_id is not None and idea.group_id not in groups:
                raise ValueError(f"brainstorm idea {idea.id} points at a missing group")
        return self


class SheetContent(CamelModel):
    schema_version: Literal[1] = 1  # == SCHEMA_VERSION
    root_topic_id: str
    structure: Structure = Field(default_factory=Structure)
    theme: ThemeRef = Field(default_factory=lambda: ThemeRef(id="aurora-light"))
    topics: dict[str, Topic]
    relationships: list[Relationship] = Field(default_factory=list)
    boundaries: list[Boundary] = Field(default_factory=list)
    summaries: list[Summary] = Field(default_factory=list)
    callouts: list[Callout] = Field(default_factory=list)
    pitch: Pitch = Field(default_factory=Pitch)
    floating_topic_ids: list[str] = Field(default_factory=list)
    brainstorm: Brainstorm = Field(default_factory=Brainstorm)
    fields: list[FieldDef] = Field(default_factory=list, max_length=30)

    @model_validator(mode="after")
    def _check_integrity(self) -> "SheetContent":
        check_tree_integrity(self)
        return self


def _fail(message: str) -> None:
    raise ValueError(message)


def check_tree_integrity(sheet: SheetContent) -> None:
    """Every topic is reachable exactly once from a known root; links point at real topics."""
    topics = sheet.topics
    if len(topics) > MAX_TOPICS:
        _fail(f"too many topics (max {MAX_TOPICS})")
    for key, topic in topics.items():
        if key != topic.id:
            _fail(f"topic key {key!r} does not match its id {topic.id!r}")

    if len({f.id for f in sheet.fields}) != len(sheet.fields):
        _fail("custom field ids must be unique")

    root = topics.get(sheet.root_topic_id)
    if root is None:
        _fail("rootTopicId does not reference a topic")
    elif root.parent_id is not None:
        _fail("root topic must not have a parent")

    detached = (
        {sheet.root_topic_id}
        | set(sheet.floating_topic_ids)
        | {s.topic_id for s in sheet.summaries}
        | {c.callout_topic_id for c in sheet.callouts}
    )
    for tid in detached:
        if tid not in topics:
            _fail(f"unknown topic {tid!r}")

    seen: set[str] = set()
    stack = list(detached)
    while stack:
        tid = stack.pop()
        if tid in seen:
            _fail(f"topic {tid!r} appears more than once in the tree")
        seen.add(tid)
        for child_id in topics[tid].children:
            child = topics.get(child_id)
            if child is None:
                _fail(f"topic {tid!r} has unknown child {child_id!r}")
            elif child.parent_id != tid:
                _fail(f"topic {child_id!r} parentId does not match its parent {tid!r}")
            stack.append(child_id)
    if len(seen) != len(topics):
        orphans = sorted(set(topics) - seen)[:5]
        _fail(f"unreachable topics: {orphans}")

    for rel in sheet.relationships:
        if rel.from_ not in topics or rel.to not in topics:
            _fail(f"relationship {rel.id!r} references an unknown topic")
    groups: list[Boundary | Summary] = [*sheet.boundaries, *sheet.summaries]
    for group in groups:
        parent = topics.get(group.parent_id)
        if parent is None:
            _fail(f"{group.id!r} references an unknown parent")
        else:
            first, last = group.range
            if not 0 <= first <= last < len(parent.children):
                _fail(f"{group.id!r} has a range outside its parent's children")
    for callout in sheet.callouts:
        if callout.topic_id not in topics:
            _fail(f"callout {callout.id!r} references an unknown topic")


def dump_content(sheet: SheetContent) -> dict[str, Any]:
    return sheet.model_dump(by_alias=True, mode="json")
