"""Teams: membership, team maps and folders, and who can open what."""

from collections.abc import AsyncIterator
from typing import Any

import pytest
from httpx import ASGITransport, AsyncClient

from app.main import app
from tests.conftest import register
from tests.test_sheets import _new_map, _with_child


@pytest.fixture
async def other() -> AsyncIterator[AsyncClient]:
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        await register(c, "friend@example.com")
        yield c


@pytest.fixture
async def outsider() -> AsyncIterator[AsyncClient]:
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        await register(c, "stranger@example.com")
        yield c


async def _team(client: AsyncClient, name: str = "Design") -> dict[str, Any]:
    res = await client.post("/api/teams", json={"name": name})
    assert res.status_code == 201, res.text
    return dict(res.json())


async def _add(client: AsyncClient, team_id: str, email: str = "friend@example.com") -> Any:
    res = await client.post(f"/api/teams/{team_id}/members", json={"email": email})
    assert res.status_code == 201, res.text
    return res.json()


async def test_create_list_and_manage_members(auth_client: AsyncClient, other: AsyncClient) -> None:
    team = await _team(auth_client, "  Design  ")
    assert team["name"] == "Design" and team["role"] == "owner" and team["member_count"] == 1
    members = await _add(auth_client, team["id"], "Friend@Example.com")
    assert [(m["email"], m["role"]) for m in members] == [
        ("me@example.com", "owner"),
        ("friend@example.com", "member"),
    ]
    listed = (await other.get("/api/teams")).json()
    assert [(t["name"], t["role"], t["member_count"]) for t in listed] == [("Design", "member", 2)]

    # Members can't rename, add people or delete; owners can.
    assert (await other.patch(f"/api/teams/{team['id']}", json={"name": "X"})).status_code == 403
    res = await other.post(f"/api/teams/{team['id']}/members", json={"email": "me@example.com"})
    assert res.status_code == 403
    assert (await other.delete(f"/api/teams/{team['id']}")).status_code == 403
    renamed = await auth_client.patch(f"/api/teams/{team['id']}", json={"name": "Studio"})
    assert renamed.json()["name"] == "Studio"

    # Unknown emails, duplicates, and the last owner leaving are refused.
    res = await auth_client.post(
        f"/api/teams/{team['id']}/members", json={"email": "nobody@example.com"}
    )
    assert res.status_code == 404 and res.json()["error"]["code"] == "no_account"
    res = await auth_client.post(
        f"/api/teams/{team['id']}/members", json={"email": "friend@example.com"}
    )
    assert res.status_code == 409
    me = members[0]["user_id"]
    friend = members[1]["user_id"]
    res = await auth_client.delete(f"/api/teams/{team['id']}/members/{me}")
    assert res.status_code == 409 and res.json()["error"]["code"] == "last_owner"
    res = await auth_client.patch(f"/api/teams/{team['id']}/members/{me}", json={"role": "member"})
    assert res.status_code == 409

    # Promote the friend; then the first owner may leave.
    await auth_client.patch(f"/api/teams/{team['id']}/members/{friend}", json={"role": "owner"})
    assert (await auth_client.delete(f"/api/teams/{team['id']}/members/{me}")).status_code == 204
    assert (await auth_client.get("/api/teams")).json() == []
    assert (await auth_client.get(f"/api/teams/{team['id']}")).status_code == 404


