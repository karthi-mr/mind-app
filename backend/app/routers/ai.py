"""AI assist: generate, expand, summarise and convert, streamed as server-sent events.

Every event is one `data:` line of JSON:
  {"type": "text", "text": "..."}   a piece of the reply, in order
  {"type": "done"}                  the reply is complete
  {"type": "error", "message": ""}  the reply stopped; the message can be shown to the user
The endpoints exist only when AI_API_KEY is set; GET /api/ai/status says whether it is.
"""

import json
import logging
from collections.abc import AsyncIterator
from functools import lru_cache
from typing import Annotated, Any

from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse

from app.ai import prompts
from app.ai.anthropic_provider import DEFAULT_AI_MODEL, AnthropicProvider
from app.ai.base import AIError, AIProvider
from app.config import Effort, get_settings
from app.deps import CurrentUser
from app.errors import ApiError
from app.schemas.ai import AIStatus, ConvertIn, ExpandIn, GenerateIn, SummariseIn
from app.services.rate_limit import SlidingWindowLimiter

log = logging.getLogger(__name__)

router = APIRouter(prefix="/ai", tags=["ai"])

ai_limiter = SlidingWindowLimiter()
# A runaway reply is cut off here; mind map outlines and notes are far shorter.
MAX_REPLY_CHARS = 60_000


@lru_cache
def _provider(api_key: str, model: str | None, effort: Effort) -> AnthropicProvider:
    return AnthropicProvider(api_key, model, effort)


def get_ai_provider() -> AIProvider | None:
    settings = get_settings()
    if not settings.ai_enabled or settings.ai_api_key is None:
        return None
    return _provider(settings.ai_api_key.strip(), settings.ai_model, settings.ai_effort)


Provider = Annotated[AIProvider | None, Depends(get_ai_provider)]


@router.get("/status", response_model=AIStatus)
async def status(_: CurrentUser, provider: Provider) -> AIStatus:
    if provider is None:
        return AIStatus(enabled=False, provider=None, model=None)
    model = getattr(provider, "model", None) or get_settings().ai_model or DEFAULT_AI_MODEL
    return AIStatus(enabled=True, provider=provider.name, model=model)


def _event(payload: dict[str, Any]) -> str:
    return f"data: {json.dumps(payload, ensure_ascii=False)}\n\n"


def _stream(provider: AIProvider | None, user_id: str, prompt: prompts.Prompt) -> StreamingResponse:
    if provider is None:
        raise ApiError(404, "ai_disabled", "AI assist isn't turned on for this server")
    if not ai_limiter.hit(user_id, get_settings().ai_rate_limit_per_minute):
        raise ApiError(429, "rate_limited", "Too many AI requests. Try again in a minute.")

    async def events() -> AsyncIterator[str]:
        sent = 0
        try:
            async for text in provider.stream(system=prompt.system, prompt=prompt.prompt):
                if not text:
                    continue
                text = text[: MAX_REPLY_CHARS - sent]
                sent += len(text)
                yield _event({"type": "text", "text": text})
                if sent >= MAX_REPLY_CHARS:
                    break
        except AIError as exc:
            yield _event({"type": "error", "message": str(exc)})
            return
        except Exception:
            log.exception("AI stream failed")
            yield _event({"type": "error", "message": "The AI request failed."})
            return
        yield _event({"type": "done"})

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.post("/generate")
async def generate(body: GenerateIn, user: CurrentUser, provider: Provider) -> StreamingResponse:
    return _stream(provider, str(user.id), prompts.generate(body.prompt))


@router.post("/expand")
async def expand(body: ExpandIn, user: CurrentUser, provider: Provider) -> StreamingResponse:
    return _stream(provider, str(user.id), prompts.expand(body.path, body.existing, body.count))


@router.post("/summarise")
async def summarise(body: SummariseIn, user: CurrentUser, provider: Provider) -> StreamingResponse:
    return _stream(provider, str(user.id), prompts.summarise(body.path, body.outline))


@router.post("/convert")
async def convert(body: ConvertIn, user: CurrentUser, provider: Provider) -> StreamingResponse:
    return _stream(provider, str(user.id), prompts.convert(body.text))
