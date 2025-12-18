"""document activity_member_assignments manual SQL

Revision ID: fe227975a7e5
Revises: 7b6ef6e006be
Create Date: 2025-12-17 21:09:08.776795

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'fe227975a7e5'
down_revision: Union[str, Sequence[str], None] = '7b6ef6e006be'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    pass


def downgrade() -> None:
    """Downgrade schema."""
    pass
