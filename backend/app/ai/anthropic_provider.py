"""Claude, through the official Anthropic SDK."""

import logging
from collections.abc import AsyncIterator

import anthropic

from app.ai.base import AIError, AIRefusalError
from app.config import Effort

log = logging.getLogger(__name__)

DEFAULT_AI_MODEL = "claude-opus-5-5"
# Server-side fallback: if the model declines for policy reasons, the API retries on the
# model Anthropic recommends for that case, inside the same request.
FALLBACK_BETA = "server-side-fallback-2026-07-01"
MAX_TOKENS = 64000


class AnthropicProvider:
    name = "anthropic"

    def __init__(self, api_key: str, model: str | None, effort: Effort) -> None:
        self.model = model or DEFAULT_AI_MODEL
        self.effort = effort
        self._client = anthropic.AsyncAnthropic(api_key=api_key)

    async def stream(self, *, system: str, prompt: str) -> AsyncIterator[str]:
        try:
            async with self._client.beta.messages.stream(
                model=self.model,
                max_tokens=MAX_TOKENS,
                system=system,
                messages=[{"role": "user", "content": prompt}],
                output_config={"effort": self.effort},
                betas=[FALLBACK_BETA],
                fallbacks="default",
            ) as stream:
                async for text in stream.text_stream:
                    yield text
                final = await stream.get_final_message()
        except anthropic.AuthenticationError as exc:
            log.warning("AI request rejected: invalid API key (%s)", exc.status_code)
            raise AIError("The AI key isn't valid. Check AI_API_KEY in .env.") from exc
        except anthropic.PermissionDeniedError as exc:
            raise AIError("The AI key isn't allowed to use this model.") from exc
        except anthropic.NotFoundError as exc:
            raise AIError(f"The AI model '{self.model}' wasn't found. Check AI_MODEL.") from exc
        except anthropic.RateLimitError as exc:
            raise AIError("The AI service is busy. Try again in a minute.") from exc
        except anthropic.BadRequestError as exc:
            log.warning("AI request rejected: %s", exc.message)
            raise AIError("The AI service rejected the request.") from exc
        except anthropic.APIStatusError as exc:
            log.warning("AI service error %s", exc.status_code)
            raise AIError("The AI service had a problem. Try again later.") from exc
        except anthropic.APIConnectionError as exc:
            raise AIError("Couldn't reach the AI service.") from exc
        if final.stop_reason == "refusal":
            raise AIRefusalError("The AI declined this request.")
