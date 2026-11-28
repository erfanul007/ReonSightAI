"""homeowner follow-ups (Vonage SMS, FR-26)

Revision ID: d9a3b6c7e812
Revises: c4e8f1a2b305
Create Date: 2026-11-29 00:10:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "d9a3b6c7e812"
down_revision: str | Sequence[str] | None = "c4e8f1a2b305"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "followups",
        sa.Column("clarification_ids", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("draft_text", sa.Text(), nullable=False),
        sa.Column("sent_text", sa.Text(), nullable=True),
        sa.Column("state", sa.String(10), nullable=False),
        sa.Column("phone_suffix", sa.String(8), nullable=True),
        sa.Column("provider_message_id", sa.String(80), nullable=True),
        sa.Column("error", sa.Text(), nullable=True),
        sa.Column("invite_id", sa.Uuid(), nullable=True),
        sa.Column("created_by", sa.Uuid(), nullable=False),
        sa.Column("sent_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("site_id", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(["created_by"], ["users.id"]),
        sa.ForeignKeyConstraint(["site_id"], ["sites.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("site_id", "id"),
    )
    op.create_index("ix_followups_site_id", "followups", ["site_id"])


def downgrade() -> None:
    op.drop_index("ix_followups_site_id", table_name="followups")
    op.drop_table("followups")
