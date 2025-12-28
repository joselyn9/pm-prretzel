# app/services/budget_service.py
"""
✅ ITEM #6: Budgets are USER-SPECIFIC, not shared across project members.
Each user can only see and manage their own budgets for projects.
"""
from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal
from typing import List, Optional
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app import models, schemas


# ---------------------------
# Access / Guards
# ---------------------------

def require_project_membership(db: Session, project_id: UUID, user_id: UUID) -> models.ProjectMember:
    membership = (
        db.query(models.ProjectMember)
        .filter(
            models.ProjectMember.project_id == project_id,
            models.ProjectMember.user_id == user_id,
        )
        .first()
    )
    if not membership:
        raise HTTPException(status_code=404, detail="Project not found or access denied")
    return membership


def get_budget_template_or_404(db: Session, template_id: UUID) -> models.BudgetTemplate:
    template = (
        db.query(models.BudgetTemplate)
        .filter(models.BudgetTemplate.id == template_id)
        .first()
    )
    if not template:
        raise HTTPException(status_code=404, detail="Budget template not found")
    return template


def get_project_budget_or_404(
    db: Session, 
    project_id: UUID,
    user_id: UUID,  # ✅ ITEM #6: Added user_id parameter
) -> models.ProjectBudget:
    """
    ✅ ITEM #6: Get budget ONLY if it belongs to the requesting user.
    Budgets are now user-specific - users cannot see other users' budgets.
    """
    project_budget = (
        db.query(models.ProjectBudget)
        .filter(
            models.ProjectBudget.project_id == project_id,
            models.ProjectBudget.created_by == user_id,  # ✅ USER-SPECIFIC
        )
        .first()
    )
    if not project_budget:
        raise HTTPException(
            status_code=404, 
            detail="Budget not found. Each user manages their own budgets."
        )
    return project_budget


def require_budget_not_locked(project_budget: models.ProjectBudget) -> None:
    if project_budget.is_locked:
        raise HTTPException(status_code=400, detail="Budget is locked")


def get_budget_item_or_404(
    db: Session, 
    item_id: UUID,
    user_id: UUID,  # ✅ ITEM #6: Added user_id parameter
) -> models.BudgetItem:
    """
    ✅ ITEM #6: Get budget item ONLY if the parent budget belongs to the user.
    """
    item = (
        db.query(models.BudgetItem)
        .join(models.ProjectBudget)
        .filter(
            models.BudgetItem.id == item_id,
            models.ProjectBudget.created_by == user_id,  # ✅ USER-SPECIFIC
        )
        .first()
    )
    if not item:
        raise HTTPException(
            status_code=404, 
            detail="Budget item not found or access denied"
        )
    return item


# ---------------------------
# Calculations / DTO builders
# ---------------------------

@dataclass
class BudgetTotals:
    total_original: Decimal
    total_changes: Decimal
    total_revised: Decimal
    total_committed: Decimal
    total_actual: Decimal
    total_forecast: Decimal
    total_variance: Decimal
    variance_percentage: Decimal
    item_count: int


def _d(value: Optional[Decimal]) -> Decimal:
    return value if value is not None else Decimal(0)


def calc_item_revised_budget(item: models.BudgetItem) -> Decimal:
    return _d(item.original_budget) + _d(item.approved_changes)


def calc_item_variance(item: models.BudgetItem) -> Decimal:
    return calc_item_revised_budget(item) - _d(item.forecast_cost)


def calc_item_variance_pct(item: models.BudgetItem) -> Decimal:
    revised = calc_item_revised_budget(item)
    if revised <= 0:
        return Decimal(0)
    return (calc_item_variance(item) / revised) * Decimal(100)


def build_budget_item_read(item: models.BudgetItem, project_name: Optional[str]) -> schemas.BudgetItemRead:
    revised = calc_item_revised_budget(item)
    variance = revised - _d(item.forecast_cost)
    var_pct = (variance / revised * Decimal(100)) if revised > 0 else Decimal(0)

    return schemas.BudgetItemRead(
        id=item.id,
        project_budget_id=item.project_budget_id,
        project_id=item.project_id,
        project_name=project_name,
        phase=item.phase,
        category=item.category,
        cost_code=item.cost_code,
        description=item.description,
        quantity=item.quantity,
        unit_cost=item.unit_cost,
        original_budget=item.original_budget,
        approved_changes=item.approved_changes,
        committed_cost=item.committed_cost,
        actual_cost=item.actual_cost,
        forecast_cost=item.forecast_cost,
        revised_budget=revised,
        variance=variance,
        variance_percentage=var_pct,
        notes=item.notes,
        line_number=item.line_number,
        created_by=item.created_by,
        created_at=item.created_at,
        updated_at=item.updated_at,
    )


