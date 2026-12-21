"""Built-in templates and skeletons. They live in code (not the database) with stable ids.

A template is a ready-to-use map with example content; a skeleton is an empty shape of one
structure with placeholder topics. Both are served by the templates API with `owner_id = None`.
"""

import uuid
from dataclasses import dataclass
from functools import cache
from typing import Any

from app.schemas.sheet import SheetContent, dump_content
from app.services.sheet_builder import Extras, Node, build_sheet, t

_NAMESPACE = uuid.UUID("6f1b7c84-3a8e-4f0e-9c55-1d2a0b7e4c10")

SKELETON_CATEGORY = "Skeleton"


@dataclass(frozen=True)
class BuiltIn:
    id: uuid.UUID
    name: str
    category: str
    description: str
    content: dict[str, Any]  # {"sheets": [{"title", "content"}]}


def _one(title: str, sheet: dict[str, Any]) -> dict[str, Any]:
    return {"sheets": [{"title": title, "content": sheet}]}


def _make(slug: str, name: str, category: str, description: str, sheet: dict[str, Any]) -> BuiltIn:
    # Through the model and back, so every default (styles, etc.) is filled in exactly as in a
    # saved sheet: the gallery draws these without another round trip.
    normal = dump_content(SheetContent.model_validate(sheet))
    return BuiltIn(uuid.uuid5(_NAMESPACE, slug), name, category, description, _one(name, normal))


# --- Templates ------------------------------------------------------------------------------


def _swot() -> dict[str, Any]:
    root = t(
        "SWOT analysis",
        t(
            "Internal",
            t("Strengths", t("What do we do well?"), t("Unique resources")),
            t("Weaknesses", t("Where do we fall short?"), t("Gaps in skills or tools")),
        ),
        t(
            "External",
            t("Opportunities", t("Trends we can use"), t("Unmet customer needs")),
            t("Threats", t("Competitor moves"), t("Market or rule changes")),
        ),
    )
    return build_sheet(root, ("matrix", None), "tide-light")


def _project_plan() -> dict[str, Any]:
    root = t(
        "Project plan",
        t(
            "1. Discover",
            t("Goals and success measures", markers=["progress-100"]),
            t("Stakeholder interviews", markers=["progress-50"]),
            t("Risks and constraints", markers=["progress-0"]),
        ),
        t(
            "2. Design",
            t("Scope and requirements", task={"assignee": "Owner"}),
            t("Prototype"),
            t("Review with stakeholders", markers=["flag-orange"]),
        ),
        t("3. Build", t("Milestone 1"), t("Milestone 2"), t("Testing")),
        t("4. Launch", t("Release checklist"), t("Announcement"), t("Retrospective")),
        note="Replace the milestones with your own, then add dates in the Task section.",
    )
    return build_sheet(root, ("logic", "right"), "aurora-light")


def _meeting_notes() -> dict[str, Any]:
    root = t(
        "Meeting notes",
        t("Details", t("Date and time"), t("Attendees", markers=["person-blue"])),
        t("Agenda", t("Topic 1"), t("Topic 2"), t("Topic 3")),
        t("Discussion", t("Key points"), t("Open questions", markers=["symbol-question"])),
        t("Decisions", t("Decision 1", markers=["symbol-check"])),
        t(
            "Action items",
            t("Action 1", markers=["person-green"], task={"assignee": "Name"}),
            t("Action 2", markers=["person-purple"], task={"assignee": "Name"}),
        ),
        t("Next meeting"),
    )
    return build_sheet(root, ("logic", "right"), "slate-light")


def _study_roadmap() -> dict[str, Any]:
    root = t(
        "Study roadmap",
        t("Weeks 1–2: Foundations", t("Core vocabulary"), t("Key concepts")),
        t("Weeks 3–4: Practice", t("Exercises"), t("Small project")),
        t("Weeks 5–6: Depth", t("Advanced topics"), t("Reading list")),
        t("Week 7: Review", t("Flash cards"), t("Mock test")),
        t("Week 8: Exam", markers=["flag-red"]),
    )
    return build_sheet(root, ("timeline", "horizontal"), "grove-light")


