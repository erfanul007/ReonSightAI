"""external references (Tavily, FR-12)

Revision ID: c4e8f1a2b305
Revises: b7c1a9d2e401
Create Date: 2026-11-28 23:50:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "c4e8f1a2b305"
down_revision: str | Sequence[str] | None = "b7c1a9d2e401"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "external_references",
        sa.Column("query", sa.String(300), nullable=False),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("url", sa.Text(), nullable=False),
        sa.Column("snippet", sa.Text(), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("site_id", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(["site_id"], ["sites.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("site_id", "id"),
        sa.UniqueConstraint("site_id", "query", "url"),
    )
    op.create_index("ix_external_references_site_id", "external_references", ["site_id"])


def downgrade() -> None:
    op.drop_index("ix_external_references_site_id", table_name="external_references")
    op.drop_table("external_references")
