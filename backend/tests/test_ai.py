"""Phase 9: AI assist endpoints, with a fake provider standing in for the model."""

import json
from collections.abc import AsyncIterator, Iterator
from typing import Any

import pytest
from httpx import AsyncClient

from app.ai.base import AIError, AIRefusalError
from app.config import get_settings
from app.main import app
from app.routers import ai as ai_router
from tests.conftest import register


class FakeProvider:
    name = "fake"
    model = "fake-model"

    def __init__(self, chunks: list[str], error: AIError | None = None) -> None:
        self.chunks = chunks
        self.error = error
        self.calls: list[dict[str, str]] = []

    async def stream(self, *, system: str, prompt: str) -> AsyncIterator[str]:
        self.calls.append({"system": system, "prompt": prompt})
        for chunk in self.chunks:
            yield chunk
        if self.error:
            raise self.error


@pytest.fixture(autouse=True)
def _reset() -> Iterator[None]:
    ai_router.ai_limiter.reset()
    yield
    app.dependency_overrides.pop(ai_router.get_ai_provider, None)


def use(provider: FakeProvider | None) -> FakeProvider | None:
    app.dependency_overrides[ai_router.get_ai_provider] = lambda: provider
    return provider


def events(body: str) -> list[dict[str, Any]]:
    out = []
    for block in body.split("\n\n"):
        if block.startswith("data: "):
            out.append(json.loads(block[len("data: ") :]))
    return out


def joined(evts: list[dict[str, Any]]) -> str:
    return "".join(e["text"] for e in evts if e["type"] == "text")


async def test_status_off_without_a_key(client: AsyncClient) -> None:
    await register(client)
    use(None)
    assert (await client.get("/api/ai/status")).json() == {
        "enabled": False,
        "provider": None,
        "model": None,
    }
    res = await client.post("/api/ai/generate", json={"prompt": "Trip to Japan"})
    assert res.status_code == 404
    assert res.json()["error"]["code"] == "ai_disabled"


async def test_real_provider_is_off_when_key_blank(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(get_settings(), "ai_api_key", "   ")
    assert ai_router.get_ai_provider() is None
    monkeypatch.setattr(get_settings(), "ai_api_key", None)
    assert ai_router.get_ai_provider() is None


async def test_status_on_and_requires_sign_in(client: AsyncClient) -> None:
    use(FakeProvider([]))
    assert (await client.get("/api/ai/status")).status_code == 401
    await register(client)
    assert (await client.get("/api/ai/status")).json() == {
        "enabled": True,
        "provider": "fake",
        "model": "fake-model",
    }


async def test_generate_streams_events(client: AsyncClient) -> None:
    await register(client)
    fake = use(FakeProvider(["- Food\n", "  - Ramen\n", "- Places"]))
    assert fake
    res = await client.post("/api/ai/generate", json={"prompt": "Trip to Japan"})
    assert res.status_code == 200
    assert res.headers["content-type"].startswith("text/event-stream")
    evts = events(res.text)
    assert joined(evts) == "- Food\n  - Ramen\n- Places"
    assert evts[-1] == {"type": "done"}
    assert "<request>\nTrip to Japan\n</request>" in fake.calls[0]["prompt"]
    assert "'- '" in fake.calls[0]["system"]


async def test_expand_summarise_and_convert_prompts(client: AsyncClient) -> None:
    await register(client)
    fake = use(FakeProvider(["ok"]))
    assert fake
    res = await client.post(
        "/api/ai/expand",
        json={"path": ["Trip", "Food"], "existing": ["Ramen"], "count": 3},
    )
    assert res.status_code == 200 and events(res.text)[-1]["type"] == "done"
    assert "exactly 3 new subtopics" in fake.calls[-1]["prompt"]
    assert "<topic>Trip > Food</topic>" in fake.calls[-1]["prompt"]
    assert "- Ramen" in fake.calls[-1]["prompt"]

    res = await client.post(
        "/api/ai/summarise", json={"path": ["Trip"], "outline": "Food\n\tRamen"}
    )
    assert res.status_code == 200
    assert "'- '" not in fake.calls[-1]["system"]  # prose, not an outline
    assert "Food\n\tRamen" in fake.calls[-1]["prompt"]

    res = await client.post("/api/ai/convert", json={"text": "We need tickets and a hotel."})
    assert res.status_code == 200
    assert "<text>\nWe need tickets and a hotel.\n</text>" in fake.calls[-1]["prompt"]


async def test_errors_and_refusals_end_the_stream_with_a_message(client: AsyncClient) -> None:
    await register(client)
    use(FakeProvider(["- Partial\n"], AIRefusalError("The AI declined this request.")))
    evts = events((await client.post("/api/ai/generate", json={"prompt": "x"})).text)
    assert evts[0] == {"type": "text", "text": "- Partial\n"}
    assert evts[-1] == {"type": "error", "message": "The AI declined this request."}

    use(FakeProvider([], AIError("Couldn't reach the AI service.")))
    evts = events((await client.post("/api/ai/generate", json={"prompt": "x"})).text)
    assert evts == [{"type": "error", "message": "Couldn't reach the AI service."}]


async def test_unexpected_failures_are_not_leaked(client: AsyncClient) -> None:
    await register(client)

    class Broken(FakeProvider):
        async def stream(self, *, system: str, prompt: str) -> AsyncIterator[str]:
            yield "- A\n"
            raise RuntimeError("secret internals")

    use(Broken([]))
    evts = events((await client.post("/api/ai/generate", json={"prompt": "x"})).text)
    assert evts[-1] == {"type": "error", "message": "The AI request failed."}
    assert "secret" not in json.dumps(evts)


async def test_long_replies_are_cut_off(client: AsyncClient) -> None:
    await register(client)
    use(FakeProvider(["x" * 40_000, "y" * 40_000, "z" * 10]))
    evts = events((await client.post("/api/ai/generate", json={"prompt": "x"})).text)
    assert len(joined(evts)) == ai_router.MAX_REPLY_CHARS
    assert evts[-1] == {"type": "done"}


async def test_validation(client: AsyncClient) -> None:
    await register(client)
    use(FakeProvider([]))
    assert (await client.post("/api/ai/generate", json={"prompt": ""})).status_code == 422
    assert (await client.post("/api/ai/generate", json={"prompt": "x" * 2001})).status_code == 422
    assert (
        await client.post("/api/ai/expand", json={"path": ["A"], "count": 99})
    ).status_code == 422
    assert (await client.post("/api/ai/expand", json={"path": []})).status_code == 422
    assert (await client.post("/api/ai/convert", json={"text": ""})).status_code == 422
    assert (
        await client.post("/api/ai/summarise", json={"path": ["A"], "outline": ""})
    ).status_code == 422


async def test_requests_are_rate_limited_per_user(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(get_settings(), "ai_rate_limit_per_minute", 2)
    await register(client)
    use(FakeProvider(["- A"]))
    codes = [
        (await client.post("/api/ai/generate", json={"prompt": "x"})).status_code for _ in range(3)
    ]
    assert codes == [200, 200, 429]
    await register(client, "other@example.com")
    assert (await client.post("/api/ai/generate", json={"prompt": "x"})).status_code == 200


async def test_ai_endpoints_require_sign_in(client: AsyncClient) -> None:
    use(FakeProvider([]))
    for path, body in [
        ("/api/ai/generate", {"prompt": "x"}),
        ("/api/ai/expand", {"path": ["A"]}),
        ("/api/ai/summarise", {"path": ["A"], "outline": "B"}),
        ("/api/ai/convert", {"text": "x"}),
    ]:
        assert (await client.post(path, json=body)).status_code == 401