def build_project_budget_read(project_budget: models.ProjectBudget, template: models.BudgetTemplate) -> schemas.ProjectBudgetRead:
    return schemas.ProjectBudgetRead(
        id=project_budget.id,
        project_id=project_budget.project_id,
        template_id=project_budget.template_id,
        template_type=template.template_type,
        template_name=template.name,
        budget_name=project_budget.budget_name,
        total_budget=project_budget.total_budget,
        contingency_percentage=project_budget.contingency_percentage,
        is_locked=project_budget.is_locked,
        created_by=project_budget.created_by,
        created_at=project_budget.created_at,
        updated_at=project_budget.updated_at,
    )


def compute_budget_totals(items: List[models.BudgetItem]) -> BudgetTotals:
    total_original = sum((_d(i.original_budget) for i in items), start=Decimal(0))
    total_changes = sum((_d(i.approved_changes) for i in items), start=Decimal(0))
    total_revised = total_original + total_changes
    total_committed = sum((_d(i.committed_cost) for i in items), start=Decimal(0))
    total_actual = sum((_d(i.actual_cost) for i in items), start=Decimal(0))
    total_forecast = sum((_d(i.forecast_cost) for i in items), start=Decimal(0))
    total_variance = total_revised - total_forecast
    variance_percentage = (total_variance / total_revised * Decimal(100)) if total_revised > 0 else Decimal(0)

    return BudgetTotals(
        total_original=total_original,
        total_changes=total_changes,
        total_revised=total_revised,
        total_committed=total_committed,
        total_actual=total_actual,
        total_forecast=total_forecast,
        total_variance=total_variance,
        variance_percentage=variance_percentage,
        item_count=len(items),
    )


# ---------------------------
# Template operations
# ---------------------------

def list_templates(db: Session) -> List[models.BudgetTemplate]:
    return db.query(models.BudgetTemplate).all()


def get_template(db: Session, template_id: UUID) -> models.BudgetTemplate:
    return get_budget_template_or_404(db, template_id)


# ---------------------------
# Project budget operations
# ---------------------------

def create_project_budget(
    *,
    db: Session,
    project_id: UUID,
    user_id: UUID,
    payload: schemas.ProjectBudgetCreate,
) -> schemas.ProjectBudgetRead:
    """
    ✅ ITEM #6: Create a USER-SPECIFIC budget.
    Each user can create their own budget for a project.
    Multiple users can have separate budgets for the same project.
    """
    require_project_membership(db, project_id, user_id)

    # ✅ ITEM #6: Check if THIS USER already has a budget for this project
    existing = (
        db.query(models.ProjectBudget)
        .filter(
            models.ProjectBudget.project_id == project_id,
            models.ProjectBudget.created_by == user_id,  # USER-SPECIFIC
        )
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=400, 
            detail="You already have a budget for this project. Each user can have one budget per project."
        )

    template = get_budget_template_or_404(db, payload.template_id)

    project_budget = models.ProjectBudget(
        project_id=project_id,
        template_id=payload.template_id,
        budget_name=payload.budget_name,
        total_budget=payload.total_budget,
        contingency_percentage=payload.contingency_percentage,
        created_by=user_id,
    )

    db.add(project_budget)
    db.commit()
    db.refresh(project_budget)

    return build_project_budget_read(project_budget, template)