async def test_team_maps_and_folders(
    auth_client: AsyncClient, other: AsyncClient, outsider: AsyncClient
) -> None:
    team = await _team(auth_client)
    await _add(auth_client, team["id"])
    folder = (
        await other.post("/api/folders", json={"name": "Specs", "team_id": team["id"]})
    ).json()
    assert folder["team_id"] == team["id"]
    # A team folder isn't one of anyone's own folders, and outsiders can't see it.
    assert (await auth_client.get("/api/folders")).json() == []
    assert [
        f["name"] for f in (await auth_client.get(f"/api/folders?team_id={team['id']}")).json()
    ] == ["Specs"]
    assert (await outsider.get(f"/api/folders?team_id={team['id']}")).status_code == 404
    # A personal folder can't hold a team map, nor a team folder a personal one.
    mine = (await auth_client.post("/api/folders", json={"name": "Mine"})).json()
    res = await auth_client.post(
        "/api/maps", json={"title": "X", "team_id": team["id"], "folder_id": mine["id"]}
    )
    assert res.status_code == 404
    res = await auth_client.post("/api/maps", json={"title": "X", "folder_id": folder["id"]})
    assert res.status_code == 404

    created = await auth_client.post(
        "/api/maps", json={"title": "Roadmap", "team_id": team["id"], "folder_id": folder["id"]}
    )
    assert created.status_code == 201, created.text
    road = created.json()
    assert road["team_id"] == team["id"]
    # Listed under the team for every member, not in anyone's own maps.
    listed = (await other.get(f"/api/maps?team_id={team['id']}")).json()
    assert [(m["title"], m["role"], m["owner_name"]) for m in listed] == [
        ("Roadmap", "editor", "Me")
    ]
    assert (await other.get(f"/api/maps?team_id={team['id']}&folder_id={folder['id']}")).json()
    assert (await auth_client.get("/api/maps")).json() == []
    assert (await outsider.get(f"/api/maps?team_id={team['id']}")).status_code == 404

    # Team members edit the map; outsiders can't open it.
    sheet = (await other.get(f"/api/maps/{road['id']}/sheets")).json()[0]
    full = (await other.get(f"/api/sheets/{sheet['id']}")).json()
    res = await other.put(
        f"/api/sheets/{sheet['id']}",
        json={"content": _with_child(full["content"], "Q1"), "revision": full["revision"]},
    )
    assert res.status_code == 200, res.text
    assert (await outsider.get(f"/api/maps/{road['id']}")).status_code == 404
    got = (await other.get(f"/api/maps/{road['id']}")).json()
    assert got["role"] == "editor" and got["folder_id"] == folder["id"]

    # Members rename and refile; only the creator moves it out of the team.
    res = await other.patch(f"/api/maps/{road['id']}", json={"title": "Roadmap 2027"})
    assert res.status_code == 200 and res.json()["role"] == "editor"
    res = await other.patch(f"/api/maps/{road['id']}", json={"team_id": None})
    assert res.status_code == 403
    members = (await other.get(f"/api/maps/{road['id']}/members")).json()
    assert [(m["email"], m["role"], m["via_team"]) for m in members] == [
        ("me@example.com", "owner", False),
        ("friend@example.com", "editor", True),
    ]
    # Search and tasks cover team maps too.
    hits = (await other.get("/api/search?q=Q1")).json()
    assert [h["text"] for h in hits] == ["Q1"]

    moved = await auth_client.patch(f"/api/maps/{road['id']}", json={"team_id": None})
    assert moved.json()["team_id"] is None and moved.json()["folder_id"] is None
    assert [m["title"] for m in (await auth_client.get("/api/maps")).json()] == ["Roadmap 2027"]
    assert (await other.get(f"/api/maps/{road['id']}")).status_code == 404
    # Moving a map into a team you're not in fails.
    res = await outsider.post("/api/maps", json={"title": "Solo"})
    res = await outsider.patch(f"/api/maps/{res.json()['id']}", json={"team_id": team["id"]})
    assert res.status_code == 404


async def test_deleting_a_team_returns_its_maps(
    auth_client: AsyncClient, other: AsyncClient
) -> None:
    team = await _team(auth_client)
    await _add(auth_client, team["id"])
    folder = (
        await auth_client.post("/api/folders", json={"name": "F", "team_id": team["id"]})
    ).json()
    made = (
        await other.post(
            "/api/maps", json={"title": "Theirs", "team_id": team["id"], "folder_id": folder["id"]}
        )
    ).json()
    copy = (await auth_client.post(f"/api/maps/{made['id']}/duplicate")).json()
    assert copy["team_id"] == team["id"]
    assert (await auth_client.delete(f"/api/teams/{team['id']}")).status_code == 204
    theirs = (await other.get("/api/maps")).json()
    assert [(m["title"], m["team_id"], m["folder_id"]) for m in theirs] == [("Theirs", None, None)]
    assert (await auth_client.get(f"/api/maps/{made['id']}")).status_code == 404


async def test_team_templates(
    auth_client: AsyncClient, other: AsyncClient, outsider: AsyncClient
) -> None:
    team = (await auth_client.post("/api/teams", json={"name": "Design"})).json()
    await auth_client.post(f"/api/teams/{team['id']}/members", json={"email": "friend@example.com"})
    map_id, _ = await _new_map(other, "Retro")
    # A member saves their map as a template for the team.
    res = await other.post(
        "/api/templates",
        json={"map_id": map_id, "name": "Retro", "category": "Meetings", "team_id": team["id"]},
    )
    assert res.status_code == 201, res.text
    tpl = res.json()
    assert tpl["team_name"] == "Design" and tpl["can_delete"]

    mine = [t for t in (await auth_client.get("/api/templates")).json() if not t["is_builtin"]]
    assert [(t["name"], t["team_name"], t["can_delete"]) for t in mine] == [
        ("Retro", "Design", True)  # the team's owner may delete it too
    ]
    assert not [t for t in (await outsider.get("/api/templates")).json() if not t["is_builtin"]]
    assert (await outsider.get(f"/api/templates/{tpl['id']}")).status_code == 404

    # Everyone in the team can start a map from it.
    res = await auth_client.post("/api/maps", json={"title": "Our retro", "template_id": tpl["id"]})
    assert res.status_code == 201, res.text
    res = await outsider.post("/api/maps", json={"title": "x", "template_id": tpl["id"]})
    assert res.status_code == 404

    # Not in the team: can't share a template with it.
    theirs, _ = await _new_map(outsider, "Mine")
    res = await outsider.post(
        "/api/templates", json={"map_id": theirs, "name": "X", "team_id": team["id"]}
    )
    assert res.status_code == 404

    # Nobody can make a template from a map they can't open.
    res = await auth_client.post("/api/templates", json={"map_id": theirs, "name": "Y"})
    assert res.status_code == 404
    # The team's owner can delete a member's team template.
    assert (await auth_client.delete(f"/api/templates/{tpl['id']}")).status_code == 204
    assert (await other.get(f"/api/templates/{tpl['id']}")).status_code == 404
