"""two-step sign-in

Revision ID: 0008
Revises: 0007
Create Date: 2026-12-22
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0008"
down_revision: str | None = "0007"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("users", sa.Column("totp_secret", sa.String(64), nullable=True))
    op.add_column("users", sa.Column("totp_enabled_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column(
        "users", sa.Column("totp_last_step", sa.BigInteger(), nullable=False, server_default="0")
    )
    op.add_column(
        "users",
        sa.Column(
            "recovery_codes",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'[]'::jsonb"),
        ),
    )


def downgrade() -> None:
    for column in ("recovery_codes", "totp_last_step", "totp_enabled_at", "totp_secret"):
        op.drop_column("users", column)