def get_project_budget_with_items(
    *,
    db: Session,
    project_id: UUID,
    user_id: UUID,
) -> schemas.ProjectBudgetWithItems:
    """
    ✅ ITEM #6: Get USER'S OWN budget with items.
    Users can only see their own budgets, not other project members' budgets.
    """
    require_project_membership(db, project_id, user_id)

    # ✅ ITEM #6: Get only user's budget
    project_budget = get_project_budget_or_404(db, project_id, user_id)
    template = get_budget_template_or_404(db, project_budget.template_id)
    project = db.query(models.Project).filter(models.Project.id == project_id).first()

    # ✅ ITEM #6: Only items from user's budget
    items = (
        db.query(models.BudgetItem)
        .filter(models.BudgetItem.project_budget_id == project_budget.id)
        .order_by(models.BudgetItem.line_number, models.BudgetItem.created_at)
        .all()
    )

    item_reads = [build_budget_item_read(item, project.name if project else None) for item in items]
    totals = compute_budget_totals(items)
    budget_read = build_project_budget_read(project_budget, template)

    summary = schemas.BudgetSummary(
        project_id=project_id,
        project_name=project.name if project else "",
        template_type=template.template_type,
        total_original=totals.total_original,
        total_changes=totals.total_changes,
        total_revised=totals.total_revised,
        total_committed=totals.total_committed,
        total_actual=totals.total_actual,
        total_forecast=totals.total_forecast,
        total_variance=totals.total_variance,
        variance_percentage=totals.variance_percentage,
        item_count=totals.item_count,
    )

    return schemas.ProjectBudgetWithItems(budget=budget_read, items=item_reads, summary=summary)


def update_project_budget(
    *,
    db: Session,
    project_id: UUID,
    user_id: UUID,
    payload: schemas.ProjectBudgetUpdate,
) -> schemas.ProjectBudgetRead:
    """
    ✅ ITEM #6: Update user's own budget only.
    """
    require_project_membership(db, project_id, user_id)

    # ✅ ITEM #6: Get only user's budget
    project_budget = get_project_budget_or_404(db, project_id, user_id)
    require_budget_not_locked(project_budget)

    if payload.template_id is not None:
        get_budget_template_or_404(db, payload.template_id)
        project_budget.template_id = payload.template_id

    if payload.budget_name is not None:
        project_budget.budget_name = payload.budget_name
    if payload.total_budget is not None:
        project_budget.total_budget = payload.total_budget
    if payload.contingency_percentage is not None:
        project_budget.contingency_percentage = payload.contingency_percentage
    if payload.is_locked is not None:
        project_budget.is_locked = payload.is_locked

    db.commit()
    db.refresh(project_budget)

    template = get_budget_template_or_404(db, project_budget.template_id)
    return build_project_budget_read(project_budget, template)


# ---------------------------
# Budget item operations
# ---------------------------

def create_budget_item(
    *,
    db: Session,
    project_id: UUID,
    user_id: UUID,
    payload: schemas.BudgetItemCreate,
) -> schemas.BudgetItemRead:
    """
    ✅ ITEM #6: Create budget item in user's own budget.
    """
    require_project_membership(db, project_id, user_id)

    # ✅ ITEM #6: Get only user's budget
    project_budget = get_project_budget_or_404(db, project_id, user_id)
    require_budget_not_locked(project_budget)

    project = db.query(models.Project).filter(models.Project.id == project_id).first()

    item = models.BudgetItem(
        project_budget_id=project_budget.id,
        project_id=project_id,
        phase=payload.phase,
        category=payload.category,
        cost_code=payload.cost_code,
        description=payload.description,
        quantity=payload.quantity,
        unit_cost=payload.unit_cost,
        original_budget=payload.original_budget,
        approved_changes=payload.approved_changes or Decimal(0),
        committed_cost=payload.committed_cost or Decimal(0),
        actual_cost=payload.actual_cost,
        forecast_cost=payload.forecast_cost,
        notes=payload.notes,
        line_number=payload.line_number,
        created_by=user_id,
    )

    db.add(item)
    db.commit()
    db.refresh(item)

    return build_budget_item_read(item, project.name if project else None)