def _weekly_planner() -> dict[str, Any]:
    days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]
    root = t(
        "Weekly planner",
        *[t(day, t("Focus"), t("Tasks", t("Task"))) for day in days],
        t("Weekend", t("Rest"), t("Plan next week")),
    )
    return build_sheet(root, ("treeTable", None), "citrus-light")


def _book_summary() -> dict[str, Any]:
    root = t(
        "Book title",
        t("About", t("Author"), t("Genre"), t("Why I read it")),
        t("Key ideas", t("Idea 1"), t("Idea 2"), t("Idea 3")),
        t("Favourite quotes", t("Quote", markers=["symbol-heart"])),
        t("People and concepts"),
        t("My takeaways", t("What I'll do differently", markers=["symbol-idea"])),
        t("Rating", markers=["star-yellow"]),
    )
    return build_sheet(root, ("mindmap", None), "paper-light")


def _decision_tree() -> dict[str, Any]:
    root = t(
        "Decision to make",
        t(
            "Option A",
            t("If it works", t("Outcome", markers=["smiley-happy"])),
            t("If it fails", t("Outcome", markers=["smiley-sad"])),
            key="a",
        ),
        t(
            "Option B",
            t("If it works", t("Outcome", markers=["smiley-happy"])),
            t("If it fails", t("Outcome", markers=["smiley-sad"])),
            key="b",
        ),
        t("Do nothing", t("Cost of waiting", markers=["symbol-clock"])),
    )
    extras = Extras(relationships=[("a", "b", "compare")])
    return build_sheet(root, ("tree", "right"), "orchid-light", extras)


def _fishbone() -> dict[str, Any]:
    causes = {
        "People": ["Training", "Workload"],
        "Process": ["Unclear steps", "Hand-offs"],
        "Tools": ["Outdated equipment", "Software bugs"],
        "Materials": ["Supplier quality"],
        "Environment": ["Noise", "Deadlines"],
        "Measurement": ["Wrong metric"],
    }
    root = t("Problem to solve", *[t(k, *[t(c) for c in v]) for k, v in causes.items()])
    return build_sheet(root, ("fishbone", "right"), "ember-light")


def _org_chart() -> dict[str, Any]:
    root = t(
        "Director",
        t("Product", t("Design"), t("Research"), markers=["person-blue"]),
        t("Engineering", t("Frontend"), t("Backend"), t("QA"), markers=["person-green"]),
        t("Operations", t("Support"), t("Finance"), markers=["person-orange"]),
    )
    return build_sheet(root, ("org", "down"), "aurora-light")


def _timeline() -> dict[str, Any]:
    root = t(
        "Product timeline",
        t("Q1: Research", t("User interviews"), t("Market scan")),
        t("Q2: Beta", t("Private beta"), t("Feedback rounds")),
        t("Q3: Launch", t("Public release", markers=["flag-green"]), t("Press")),
        t("Q4: Grow", t("New markets"), t("Partnerships")),
    )
    return build_sheet(root, ("timeline", "horizontal"), "tide-light")


def _brainstorm() -> dict[str, Any]:
    root = t(
        "How might we…?",
        t("Quick wins", t("Idea"), t("Idea"), key="quick"),
        t("Big bets", t("Idea", markers=["symbol-bolt"]), key="big"),
        t("Wild ideas", t("What if…?")),
        t("Questions", t("What do we need to learn?", markers=["symbol-question"])),
        t("Constraints", t("Budget"), t("Time")),
        key="root",
    )
    extras = Extras(boundaries=[("root", 0, 1, "Worth trying first")])
    return build_sheet(root, ("mindmap", None), "orchid-light", extras)


def _learning_path() -> dict[str, Any]:
    root = t(
        "Learning path",
        t("Beginner", t("Basics"), t("First small project"), t("Find a community")),
        t("Intermediate", t("Core techniques"), t("Build something real"), t("Get feedback")),
        t("Advanced", t("Specialise"), t("Teach others"), t("Contribute")),
    )
    return build_sheet(root, ("brace", "right"), "grove-light")


