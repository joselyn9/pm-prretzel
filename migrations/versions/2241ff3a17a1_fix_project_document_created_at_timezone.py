"""fix_project_document_created_at_timezone

Revision ID: 2241ff3a17a1
Revises: 8c20b05132b2
Create Date: 2025-12-12 18:58:50.962944

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '2241ff3a17a1'
down_revision: Union[str, Sequence[str], None] = '8c20b05132b2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade():
    op.execute("""
        ALTER TABLE project_documents 
        ALTER COLUMN created_at TYPE TIMESTAMP WITH TIME ZONE 
        USING created_at AT TIME ZONE 'UTC'
    """)

def downgrade():
    op.execute("""
        ALTER TABLE project_documents 
        ALTER COLUMN created_at TYPE TIMESTAMP 
    """)