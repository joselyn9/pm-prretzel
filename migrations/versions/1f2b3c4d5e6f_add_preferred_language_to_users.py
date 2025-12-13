"""Add preferred_language to users

Revision ID: 1f2b3c4d5e6f
Revises: d3c4565aedbf
Create Date: 2025-12-10 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "1f2b3c4d5e6f"
down_revision: Union[str, Sequence[str], None] = "d3c4565aedbf"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column(
        "users",
        sa.Column(
            "preferred_language",
            sa.String(length=8),
            nullable=False,
            server_default="en",
        ),
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column("users", "preferred_language")
