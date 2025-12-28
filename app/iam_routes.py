# app/iam_routes.py
from typing import List

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.deps import get_db, get_current_user
from app import models, schemas
from app.auth_utils import hash_password

router = APIRouter(prefix="/api", tags=["iam"])


# -------------------------------------------------------------------
# USER PROFILE
# -------------------------------------------------------------------

@router.get("/users/me", response_model=schemas.UserRead)
def get_current_user_profile(
    current_user: models.User = Depends(get_current_user),
):
    return current_user


@router.patch("/users/me", response_model=schemas.UserRead)
def update_current_user_profile(
    payload: schemas.UserUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """
    Update the current user's profile (email, phone, name, password, status).
    """
    if payload.email is not None:
        current_user.email = payload.email
    if payload.phone_number is not None:
        current_user.phone_number = payload.phone_number
    if payload.full_name is not None:
        current_user.full_name = payload.full_name
    if payload.company_name is not None:
        current_user.company_name = payload.company_name
    if payload.is_active is not None:
        current_user.is_active = payload.is_active
    if payload.password is not None:
        current_user.password_hash = hash_password(payload.password)

    db.add(current_user)
    db.commit()
    db.refresh(current_user)

    return current_user


# -------------------------------------------------------------------
# PERMISSIONS
# -------------------------------------------------------------------

@router.get("/permissions", response_model=List[schemas.PermissionRead])
def list_permissions(db: Session = Depends(get_db)):
    perms = (
        db.query(models.Permission)
        .order_by(models.Permission.category, models.Permission.key)
        .all()
    )
    return perms


@router.post("/permissions", response_model=schemas.PermissionRead)
def create_permission(
    payload: schemas.PermissionCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    existing = (
        db.query(models.Permission)
        .filter(models.Permission.key == payload.key)
        .first()
    )
    if existing:
        raise HTTPException(status_code=400, detail="Permission key already exists.")

    perm = models.Permission(
        key=payload.key,
        label=payload.label,
        category=payload.category,
        description=payload.description,
    )
    db.add(perm)
    db.commit()
    db.refresh(perm)
    return perm


@router.get("/permissions/{permission_id}", response_model=schemas.PermissionRead)
def get_permission(
    permission_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    perm = db.query(models.Permission).filter(models.Permission.id == permission_id).first()
    if not perm:
        raise HTTPException(status_code=404, detail="Permission not found.")
    return perm


@router.patch("/permissions/{permission_id}", response_model=schemas.PermissionRead)
def update_permission(
    permission_id: int,
    payload: schemas.PermissionUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    perm = db.query(models.Permission).filter(models.Permission.id == permission_id).first()
    if not perm:
        raise HTTPException(status_code=404, detail="Permission not found.")

    if payload.key is not None:
        existing = (
            db.query(models.Permission)
            .filter(models.Permission.key == payload.key, models.Permission.id != permission_id)
            .first()
        )
        if existing:
            raise HTTPException(status_code=400, detail="Another permission with that key already exists.")
        perm.key = payload.key
    if payload.label is not None:
        perm.label = payload.label
    if payload.category is not None:
        perm.category = payload.category
    if payload.description is not None:
        perm.description = payload.description

    db.add(perm)
    db.commit()
    db.refresh(perm)
    return perm


@router.delete("/permissions/{permission_id}", status_code=204)
def delete_permission(
    permission_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    perm = db.query(models.Permission).filter(models.Permission.id == permission_id).first()
    if not perm:
        raise HTTPException(status_code=404, detail="Permission not found.")

    db.delete(perm)
    db.commit()
    return None


# -------------------------------------------------------------------
# ROLES
# -------------------------------------------------------------------

@router.get("/roles", response_model=List[schemas.RoleWithPermissionsRead])
def list_roles(db: Session = Depends(get_db)):
    project_roles = (
        db.query(models.ProjectRole)
        .order_by(models.ProjectRole.sort_order, models.ProjectRole.name)
        .all()
    )

    results: List[schemas.RoleWithPermissionsRead] = []

    for project_role in project_roles:
        perm_objs = [rp.permission for rp in project_role.permissions if rp.allowed]

        results.append(
            schemas.RoleWithPermissionsRead(
                id=project_role.id,
                key=project_role.key,
                name=project_role.name,
                description=project_role.description,
                sort_order=project_role.sort_order,
                permissions=[schemas.PermissionRead.model_validate(p) for p in perm_objs],
            )
        )

    return results


@router.post("/roles", response_model=schemas.RoleRead)
def create_role(
    payload: schemas.RoleCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    existing = (
        db.query(models.ProjectRole)
        .filter(models.ProjectRole.key == payload.key)
        .first()
    )
    if existing:
        raise HTTPException(status_code=400, detail="Role key already exists.")

    project_role = models.ProjectRole(
        key=payload.key,
        name=payload.name,
        description=payload.description,
        sort_order=payload.sort_order,
    )
    db.add(project_role)
    db.commit()
    db.refresh(project_role)
    return project_role


@router.get("/roles/{project_role_id}", response_model=schemas.RoleWithPermissionsRead)
def get_role(
    project_role_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    project_role = db.query(models.ProjectRole).filter(models.ProjectRole.id == project_role_id).first()
    if not project_role:
        raise HTTPException(status_code=404, detail="Role not found.")

    perm_objs = [rp.permission for rp in project_role.permissions if rp.allowed]

    return schemas.RoleWithPermissionsRead(
        id=project_role.id,
        key=project_role.key,
        name=project_role.name,
        description=project_role.description,
        sort_order=project_role.sort_order,
        permissions=[schemas.PermissionRead.model_validate(p) for p in perm_objs],
    )


@router.patch("/roles/{project_role_id}", response_model=schemas.RoleRead)
def update_role(
    project_role_id: int,
    payload: schemas.RoleUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    project_role = db.query(models.ProjectRole).filter(models.ProjectRole.id == project_role_id).first()
    if not project_role:
        raise HTTPException(status_code=404, detail="Role not found.")

    if payload.key is not None:
        existing = (
            db.query(models.ProjectRole)
            .filter(models.ProjectRole.key == payload.key, models.ProjectRole.id != project_role_id)
            .first()
        )
        if existing:
            raise HTTPException(status_code=400, detail="Another role with that key already exists.")
        project_role.key = payload.key
    if payload.name is not None:
        project_role.name = payload.name
    if payload.description is not None:
        project_role.description = payload.description
    if payload.sort_order is not None:
        project_role.sort_order = payload.sort_order

    db.add(project_role)
    db.commit()
    db.refresh(project_role)
    return project_role


@router.delete("/roles/{project_role_id}", status_code=204)
def delete_role(
    project_role_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    project_role = db.query(models.ProjectRole).filter(models.ProjectRole.id == project_role_id).first()
    if not project_role:
        raise HTTPException(status_code=404, detail="Role not found.")

    db.delete(project_role)
    db.commit()
    return None
