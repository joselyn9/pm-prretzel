"""fix_project_documents_schema

Revision ID: 6b3e4ff4c9af
Revises: 2241ff3a17a1
Create Date: 2025-12-12 19:38:31.708559

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '6b3e4ff4c9af'
down_revision: Union[str, Sequence[str], None] = '2241ff3a17a1'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    pass


def downgrade() -> None:
    """Downgrade schema."""
    pass
