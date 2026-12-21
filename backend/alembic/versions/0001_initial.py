"""initial schema

Revision ID: 0001
Revises:
Create Date: 2026-12-21
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql as pg

from alembic import op

revision: str = "0001"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _id() -> sa.Column[object]:
    return sa.Column("id", pg.UUID(as_uuid=True), primary_key=True)


def _ts(name: str, nullable: bool = False, default: bool = True) -> sa.Column[object]:
    return sa.Column(
        name,
        sa.DateTime(timezone=True),
        nullable=nullable,
        server_default=sa.func.now() if default else None,
    )


def upgrade() -> None:
    op.create_table(
        "users",
        _id(),
        sa.Column("email", sa.String(320), nullable=False, unique=True),
        sa.Column("password_hash", sa.String(255), nullable=False),
        sa.Column("display_name", sa.String(120), nullable=False),
        _ts("created_at"),
    )
    op.create_table(
        "folders",
        _id(),
        sa.Column(
            "user_id",
            pg.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
            index=True,
        ),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column(
            "parent_id",
            pg.UUID(as_uuid=True),
            sa.ForeignKey("folders.id", ondelete="CASCADE"),
            nullable=True,
        ),
        _ts("created_at"),
    )
    op.create_table(
        "maps",
        _id(),
        sa.Column(
            "user_id",
            pg.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
            index=True,
        ),
        sa.Column(
            "folder_id",
            pg.UUID(as_uuid=True),
            sa.ForeignKey("folders.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("title", sa.String(300), nullable=False),
        sa.Column("thumbnail_path", sa.String(500), nullable=True),
        sa.Column("is_starred", sa.Boolean, nullable=False, server_default=sa.false()),
        sa.Column("is_template", sa.Boolean, nullable=False, server_default=sa.false()),
        _ts("archived_at", nullable=True, default=False),
        _ts("deleted_at", nullable=True, default=False),
        _ts("created_at"),
        _ts("updated_at"),
        sa.Column("revision", sa.Integer, nullable=False, server_default="1"),
    )
    op.create_table(
        "sheets",
        _id(),
        sa.Column(
            "map_id",
            pg.UUID(as_uuid=True),
            sa.ForeignKey("maps.id", ondelete="CASCADE"),
            nullable=False,
            index=True,
        ),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("position", sa.Integer, nullable=False, server_default="0"),
        sa.Column("content", pg.JSONB, nullable=False),
        _ts("updated_at"),
    )
    op.create_table(
        "map_versions",
        _id(),
        sa.Column(
            "map_id",
            pg.UUID(as_uuid=True),
            sa.ForeignKey("maps.id", ondelete="CASCADE"),
            nullable=False,
            index=True,
        ),
        _ts("created_at"),
        sa.Column("label", sa.String(200), nullable=True),
        sa.Column("snapshot", pg.JSONB, nullable=False),
        sa.Column("is_auto", sa.Boolean, nullable=False, server_default=sa.false()),
    )
    op.create_table(
        "attachments",
        _id(),
        sa.Column(
            "user_id",
            pg.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
            index=True,
        ),
        sa.Column(
            "map_id",
            pg.UUID(as_uuid=True),
            sa.ForeignKey("maps.id", ondelete="CASCADE"),
            nullable=False,
            index=True,
        ),
        sa.Column("filename", sa.String(300), nullable=False),
        sa.Column("mime", sa.String(200), nullable=False),
        sa.Column("size", sa.BigInteger, nullable=False),
        sa.Column("storage_key", sa.String(500), nullable=False),
        _ts("created_at"),
    )
    op.create_table(
        "share_links",
        _id(),
        sa.Column(
            "map_id",
            pg.UUID(as_uuid=True),
            sa.ForeignKey("maps.id", ondelete="CASCADE"),
            nullable=False,
            index=True,
        ),
        sa.Column("token", sa.String(64), nullable=False, unique=True),
        sa.Column("password_hash", sa.String(255), nullable=True),
        _ts("expires_at", nullable=True, default=False),
        _ts("revoked_at", nullable=True, default=False),
        _ts("created_at"),
    )
    op.create_table(
        "templates",
        _id(),
        sa.Column(
            "owner_id",
            pg.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=True,
            index=True,
        ),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("category", sa.String(100), nullable=False),
        sa.Column("preview_path", sa.String(500), nullable=True),
        sa.Column("content", pg.JSONB, nullable=False),
    )
    op.create_table(
        "topic_search",
        sa.Column(
            "map_id",
            pg.UUID(as_uuid=True),
            sa.ForeignKey("maps.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column(
            "sheet_id",
            pg.UUID(as_uuid=True),
            sa.ForeignKey("sheets.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("topic_id", sa.String(64), primary_key=True),
        sa.Column("plain_text", sa.Text, nullable=False, server_default=""),
        sa.Column("text", pg.TSVECTOR, nullable=False),
    )
    op.create_index("ix_topic_search_text", "topic_search", ["text"], postgresql_using="gin")
    op.create_index("ix_users_email_lower", "users", [sa.text("lower(email)")], unique=True)


def downgrade() -> None:
    op.drop_index("ix_users_email_lower", table_name="users")
    op.drop_index("ix_topic_search_text", table_name="topic_search")
    for table in (
        "topic_search",
        "templates",
        "share_links",
        "attachments",
        "map_versions",
        "sheets",
        "maps",
        "folders",
        "users",
    ):
        op.drop_table(table)