def _goals() -> dict[str, Any]:
    def goal(n: int) -> Node:
        return t(
            f"Objective {n}",
            t("Key result", markers=["progress-0"]),
            t("Key result", markers=["progress-0"]),
            t("Key result", markers=["progress-0"]),
        )

    root = t("Quarterly goals", goal(1), goal(2), goal(3))
    return build_sheet(root, ("logic", "right"), "citrus-light")


def _pros_cons() -> dict[str, Any]:
    root = t(
        "Should we…?",
        t("Pros", t("Benefit", markers=["symbol-check"]), t("Benefit", markers=["symbol-check"])),
        t("Cons", t("Drawback", markers=["symbol-cross"]), t("Drawback", markers=["symbol-cross"])),
        t("Unknowns", t("Question", markers=["symbol-question"])),
        t("Verdict", markers=["symbol-exclamation"]),
    )
    return build_sheet(root, ("mindmap", None), "slate-light")


_TEMPLATES = [
    ("swot", "SWOT analysis", "Strategy", "Strengths, weaknesses, opportunities, threats", _swot),
    (
        "project-plan",
        "Project plan",
        "Planning",
        "Phases and milestones with progress",
        _project_plan,
    ),
    (
        "meeting-notes",
        "Meeting notes",
        "Work",
        "Agenda, decisions and action items",
        _meeting_notes,
    ),
    ("study-roadmap", "Study roadmap", "Learning", "An eight-week study plan", _study_roadmap),
    (
        "weekly-planner",
        "Weekly planner",
        "Planning",
        "Focus and tasks for each day",
        _weekly_planner,
    ),
    ("book-summary", "Book summary", "Learning", "Ideas, quotes and takeaways", _book_summary),
    ("decision-tree", "Decision tree", "Strategy", "Options and their outcomes", _decision_tree),
    ("fishbone", "Root cause (fishbone)", "Analysis", "Causes grouped by category", _fishbone),
    ("org-chart", "Org chart", "Work", "Teams and reporting lines", _org_chart),
    ("timeline", "Timeline", "Planning", "Milestones across a year", _timeline),
    ("brainstorm", "Brainstorm", "Creative", "Collect and sort ideas", _brainstorm),
    ("learning-path", "Learning path", "Learning", "From beginner to advanced", _learning_path),
    ("goals", "Quarterly goals", "Planning", "Objectives with key results", _goals),
    ("pros-cons", "Pros and cons", "Strategy", "Weigh up a decision", _pros_cons),
]


# --- Skeletons ------------------------------------------------------------------------------


def _skeleton(structure: str, variant: str | None, mains: int = 4, subs: int = 2) -> dict[str, Any]:
    children = [
        t(f"Main topic {i}", *[t(f"Subtopic {j}") for j in range(1, subs + 1)])
        for i in range(1, mains + 1)
    ]
    return build_sheet(t("Central topic", *children), (structure, variant))


_SKELETONS = [
    ("mindmap", None, "Mind map", "Branches around a central topic"),
    ("logic", "right", "Logic chart", "Branches growing to the right"),
    ("org", "down", "Org chart", "A top-down hierarchy"),
    ("tree", "right", "Tree chart", "An indented tree"),
    ("brace", "right", "Brace map", "Parts of a whole"),
    ("timeline", "horizontal", "Timeline", "Events in order"),
    ("fishbone", "right", "Fishbone", "Causes and effect"),
    ("matrix", None, "Matrix", "Rows and columns"),
    ("treeTable", None, "Tree table", "An outline as a table"),
]


@cache
def builtins() -> tuple[BuiltIn, ...]:
    templates = [_make(f"template:{s}", n, c, d, build()) for s, n, c, d, build in _TEMPLATES]
    skeletons = [
        _make(f"skeleton:{st}", name, SKELETON_CATEGORY, desc, _skeleton(st, variant))
        for st, variant, name, desc in _SKELETONS
    ]
    return (*templates, *skeletons)


def builtin_by_id(template_id: uuid.UUID) -> BuiltIn | None:
    return next((b for b in builtins() if b.id == template_id), None)
