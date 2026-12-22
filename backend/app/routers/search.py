"""Full-text search across all of the user's maps (topic titles, labels and notes)."""

from fastapi import APIRouter, Query
from sqlalchemy import func, or_, select

from app.deps import CurrentUser, DbSession
from app.models import Map, MapMember, Sheet, TeamMember, TopicSearch
from app.schemas.library import SearchHit
from app.services.search_index import prefix_tsquery

router = APIRouter(tags=["search"])


@router.get("/search", response_model=list[SearchHit])
async def search(
    user: CurrentUser,
    session: DbSession,
    q: str = Query(min_length=1, max_length=200),
    limit: int = Query(default=20, ge=1, le=100),
) -> list[SearchHit]:
    tsq = prefix_tsquery(q)
    if tsq is None:
        return []
    query = func.to_tsquery("simple", tsq)
    shared = select(MapMember.map_id).where(MapMember.user_id == user.id)
    teams = select(TeamMember.team_id).where(TeamMember.user_id == user.id)
    stmt = (
        select(TopicSearch, Map.title, Sheet.title)
        .join(Map, Map.id == TopicSearch.map_id)
        .join(Sheet, Sheet.id == TopicSearch.sheet_id)
        .where(
            or_(Map.user_id == user.id, Map.id.in_(shared), Map.team_id.in_(teams)),
            Map.deleted_at.is_(None),
        )
        .where(TopicSearch.text.bool_op("@@")(query))
        .order_by(func.ts_rank(TopicSearch.text, query).desc(), Map.updated_at.desc())
        .limit(limit)
    )
    rows = (await session.execute(stmt)).all()
    return [
        SearchHit(
            map_id=hit.map_id,
            map_title=map_title,
            sheet_id=hit.sheet_id,
            sheet_title=sheet_title,
            topic_id=hit.topic_id,
            text=hit.plain_text[:300],
        )
        for hit, map_title, sheet_title in rows
    ]
