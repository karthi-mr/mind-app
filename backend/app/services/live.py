"""Live editing rooms: who has each map open, where their cursors are, and news of saves.

Rooms live in this process's memory, which is right for the single backend process this
app runs. Several backend processes would need a shared channel (e.g. Postgres NOTIFY).
"""

import hashlib
import logging
import uuid
from dataclasses import dataclass, field
from typing import Any

from fastapi import WebSocket

log = logging.getLogger(__name__)

# Distinct, readable on light and dark canvases.
COLORS = [
    "#e11d48", "#2563eb", "#16a34a", "#d97706", "#9333ea",
    "#0891b2", "#db2777", "#65a30d", "#ea580c", "#4f46e5",
]  # fmt: skip


def color_for(user_id: uuid.UUID) -> str:
    digest = hashlib.sha256(user_id.bytes).digest()
    return COLORS[digest[0] % len(COLORS)]


@dataclass
class Peer:
    client_id: str
    user_id: uuid.UUID
    name: str
    color: str
    role: str
    ws: WebSocket
    state: dict[str, Any] = field(default_factory=dict)

    def public(self) -> dict[str, Any]:
        return {
            "clientId": self.client_id,
            "userId": str(self.user_id),
            "name": self.name,
            "color": self.color,
            "role": self.role,
            **self.state,
        }


class Rooms:
    def __init__(self) -> None:
        self.rooms: dict[uuid.UUID, dict[str, Peer]] = {}

    def peers(self, map_id: uuid.UUID) -> list[Peer]:
        return list(self.rooms.get(map_id, {}).values())

    def join(self, map_id: uuid.UUID, peer: Peer) -> None:
        self.rooms.setdefault(map_id, {})[peer.client_id] = peer

    def leave(self, map_id: uuid.UUID, client_id: str) -> None:
        room = self.rooms.get(map_id)
        if room is None:
            return
        room.pop(client_id, None)
        if not room:
            self.rooms.pop(map_id, None)

    def has_client(self, map_id: uuid.UUID, client_id: str | None) -> bool:
        return bool(client_id) and client_id in self.rooms.get(map_id, {})

    async def broadcast(
        self, map_id: uuid.UUID, message: dict[str, Any], exclude: str | None = None
    ) -> None:
        for peer in self.peers(map_id):
            if peer.client_id == exclude:
                continue
            try:
                await peer.ws.send_json(message)
            except Exception:  # a closed socket: its own handler cleans up
                log.debug("live: dropping message to %s", peer.client_id)

    async def kick(self, map_id: uuid.UUID, user_id: uuid.UUID, reason: str) -> None:
        """Close the connections of someone who lost access to the map."""
        for peer in self.peers(map_id):
            if peer.user_id == user_id:
                try:
                    await peer.ws.send_json({"type": "removed", "reason": reason})
                    await peer.ws.close(code=4403)
                except Exception:
                    log.debug("live: %s already gone", peer.client_id)


rooms = Rooms()
