"""clarification unit (measurement questions)

Revision ID: b7c1a9d2e401
Revises: e3d4b21c3063
Create Date: 2026-11-28 23:30:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "b7c1a9d2e401"
down_revision: str | Sequence[str] | None = "e3d4b21c3063"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("clarifications", sa.Column("unit", sa.String(12), nullable=True))


def downgrade() -> None:
    op.drop_column("clarifications", "unit")
