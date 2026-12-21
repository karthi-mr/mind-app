from collections.abc import Iterator
from pathlib import Path

import pytest
from httpx import AsyncClient, Response

from app.main import app
from app.services.files import check_upload, safe_filename
from app.storage import LocalStorage, get_storage
from tests.conftest import register

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
PDF = b"%PDF-1.7\n" + b"x" * 64


@pytest.fixture(autouse=True)
def _tmp_storage(tmp_path: Path) -> Iterator[Path]:
    app.dependency_overrides[get_storage] = lambda: LocalStorage(str(tmp_path))
    yield tmp_path
    app.dependency_overrides.pop(get_storage, None)


def _stored_files(root: Path) -> list[Path]:
    return [p for p in root.rglob("*") if p.is_file()]


async def _new_map(client: AsyncClient) -> str:
    return str((await client.post("/api/maps", json={"title": "Files"})).json()["id"])


async def _upload(
    client: AsyncClient, map_id: str, name: str, data: bytes, mime: str = "application/octet-stream"
) -> Response:
    return await client.post(f"/api/maps/{map_id}/attachments", files={"file": (name, data, mime)})


async def test_upload_list_download_delete(auth_client: AsyncClient, _tmp_storage: Path) -> None:
    map_id = await _new_map(auth_client)
    res = await _upload(auth_client, map_id, "diagram.png", PNG, "image/png")
    assert res.status_code == 201, res.text
    body = res.json()
    assert body["mime"] == "image/png" and body["size"] == len(PNG)
    assert body["url"] == f"/api/attachments/{body['id']}"

    listed = (await auth_client.get(f"/api/maps/{map_id}/attachments")).json()
    assert [a["filename"] for a in listed] == ["diagram.png"]

    got = await auth_client.get(body["url"])
    assert got.status_code == 200 and got.content == PNG
    assert got.headers["content-type"] == "image/png"
    assert got.headers["content-disposition"].startswith("inline")
    assert got.headers["x-content-type-options"] == "nosniff"
    forced = await auth_client.get(body["url"], params={"download": "true"})
    assert forced.headers["content-disposition"].startswith("attachment")

    assert (await auth_client.delete(body["url"])).status_code == 204
    assert (await auth_client.get(body["url"])).status_code == 404
    assert _stored_files(_tmp_storage) == []


async def test_non_images_download_as_attachments(auth_client: AsyncClient) -> None:
    map_id = await _new_map(auth_client)
    body = (await _upload(auth_client, map_id, "spec.pdf", PDF)).json()
    got = await auth_client.get(body["url"])
    assert got.headers["content-type"] == "application/pdf"
    assert got.headers["content-disposition"].startswith("attachment")


@pytest.mark.parametrize(
    ("name", "data"),
    [
        ("evil.html", b"<script>alert(1)</script>"),
        ("evil.svg", b"<svg onload=alert(1)>"),
        ("run.exe", b"MZ\x90\x00"),
        ("fake.png", b"<html>not a png</html>"),
        ("fake.pdf", b"hello"),
        ("binary.txt", b"\x00\x01\x02\x03"),
        ("empty.png", b""),
    ],
)
async def test_rejects_disallowed_or_mismatched_files(
    auth_client: AsyncClient, name: str, data: bytes
) -> None:
    map_id = await _new_map(auth_client)
    res = await _upload(auth_client, map_id, name, data)
    assert res.status_code == 415, res.text
    assert res.json()["error"]["code"] == "unsupported_file"


async def test_rejects_files_over_the_limit(
    auth_client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.config import get_settings

    monkeypatch.setattr(get_settings(), "max_upload_mb", 1)
    map_id = await _new_map(auth_client)
    res = await _upload(auth_client, map_id, "big.png", PNG + b"\x00" * (1024 * 1024))
    assert res.status_code == 413
    assert res.json()["error"]["code"] == "payload_too_large"


async def test_attachments_are_owner_only(client: AsyncClient) -> None:
    await register(client, "owner@example.com")
    map_id = await _new_map(client)
    url = (await _upload(client, map_id, "a.png", PNG)).json()["url"]

    await register(client, "other@example.com")  # now signed in as someone else
    assert (await client.get(url)).status_code == 404
    assert (await client.delete(url)).status_code == 404
    assert (await _upload(client, map_id, "b.png", PNG)).status_code == 404
    assert (await client.get(f"/api/maps/{map_id}/attachments")).status_code == 404

    client.cookies.clear()
    assert (await client.get(url)).status_code == 401


def test_check_upload_and_filenames() -> None:
    assert check_upload("photo.JPG", b"\xff\xd8\xff\xe0data").mime == "image/jpeg"
    assert check_upload("a.webp", b"RIFF\x00\x00\x00\x00WEBPVP8 ").mime == "image/webp"
    assert check_upload("notes.md", "# Héllo".encode()).mime == "text/markdown"
    assert check_upload("doc.docx", b"PK\x03\x04rest").mime is not None
    assert check_upload("doc.docx", b"not a zip").mime is None
    assert safe_filename("../../etc/passwd") == "passwd"
    assert safe_filename("C:\\Users\\me\\report <final>.pdf") == "report _final_.pdf"
    assert safe_filename("...") == "file"
