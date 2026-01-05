"""create recent_activity_items view

Revision ID: 182071bd7202
Revises: 2bd8060158d2
Create Date: 2026-01-04 23:07:44.277231

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '182071bd7202'
down_revision: Union[str, Sequence[str], None] = '2bd8060158d2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    pass


def downgrade() -> None:
    """Downgrade schema."""
    pass