def update_budget_item(
    *,
    db: Session,
    item_id: UUID,
    user_id: UUID,
    payload: schemas.BudgetItemUpdate,
) -> schemas.BudgetItemRead:
    """
    ✅ ITEM #6: Update budget item in user's own budget.
    """
    # ✅ ITEM #6: Get item only if it belongs to user's budget
    item = get_budget_item_or_404(db, item_id, user_id)

    # Double-check project membership
    require_project_membership(db, item.project_id, user_id)

    project_budget = db.query(models.ProjectBudget).filter(
        models.ProjectBudget.id == item.project_budget_id
    ).first()
    if project_budget:
        require_budget_not_locked(project_budget)

    if payload.phase is not None:
        item.phase = payload.phase
    if payload.category is not None:
        item.category = payload.category
    if payload.cost_code is not None:
        item.cost_code = payload.cost_code
    if payload.description is not None:
        item.description = payload.description
    if payload.quantity is not None:
        item.quantity = payload.quantity
    if payload.unit_cost is not None:
        item.unit_cost = payload.unit_cost
    if payload.original_budget is not None:
        item.original_budget = payload.original_budget
    if payload.approved_changes is not None:
        item.approved_changes = payload.approved_changes
    if payload.committed_cost is not None:
        item.committed_cost = payload.committed_cost
    if payload.actual_cost is not None:
        item.actual_cost = payload.actual_cost
    if payload.forecast_cost is not None:
        item.forecast_cost = payload.forecast_cost
    if payload.notes is not None:
        item.notes = payload.notes
    if payload.line_number is not None:
        item.line_number = payload.line_number

    db.commit()
    db.refresh(item)

    project = db.query(models.Project).filter(models.Project.id == item.project_id).first()
    return build_budget_item_read(item, project.name if project else None)


def delete_budget_item(
    *,
    db: Session,
    item_id: UUID,
    user_id: UUID,
) -> None:
    """
    ✅ ITEM #6: Delete budget item from user's own budget.
    """
    # ✅ ITEM #6: Get item only if it belongs to user's budget
    item = get_budget_item_or_404(db, item_id, user_id)

    require_project_membership(db, item.project_id, user_id)

    project_budget = db.query(models.ProjectBudget).filter(
        models.ProjectBudget.id == item.project_budget_id
    ).first()
    if project_budget:
        require_budget_not_locked(project_budget)

    db.delete(item)
    db.commit()


# ---------------------------
# Snapshots
# ---------------------------

def create_budget_snapshot(
    *,
    db: Session,
    project_id: UUID,
    user_id: UUID,
    payload: schemas.BudgetSnapshotCreate,
) -> models.BudgetSnapshot:
    """
    ✅ ITEM #6: Create snapshot of user's own budget.
    """
    require_project_membership(db, project_id, user_id)

    # ✅ ITEM #6: Get only user's budget
    project_budget = get_project_budget_or_404(db, project_id, user_id)

    items = (
        db.query(models.BudgetItem)
        .filter(models.BudgetItem.project_budget_id == project_budget.id)
        .all()
    )

    snapshot_data = {
        "budget": {
            "budget_name": project_budget.budget_name,
            "total_budget": str(project_budget.total_budget),
            "contingency_percentage": str(project_budget.contingency_percentage),
        },
        "items": [
            {
                "phase": i.phase,
                "category": i.category,
                "cost_code": i.cost_code,
                "description": i.description,
                "original_budget": str(i.original_budget),
                "approved_changes": str(i.approved_changes),
                "committed_cost": str(i.committed_cost),
                "actual_cost": str(i.actual_cost),
                "forecast_cost": str(i.forecast_cost),
            }
            for i in items
        ],
    }

    snapshot = models.BudgetSnapshot(
        project_budget_id=project_budget.id,
        snapshot_name=payload.snapshot_name,
        snapshot_date=payload.snapshot_date,
        snapshot_data=snapshot_data,
        created_by=user_id,
    )

    db.add(snapshot)
    db.commit()
    db.refresh(snapshot)

    return snapshot


def list_budget_snapshots(
    *,
    db: Session,
    project_id: UUID,
    user_id: UUID,
) -> List[models.BudgetSnapshot]:
    """
    ✅ ITEM #6: List snapshots of user's own budget.
    """
    require_project_membership(db, project_id, user_id)

    # ✅ ITEM #6: Get only user's budget
    project_budget = get_project_budget_or_404(db, project_id, user_id)

    snapshots = (
        db.query(models.BudgetSnapshot)
        .filter(models.BudgetSnapshot.project_budget_id == project_budget.id)
        .order_by(models.BudgetSnapshot.snapshot_date.desc())
        .all()
    )
    return snapshots