"""add actual dates to projects

Revision ID: df55dbad00e7
Revises: 6b3e4ff4c9af
Create Date: 2025-12-13 14:01:16.954271

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'df55dbad00e7'
down_revision: Union[str, Sequence[str], None] = '6b3e4ff4c9af'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
   op.add_column("projects", sa.Column("start_date", sa.Date(), nullable=True))

   op.create_index("ix_projects_start_date", "projects", ["start_date"])


def downgrade() -> None:
    op.drop_index("ix_projects_start_date", table_name="projects")

    op.drop_column("projects", "start_date")
