#app/budgeting_routes.py
from __future__ import annotations

from typing import List
from uuid import UUID

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app import models, schemas
from app.deps import get_db, get_current_user
from app.services import budget_service

router = APIRouter(tags=["budgeting"])


# ============= Budget Templates =============

@router.get("/templates", response_model=List[schemas.BudgetTemplateRead])
def list_budget_templates(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    return budget_service.list_templates(db)


@router.get("/templates/{template_id}", response_model=schemas.BudgetTemplateRead)
def get_budget_template(
    template_id: UUID,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    return budget_service.get_template(db, template_id)


# ============= Project Budgets =============

@router.post("/projects/{project_id}/budget", response_model=schemas.ProjectBudgetRead)
def create_project_budget(
    project_id: UUID,
    payload: schemas.ProjectBudgetCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    return budget_service.create_project_budget(
        db=db,
        project_id=project_id,
        user_id=current_user.id,
        payload=payload,
    )


@router.get("/projects/{project_id}/budget", response_model=schemas.ProjectBudgetWithItems)
def get_project_budget(
    project_id: UUID,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    return budget_service.get_project_budget_with_items(
        db=db,
        project_id=project_id,
        user_id=current_user.id,
    )


@router.patch("/projects/{project_id}/budget", response_model=schemas.ProjectBudgetRead)
def update_project_budget(
    project_id: UUID,
    payload: schemas.ProjectBudgetUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    return budget_service.update_project_budget(
        db=db,
        project_id=project_id,
        user_id=current_user.id,
        payload=payload,
    )


# ============= Budget Items =============

@router.post("/projects/{project_id}/items", response_model=schemas.BudgetItemRead)
def create_budget_item(
    project_id: UUID,
    payload: schemas.BudgetItemCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    return budget_service.create_budget_item(
        db=db,
        project_id=project_id,
        user_id=current_user.id,
        payload=payload,
    )


@router.put("/items/{item_id}", response_model=schemas.BudgetItemRead)
def update_budget_item(
    item_id: UUID,
    payload: schemas.BudgetItemUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    return budget_service.update_budget_item(
        db=db,
        item_id=item_id,
        user_id=current_user.id,
        payload=payload,
    )


@router.delete("/items/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_budget_item(
    item_id: UUID,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    budget_service.delete_budget_item(
        db=db,
        item_id=item_id,
        user_id=current_user.id,
    )
    return None


# ============= Budget Snapshots =============

@router.post("/projects/{project_id}/snapshots", response_model=schemas.BudgetSnapshotRead)
def create_budget_snapshot(
    project_id: UUID,
    payload: schemas.BudgetSnapshotCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    return budget_service.create_budget_snapshot(
        db=db,
        project_id=project_id,
        user_id=current_user.id,
        payload=payload,
    )


@router.get("/projects/{project_id}/snapshots", response_model=List[schemas.BudgetSnapshotRead])
def list_budget_snapshots(
    project_id: UUID,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    return budget_service.list_budget_snapshots(
        db=db,
        project_id=project_id,
        user_id=current_user.id,
    )
