"""Full-text search across all of the user's maps: topic titles, labels and notes, and the
words inside attached files."""

from fastapi import APIRouter, Query
from sqlalchemy import func, or_, select, text

from app.deps import CurrentUser, DbSession
from app.models import Map, MapMember, Sheet, TeamMember, TopicSearch
from app.schemas.library import SearchHit
from app.services.access import CAN_OPEN_SQL
from app.services.search_index import prefix_tsquery

router = APIRouter(tags=["search"])

MAX_FILE_HITS = 10

# Files are found through the topic they hang on, so one that was removed from its topic (but
# is still kept for undo) doesn't show up.
_FILES_SQL = text(
    """
    with found as materialized (
        select a.id, a.map_id, a.filename, at.plain_text, m.title as map_title,
               ts_rank(at.text, to_tsquery('simple', :tsq)) as rank
        from attachment_texts at
        join attachments a on a.id = at.attachment_id
        join maps m on m.id = a.map_id
        where at.text @@ to_tsquery('simple', :tsq) and m.deleted_at is null
          and """
    + CAN_OPEN_SQL
    + """
    )
    select f.map_id, f.map_title, f.filename, s.id as sheet_id, s.title as sheet_title,
           t.topic_id,
           ts_headline('simple', f.plain_text, to_tsquery('simple', :tsq),
                       'StartSel="", StopSel="", MaxWords=30, MinWords=12') as snippet
    from found f
    join sheets s on s.map_id = f.map_id
    cross join lateral jsonb_each(s.content -> 'topics') as t(topic_id, topic)
    where t.topic -> 'attachments' @> to_jsonb(f.id::text)
    order by f.rank desc, f.filename, s.position, t.topic_id
    limit :limit
    """
)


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
    hits = [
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
    files = await session.execute(
        _FILES_SQL, {"tsq": tsq, "user_id": user.id, "limit": min(limit, MAX_FILE_HITS)}
    )
    hits += [
        SearchHit(
            map_id=r.map_id,
            map_title=r.map_title,
            sheet_id=r.sheet_id,
            sheet_title=r.sheet_title,
            topic_id=r.topic_id,
            text=r.snippet[:300],
            file=r.filename,
        )
        for r in files
    ]
    return hits
