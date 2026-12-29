"""searchable text of attachments

Revision ID: 0010
Revises: 0009
Create Date: 2026-12-29
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0010"
down_revision: str | None = "0009"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "attachment_texts",
        sa.Column(
            "attachment_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("attachments.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("plain_text", sa.Text(), nullable=False),
        sa.Column("text", postgresql.TSVECTOR(), nullable=False),
    )
    op.create_index(
        "ix_attachment_texts_text", "attachment_texts", ["text"], postgresql_using="gin"
    )


def downgrade() -> None:
    op.drop_table("attachment_texts")
