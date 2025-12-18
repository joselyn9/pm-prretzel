"""add actual start date to projects

Revision ID: d8ab7f8532de
Revises: df55dbad00e7
Create Date: 2025-12-13 17:37:53.051994

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'd8ab7f8532de'
down_revision: Union[str, Sequence[str], None] = 'df55dbad00e7'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    pass


def downgrade() -> None:
    """Downgrade schema."""
    pass
