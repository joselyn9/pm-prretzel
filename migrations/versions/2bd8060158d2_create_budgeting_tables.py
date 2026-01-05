"""create budgeting tables

Revision ID: 2bd8060158d2
Revises: fe227975a7e5
Create Date: 2025-12-19 16:59:50.257454

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = "2bd8060158d2"
down_revision: Union[str, Sequence[str], None] = "fe227975a7e5"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # --- 1) Ensure enum type exists (idempotent) ---
    # We create the enum via DO $$ ... $$ so it won't error if it already exists.
    op.execute(
        """
        DO $$
        BEGIN
            CREATE TYPE budget_template_type_enum AS ENUM ('COMPREHENSIVE', 'STANDARD', 'BASIC');
        EXCEPTION
            WHEN duplicate_object THEN NULL;
        END
        $$;
        """
    )

    # IMPORTANT:
    # SQLAlchemy will try to CREATE TYPE again when creating a table column with sa.Enum(...)
    # unless we tell it not to. Use postgresql.ENUM(create_type=False).
    budget_template_type_enum = postgresql.ENUM(
        "COMPREHENSIVE",
        "STANDARD",
        "BASIC",
        name="budget_template_type_enum",
        create_type=False,  # ✅ prevents duplicate CREATE TYPE
    )

    # --- 2) Create budget_templates table ---
    op.create_table(
        "budget_templates",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("name", sa.String(length=100), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("template_type", budget_template_type_enum, nullable=False),
        sa.Column("fields_config", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=True),
        sa.PrimaryKeyConstraint("id"),
    )

    # --- 3) Create project_budgets table ---
    op.create_table(
        "project_budgets",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("project_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("template_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("budget_name", sa.String(length=200), nullable=True),
        sa.Column("total_budget", sa.Numeric(precision=15, scale=2), server_default=sa.text("0"), nullable=True),
        sa.Column("contingency_percentage", sa.Numeric(precision=5, scale=2), server_default=sa.text("0"), nullable=True),
        sa.Column("is_locked", sa.Boolean(), server_default=sa.text("false"), nullable=True),
        sa.Column("created_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=True),
        sa.ForeignKeyConstraint(["created_by"], ["users.id"]),
        sa.ForeignKeyConstraint(["project_id"], ["projects.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["template_id"], ["budget_templates.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("project_id"),
    )
    op.create_index("idx_project_budgets_project", "project_budgets", ["project_id"], unique=False)
    op.create_index("idx_project_budgets_template", "project_budgets", ["template_id"], unique=False)

    # --- 4) Create budget_items table ---
    op.create_table(
        "budget_items",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("project_budget_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("project_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("phase", sa.String(length=100), nullable=True),
        sa.Column("category", sa.String(length=100), nullable=True),
        sa.Column("cost_code", sa.String(length=50), nullable=True),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("quantity", sa.Numeric(precision=15, scale=4), nullable=True),
        sa.Column("unit_cost", sa.Numeric(precision=15, scale=2), nullable=True),
        sa.Column("original_budget", sa.Numeric(precision=15, scale=2), server_default=sa.text("0"), nullable=False),
        sa.Column("approved_changes", sa.Numeric(precision=15, scale=2), server_default=sa.text("0"), nullable=True),
        sa.Column("committed_cost", sa.Numeric(precision=15, scale=2), server_default=sa.text("0"), nullable=True),
        sa.Column("actual_cost", sa.Numeric(precision=15, scale=2), server_default=sa.text("0"), nullable=False),
        sa.Column("forecast_cost", sa.Numeric(precision=15, scale=2), server_default=sa.text("0"), nullable=False),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("line_number", sa.Integer(), nullable=True),
        sa.Column("created_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=True),
        sa.ForeignKeyConstraint(["created_by"], ["users.id"]),
        sa.ForeignKeyConstraint(["project_budget_id"], ["project_budgets.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["project_id"], ["projects.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("idx_budget_items_category", "budget_items", ["category"], unique=False)
    op.create_index("idx_budget_items_cost_code", "budget_items", ["cost_code"], unique=False)
    op.create_index("idx_budget_items_phase", "budget_items", ["phase"], unique=False)
    op.create_index("idx_budget_items_project", "budget_items", ["project_id"], unique=False)
    op.create_index("idx_budget_items_project_budget", "budget_items", ["project_budget_id"], unique=False)
    op.create_index("idx_budget_items_project_category", "budget_items", ["project_id", "category"], unique=False)
    op.create_index("idx_budget_items_project_phase", "budget_items", ["project_id", "phase"], unique=False)

    # --- 5) Create budget_snapshots table ---
    op.create_table(
        "budget_snapshots",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            server_default=sa.text("gen_random_uuid()"),
            nullable=False,
        ),
        sa.Column("project_budget_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("snapshot_name", sa.String(length=200), nullable=False),
        sa.Column("snapshot_date", sa.Date(), nullable=False),
        sa.Column("snapshot_data", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("created_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=True),
        sa.ForeignKeyConstraint(["created_by"], ["users.id"]),
        sa.ForeignKeyConstraint(["project_budget_id"], ["project_budgets.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("idx_budget_snapshots_date", "budget_snapshots", ["snapshot_date"], unique=False)
    op.create_index("idx_budget_snapshots_project_budget", "budget_snapshots", ["project_budget_id"], unique=False)

    # --- 6) Insert default budget templates (idempotent-ish) ---
    # If you might run this migration against a DB that already has templates,
    # consider adding a unique constraint on (name) and ON CONFLICT DO NOTHING.
    op.execute(
        """
        INSERT INTO budget_templates (name, description, template_type, fields_config) VALUES
        (
            'Comprehensive Budget',
            'Full-featured budget tracking for owners and GCs. Includes phases, cost codes, commitments, and detailed forecasting.',
            'COMPREHENSIVE',
            '{"fields": ["phase", "category", "cost_code", "description", "quantity", "unit_cost", "original_budget", "approved_changes", "committed_cost", "actual_cost", "forecast_cost"], "features": ["variance_tracking", "phase_distribution", "risk_insights", "commitment_tracking"]}'::jsonb
        ),
        (
            'Standard Budget',
            'Mid-level tracking for contractors. Includes categories, budgets, actuals, and basic forecasting.',
            'STANDARD',
            '{"fields": ["category", "description", "original_budget", "actual_cost", "forecast_cost"], "features": ["variance_tracking", "category_distribution"]}'::jsonb
        ),
        (
            'Basic Expense Tracker',
            'Simple tracking for subcontractors. Track expenses against budget with minimal overhead.',
            'BASIC',
            '{"fields": ["description", "budget_amount", "actual_cost"], "features": ["simple_variance"]}'::jsonb
        );
        """
    )


def downgrade() -> None:
    # Drop tables in reverse order (child tables first)
    op.drop_index("idx_budget_snapshots_project_budget", table_name="budget_snapshots")
    op.drop_index("idx_budget_snapshots_date", table_name="budget_snapshots")
    op.drop_table("budget_snapshots")

    op.drop_index("idx_budget_items_project_phase", table_name="budget_items")
    op.drop_index("idx_budget_items_project_category", table_name="budget_items")
    op.drop_index("idx_budget_items_project_budget", table_name="budget_items")
    op.drop_index("idx_budget_items_project", table_name="budget_items")
    op.drop_index("idx_budget_items_phase", table_name="budget_items")
    op.drop_index("idx_budget_items_cost_code", table_name="budget_items")
    op.drop_index("idx_budget_items_category", table_name="budget_items")
    op.drop_table("budget_items")

    op.drop_index("idx_project_budgets_template", table_name="project_budgets")
    op.drop_index("idx_project_budgets_project", table_name="project_budgets")
    op.drop_table("project_budgets")

    op.drop_table("budget_templates")

    # Drop enum type (if it exists). Safe to drop last.
    op.execute("DROP TYPE IF EXISTS budget_template_type_enum;")
