# app/budgeting_routes.py

from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.deps import get_db, get_current_user
from app.models import Project, User, BudgetItem
from app.schemas import (
    BudgetItemCreate,
    BudgetItemUpdate,
    BudgetItemRead,
    BudgetPhaseBreakdown,
    BudgetSummary,
    ProjectBudgetResponse,
)

router = APIRouter(tags=["budgeting"])


def _decimal_to_float(value) -> float:
    if value is None:
        return 0.0
    try:
        return float(value)
    except Exception:
        return 0.0


def _ensure_project_access(
    db: Session, project_id: UUID, current_user: User
) -> Project:
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found.",
        )

    # TODO: plug in your real authorization / membership checks
    return project


@router.get(
    "/projects/{project_id}",
    response_model=ProjectBudgetResponse,
)
def get_project_budget(
    project_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Return all budget items + summary + phase breakdown for a project.
    """
    project = _ensure_project_access(db, project_id, current_user)

    items: list[BudgetItem] = (
        db.query(BudgetItem)
        .filter(BudgetItem.project_id == project_id)
        .order_by(BudgetItem.phase.nulls_last(), BudgetItem.cost_code.nulls_last())
        .all()
    )

    # Items -> Pydantic
    item_reads: list[BudgetItemRead] = []
    for i in items:
        item_reads.append(
            BudgetItemRead(
                id=i.id,
                project_id=i.project_id,
                project_name=project.name,
                phase=i.phase,
                category=i.category,
                cost_code=i.cost_code,
                description=i.description,
                quantity=_decimal_to_float(i.quantity),
                unit_cost=_decimal_to_float(i.unit_cost),
                original_budget=_decimal_to_float(i.original_budget),
                approved_changes=_decimal_to_float(i.approved_changes),
                committed_cost=_decimal_to_float(i.committed_cost),
                actual_cost=_decimal_to_float(i.actual_cost),
                forecast_cost=_decimal_to_float(i.forecast_cost),
            )
        )

    # Summary
    original_budget = 0.0
    approved_changes = 0.0
    revised_budget = 0.0
    committed_cost = 0.0
    actual_cost = 0.0
    forecast_cost = 0.0

    for i in items:
        ob = _decimal_to_float(i.original_budget)
        ch = _decimal_to_float(i.approved_changes)
        cb = _decimal_to_float(i.committed_cost)
        ac = _decimal_to_float(i.actual_cost)
        fc = _decimal_to_float(i.forecast_cost)

        original_budget += ob
        approved_changes += ch
        revised_budget += ob + ch
        committed_cost += cb
        actual_cost += ac
        forecast_cost += fc

    variance = revised_budget - forecast_cost
    variance_pct = 0.0 if revised_budget == 0 else variance / revised_budget

    summary = BudgetSummary(
        original_budget=original_budget,
        approved_changes=approved_changes,
        revised_budget=revised_budget,
        committed_cost=committed_cost,
        actual_cost=actual_cost,
        forecast_cost=forecast_cost,
        variance=variance,
        variance_pct=variance_pct,
    )

    # Phase breakdown
    phase_map: dict[str, dict[str, float]] = {}
    for i in items:
        phase = i.phase or "Uncategorized"
        if phase not in phase_map:
            phase_map[phase] = {
                "revised": 0.0,
                "actual": 0.0,
                "forecast": 0.0,
            }

        ob = _decimal_to_float(i.original_budget)
        ch = _decimal_to_float(i.approved_changes)
        ac = _decimal_to_float(i.actual_cost)
        fc = _decimal_to_float(i.forecast_cost)

        phase_map[phase]["revised"] += ob + ch
        phase_map[phase]["actual"] += ac
        phase_map[phase]["forecast"] += fc

    total_revised = sum(v["revised"] for v in phase_map.values())
    phase_breakdown: list[BudgetPhaseBreakdown] = []

    for phase, vals in phase_map.items():
        revised = vals["revised"]
        actual = vals["actual"]
        forecast = vals["forecast"]

        share = 0.0 if total_revised == 0 else revised / total_revised
        actual_pct = 0.0 if revised == 0 else actual / revised

        phase_breakdown.append(
            BudgetPhaseBreakdown(
                phase=phase,
                revised_budget=revised,
                actual_cost=actual,
                forecast_cost=forecast,
                share=share,
                actual_pct=actual_pct,
            )
        )

    phase_breakdown.sort(key=lambda p: p.revised_budget, reverse=True)

    return ProjectBudgetResponse(
        project_id=project.id,
        project_name=project.name,
        summary=summary,
        items=item_reads,
        phase_breakdown=phase_breakdown,
    )


@router.post(
    "/projects/{project_id}/items",
    response_model=BudgetItemRead,
    status_code=status.HTTP_201_CREATED,
)
def create_budget_item(
    project_id: UUID,
    payload: BudgetItemCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Create a budget item under a project.
    """
    project = _ensure_project_access(db, project_id, current_user)

    item = BudgetItem(
        project_id=project_id,
        created_by_id=current_user.id if hasattr(current_user, "id") else None,
        phase=payload.phase,
        category=payload.category,
        cost_code=payload.cost_code,
        description=payload.description,
        quantity=payload.quantity,
        unit_cost=payload.unit_cost,
        original_budget=payload.original_budget,
        approved_changes=payload.approved_changes,
        committed_cost=payload.committed_cost,
        actual_cost=payload.actual_cost,
        forecast_cost=payload.forecast_cost,
    )

    db.add(item)
    db.commit()
    db.refresh(item)

    return BudgetItemRead(
        id=item.id,
        project_id=item.project_id,
        project_name=project.name,
        phase=item.phase,
        category=item.category,
        cost_code=item.cost_code,
        description=item.description,
        quantity=_decimal_to_float(item.quantity),
        unit_cost=_decimal_to_float(item.unit_cost),
        original_budget=_decimal_to_float(item.original_budget),
        approved_changes=_decimal_to_float(item.approved_changes),
        committed_cost=_decimal_to_float(item.committed_cost),
        actual_cost=_decimal_to_float(item.actual_cost),
        forecast_cost=_decimal_to_float(item.forecast_cost),
    )


@router.put(
    "/items/{item_id}",
    response_model=BudgetItemRead,
)
def update_budget_item(
    item_id: UUID,
    payload: BudgetItemUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Update a single budget line.
    """
    item: BudgetItem | None = (
        db.query(BudgetItem).filter(BudgetItem.id == item_id).first()
    )
    if not item:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Budget item not found.",
        )

    project = _ensure_project_access(db, item.project_id, current_user)

    for field, value in payload.dict(exclude_unset=True).items():
        setattr(item, field, value)

    db.add(item)
    db.commit()
    db.refresh(item)

    return BudgetItemRead(
        id=item.id,
        project_id=item.project_id,
        project_name=project.name,
        phase=item.phase,
        category=item.category,
        cost_code=item.cost_code,
        description=item.description,
        quantity=_decimal_to_float(item.quantity),
        unit_cost=_decimal_to_float(item.unit_cost),
        original_budget=_decimal_to_float(item.original_budget),
        approved_changes=_decimal_to_float(item.approved_changes),
        committed_cost=_decimal_to_float(item.committed_cost),
        actual_cost=_decimal_to_float(item.actual_cost),
        forecast_cost=_decimal_to_float(item.forecast_cost),
    )


@router.delete(
    "/items/{item_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_budget_item(
    item_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Remove a budget item.
    """
    item: BudgetItem | None = (
        db.query(BudgetItem).filter(BudgetItem.id == item_id).first()
    )
    if not item:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Budget item not found.",
        )

    _ensure_project_access(db, item.project_id, current_user)

    db.delete(item)
    db.commit()
    return
