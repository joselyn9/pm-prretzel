"""add activity member assignments

Revision ID: 7b6ef6e006be
Revises: d8ab7f8532de
Create Date: 2025-12-17 20:45:29.760649

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '7b6ef6e006be'
down_revision = "d8ab7f8532de"
branch_labels = None
depends_on = None


def upgrade():
    # 1) Create table
    op.create_table(
        "activity_member_assignments",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("project_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("activity_id", postgresql.UUID(as_uuid=True), nullable=False),

        # IMPORTANT: your DB table is `project_members`, so reference that.
        # This is the member row (membership) id.
        sa.Column("project_member_id", sa.Integer(), nullable=False),

        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),

        sa.PrimaryKeyConstraint("id"),

        sa.ForeignKeyConstraint(
            ["project_id"],
            ["projects.id"],
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["activity_id"],
            ["activities.id"],
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["project_member_id"],
            ["project_members.id"],
            ondelete="CASCADE",
        ),

        sa.UniqueConstraint(
            "activity_id",
            "project_member_id",
            name="uq_activity_member_assignment",
        ),
    )

    # 2) Indexes
    op.create_index(
        "ix_activity_assignments_activity_id",
        "activity_member_assignments",
        ["activity_id"],
    )
    op.create_index(
        "ix_activity_assignments_project_id",
        "activity_member_assignments",
        ["project_id"],
    )
    op.create_index(
        "ix_activity_assignments_project_member_id",
        "activity_member_assignments",
        ["project_member_id"],
    )


def downgrade():
    op.drop_index(
        "ix_activity_assignments_project_member_id",
        table_name="activity_member_assignments",
    )
    op.drop_index(
        "ix_activity_assignments_project_id",
        table_name="activity_member_assignments",
    )
    op.drop_index(
        "ix_activity_assignments_activity_id",
        table_name="activity_member_assignments",
    )
    op.drop_table("activity_member_assignments")
