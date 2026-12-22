"""Links between maps: which topics link to a map, and labels used across all maps."""

import uuid
from typing import Any

from fastapi import APIRouter, Query
from pydantic import BaseModel
from sqlalchemy import text

from app.deps import CurrentUser, DbSession
from app.routers.sheets import owned_map
from app.schemas.library import SearchHit

router = APIRouter(tags=["links"])

# Every topic of the user's live maps, one row each: sheet, map and the topic's JSON.
_TOPICS = """
    from sheets s
    join maps m on m.id = s.map_id
    cross join lateral jsonb_each(s.content -> 'topics') as t(topic_id, topic)
    where m.user_id = :user_id and m.deleted_at is null
"""

_HIT_COLUMNS = """
    select m.id as map_id, m.title as map_title, s.id as sheet_id, s.title as sheet_title,
           t.topic_id, coalesce(t.topic ->> 'title', '') as title
"""


class LabelCount(BaseModel):
    label: str
    count: int
    maps: int


def _hits(rows: Any) -> list[SearchHit]:
    return [
        SearchHit(
            map_id=r.map_id,
            map_title=r.map_title,
            sheet_id=r.sheet_id,
            sheet_title=r.sheet_title,
            topic_id=r.topic_id,
            text=(r.title or "(untitled topic)")[:300],
        )
        for r in rows
    ]


@router.get("/maps/{map_id}/backlinks", response_model=list[SearchHit])
async def backlinks(map_id: uuid.UUID, user: CurrentUser, session: DbSession) -> list[SearchHit]:
    """Topics in the user's other maps whose link points at this map."""
    await owned_map(session, map_id, user)
    stmt = text(
        _HIT_COLUMNS
        + _TOPICS
        + """
        and m.id <> :map_id
        and t.topic -> 'hyperlink' ->> 'kind' = 'map'
        and t.topic -> 'hyperlink' ->> 'target' = :target
        order by m.updated_at desc, s.position
        limit 200
        """
    )
    rows = await session.execute(
        stmt, {"user_id": user.id, "map_id": map_id, "target": str(map_id)}
    )
    return _hits(rows)


@router.get("/labels", response_model=list[LabelCount])
async def labels(user: CurrentUser, session: DbSession) -> list[LabelCount]:
    """Every label used in the user's maps, most used first."""
    stmt = text(
        "select label, count(*) as count, count(distinct m.id) as maps"
        + _TOPICS.replace(
            "where",
            "cross join lateral jsonb_array_elements_text(t.topic -> 'labels') label\n where",
            1,
        )
        + " group by label order by count(*) desc, lower(label) limit 500"
    )
    rows = await session.execute(stmt, {"user_id": user.id})
    return [LabelCount(label=r.label, count=r.count, maps=r.maps) for r in rows]


@router.get("/labels/topics", response_model=list[SearchHit])
async def label_topics(
    user: CurrentUser,
    session: DbSession,
    label: str = Query(min_length=1, max_length=200),
) -> list[SearchHit]:
    """Topics carrying a label, across all of the user's maps."""
    stmt = text(
        _HIT_COLUMNS
        + _TOPICS
        + """
        and t.topic -> 'labels' ? :label
        order by m.updated_at desc, s.position
        limit 200
        """
    )
    rows = await session.execute(stmt, {"user_id": user.id, "label": label})
    return _hits(rows)
