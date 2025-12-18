# app/project_routes.py
from datetime import date, datetime
from typing import Any, Dict, List, Optional
from uuid import UUID

from fastapi import (
    APIRouter,
    Body,
    Depends,
    HTTPException,
    Query,
    UploadFile,
    File,
    status,
)
from pydantic import BaseModel
from sqlalchemy import func as sa_func
from sqlalchemy.orm import Session, joinedload
from app.dependencies.storage import get_storage_service
from app.services.storage import StorageService

from app.deps import get_db, get_current_user
from app import models, schemas

router = APIRouter()


# ---------- Helpers ----------


def log_action(
    db: Session,
    user_id: UUID,
    action: str,
    entity_type: str,
    entity_id: UUID | str,
    project_id: UUID | None = None,
    metadata: Dict[str, Any] | None = None,
) -> None:
    """
    Write a generic audit log entry.
    Commit is handled by the caller.
    """
    log = models.AuditLog(
        user_id=user_id,
        project_id=project_id,
        action=action,
        entity_type=entity_type,
        entity_id=str(entity_id),
        metadata_json=metadata or {},
    )
    db.add(log)


def _to_date(value: Any) -> date:
    """
    Coerce a variety of incoming types into a date object.
    Accepts date, datetime, or ISO date string.
    """
    if isinstance(value, date) and not isinstance(value, datetime):
        return value
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, str):
        return date.fromisoformat(value)
    raise ValueError(f"Cannot interpret value as date: {value!r}")


def get_project_role_by_key(db: Session, key: str) -> models.ProjectRole:
    """
    Look up a project role row by its key, e.g. 'PROJECT_OWNER'.
    Assumes models.ProjectRole is mapped to the project_roles table.
    """
    project_role = db.query(models.ProjectRole).filter(models.ProjectRole.key == key).first()
    if not project_role:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Project role '{key}' is not configured.",
        )
    return project_role


def get_member_and_role(
    db: Session,
    project_id: UUID,
    user_id: UUID,
) -> tuple[models.ProjectMember, Optional[models.ProjectRole]]:
    """
    Returns (ProjectMember, ProjectRole) for a given user in a project.
    ProjectRole may be None if project_role_id is null.
    """
    row = (
        db.query(models.ProjectMember, models.ProjectRole)
        .outerjoin(models.ProjectRole, models.ProjectMember.project_role_id == models.ProjectRole.id)
        .filter(
            models.ProjectMember.project_id == project_id,
            models.ProjectMember.user_id == user_id,
        )
        .first()
    )
    if not row:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not a member of this project.",
        )
    member, project_role = row
    return member, project_role


def build_project_summary(
    db: Session,
    project: models.Project,
    role_key: str | None,
    role_name: str | None,
    current_user: models.User,
    membership_id: int | None = None,   # 👈 add this
) -> schemas.ProjectWithRoleSummary:
    today = date.today()

    # ---- completion % ----
    total_schedules = (
        db.query(models.ActivitySchedule)
        .filter(models.ActivitySchedule.project_id == project.id)
        .count()
    )

    completed_schedules = (
        db.query(models.ActivitySchedule)
        .filter(
            models.ActivitySchedule.project_id == project.id,
            models.ActivitySchedule.status == models.ActivityStatus.COMPLETED,
        )
        .count()
    )

    completion_percentage = (
        float(completed_schedules) / float(total_schedules) * 100.0
        if total_schedules > 0
        else 0.0
    )

    # ---- today's activities (unchanged logic) ----
    todays_rows = (
        db.query(
            models.ActivitySchedule,
            models.Activity,
            models.ProjectMember,
            models.User,
        )
        .join(models.Activity, models.ActivitySchedule.activity_id == models.Activity.id)
        .outerjoin(
            models.ProjectMember,
            models.ActivitySchedule.project_member_id == models.ProjectMember.id,
        )
        .outerjoin(
            models.User,
            models.ProjectMember.user_id == models.User.id,
        )
        .filter(
            models.ActivitySchedule.project_id == project.id,
            models.ActivitySchedule.scheduled_start_date == today,
        )
        .order_by(models.ActivitySchedule.scheduled_start_date)
        .all()
    )

    todays_summaries: list[schemas.ProjectActivityTodaySummary] = []
    for sched, activity, pm, user in todays_rows:
        member_name: str | None = None
        member_on_site = False

        if pm is not None and user is not None:
            member_name = user.full_name or user.email or None

            open_checkin_exists = (
                db.query(models.MemberCheckIn)
                .filter(
                    models.MemberCheckIn.project_id == project.id,
                    models.MemberCheckIn.project_member_id == pm.id,
                    models.MemberCheckIn.check_out_time.is_(None),
                    sa_func.date(models.MemberCheckIn.check_in_time) == today,
                )
                .count()
                > 0
            )
            member_on_site = open_checkin_exists

        todays_summaries.append(
            schemas.ProjectActivityTodaySummary(
                id=sched.id,
                title=activity.name,
                member_name=member_name,
                member_on_site=member_on_site,
            )
        )

    # ---- unread messages flag (unchanged) ----
    sub_read = (
        db.query(models.MessageRead.message_id)
        .filter(models.MessageRead.user_id == current_user.id)
        .subquery()
    )

    unread_exists = (
        db.query(models.Message)
        .filter(
            models.Message.project_id == project.id,
            models.Message.sender_id != current_user.id,
            ~models.Message.id.in_(sub_read),
        )
        .count()
        > 0
    )

    # ---- status key ----
    status_key: str | None = None
    if getattr(project, "status_ref", None) is not None and getattr(
        project.status_ref, "key", None
    ):
        status_key = project.status_ref.key
    elif project.status:
        status_key = project.status

    # ---- address normalization ----
    address_line1 = getattr(project, "address_line1", None)
    if address_line1 is None and hasattr(project, "address1"):
        address_line1 = getattr(project, "address1")

    address_line2 = getattr(project, "address_line2", None)
    if address_line2 is None and hasattr(project, "address2"):
        address_line2 = getattr(project, "address2")

    # planned + actual dates
    start_date = getattr(project, "start_date", None)
    end_date = getattr(project, "end_date", None)
    actual_start_date = getattr(project, "actual_start_date", None)
    actual_end_date = getattr(project, "actual_end_date", None)

    return schemas.ProjectWithRoleSummary(
        membership_id=membership_id,  # 👈 NEW

        project_id=project.id,
        project_name=project.name,
        description=project.description,
        status=status_key,
        role_key=role_key,
        role_name=role_name,

        address_line1=address_line1,
        address_line2=address_line2,
        city=project.city,
        state=project.state,
        postal_code=project.postal_code,
        latitude=project.latitude,
        longitude=project.longitude,

        completion_percentage=completion_percentage,
        has_unread_messages=unread_exists,
        todays_activities=todays_summaries,
        project_type=getattr(project, "project_type", None),

        start_date=start_date,
        end_date=end_date,
        actual_start_date=actual_start_date,
        actual_end_date=actual_end_date,

        is_owner=(project.created_by_id == current_user.id),
    )



# ---------- ROUTES: PROJECTS ----------


@router.post("/projects")
def create_project(
    payload: Dict[str, Any] = Body(...),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """
    Create a Project from the new-project intake JSON.

    The creator is automatically added as PROJECT_OWNER for this project.
    """

    # --- Infer name & description ----------------------------
    address = payload.get("address") or {}

    address_line1 = (
        address.get("line1")
        or address.get("address1")
        or payload.get("address_line1")
    )
    address_line2 = (
        address.get("line2")
        or address.get("address2")
        or payload.get("address_line2")
    )

    city = address.get("city") or payload.get("city")
    state = address.get("state") or payload.get("state")
    postal_code = (
        address.get("postal_code")
        or address.get("zip")
        or address.get("zip_code")
        or payload.get("postal_code")
    )

    project_type = payload.get("project_type")

    raw_end_date = payload.get("end_date")
    end_date: Optional[date] = None
    if raw_end_date:
        try:
            end_date = _to_date(raw_end_date)
        except ValueError as e:
            raise HTTPException(status_code=400, detail=str(e))

    # Name / description
    name = (
        payload.get("project_name_final")
        or payload.get("project_name")
        or payload.get("name")
        or address_line1
        or "Untitled project"
    )
    description = (
        payload.get("description")
        or payload.get("summary")
        or payload.get("project_summary")
        or ""
    )

    # Default status
    default_status_key = "ON_TRACK"
    status_row = None
    if hasattr(models, "ProjectStatus"):
        status_row = (
            db.query(models.ProjectStatus)
            .filter(models.ProjectStatus.key == default_status_key)
            .first()
        )

    project = models.Project(
        name=name,
        description=description,
        address_line1=address_line1,
        address_line2=address_line2,
        city=city,
        state=state,
        postal_code=postal_code,
        project_type=project_type,
        end_date=end_date,
        created_by_id=current_user.id,
        status=default_status_key,
        status_id=status_row.id if status_row else None,
    )
    db.add(project)
    db.flush()  # get project.id before membership

    # --- Make current user the PROJECT_OWNER -----------------
    owner_project_role = get_project_role_by_key(db, "PROJECT_OWNER")

    member = models.ProjectMember(
        project_id=project.id,
        user_id=current_user.id,
        project_role_id=owner_project_role.id,
    )
    if hasattr(member, "role_name"):
        member.role_name = "Project Owner"

    db.add(member)

    # --- Audit log -------------------------------------------
    log_action(
        db=db,
        user_id=current_user.id,
        action="PROJECT_CREATED",
        entity_type="Project",
        entity_id=project.id,
        project_id=project.id,
        metadata={
            "name": project.name,
            "city": project.city,
            "state": project.state,
            "postal_code": project.postal_code,
            "project_type": project.project_type,
            "end_date": project.end_date.isoformat() if project.end_date else None,
        },
    )

    db.commit()
    db.refresh(project)

    return {
        "id": str(project.id),
        "project_id": str(project.id),
        "name": project.name,
        "description": project.description,
        "status": project.status,
        "address_line1": project.address_line1,
        "address_line2": project.address_line2,
        "city": project.city,
        "state": project.state,
        "postal_code": project.postal_code,
        "project_type": project.project_type,
        "end_date": project.end_date.isoformat() if project.end_date else None,
    }


@router.get("/projects/my", response_model=List[schemas.ProjectWithRoleSummary])
def list_my_projects(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    rows = (
        db.query(
            models.ProjectMember.id.label("membership_id"),
            models.Project,
            models.ProjectRole.key.label("role_key"),
            models.ProjectRole.name.label("role_name"),
        )
        .join(
            models.Project,
            models.ProjectMember.project_id == models.Project.id,
        )
        .outerjoin(
            models.ProjectRole,
            models.ProjectRole.id == models.ProjectMember.project_role_id,
        )
        .filter(models.ProjectMember.user_id == current_user.id)
        .order_by(models.Project.created_at.desc())
        .all()
    )

    summaries: list[schemas.ProjectWithRoleSummary] = []

    for membership_id, project, role_key, role_name in rows:
        summaries.append(
            build_project_summary(
                db=db,
                project=project,
                role_key=role_key,
                role_name=role_name,
                current_user=current_user,
                membership_id=membership_id,
            )
        )

    return summaries





@router.get("/projects/{project_id}", response_model=schemas.ProjectWithRoleSummary)
def get_project(
    project_id: UUID,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    row = (
        db.query(
            models.ProjectMember.id.label("membership_id"),
            models.Project,
            models.ProjectRole.key.label("role_key"),
            models.ProjectRole.name.label("role_name"),
        )
        .join(
            models.Project,
            models.ProjectMember.project_id == models.Project.id,
        )
        .outerjoin(
            models.ProjectRole,
            models.ProjectRole.id == models.ProjectMember.project_role_id,
        )
        .filter(
            models.Project.id == project_id,
            models.ProjectMember.user_id == current_user.id,
        )
        .first()
    )

    if not row:
        raise HTTPException(status_code=404, detail="Project not found or not accessible")

    membership_id, project, role_key, role_name = row

    return build_project_summary(
        db=db,
        project=project,
        role_key=role_key,
        role_name=role_name,
        current_user=current_user,
        membership_id=membership_id,
    )



@router.patch(
    "/projects/{project_id}",
    response_model=schemas.ProjectWithRoleSummary,
)
def update_project(
    project_id: UUID,
    payload: schemas.ProjectUpdateRequest,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """
    Update a project (name, details, status, address, type, end date).
    Logs changes in AuditLog.

    NOTE: right now any member can update. Later we can restrict
    to PROJECT_OWNER / PROJECT_CO_OWNER based on role_key.
    """

    row = (
        db.query(
            models.Project,
            models.ProjectRole.key.label("role_key"),
            models.ProjectRole.name.label("role_name"),
        )
        .join(
            models.ProjectMember,
            models.ProjectMember.project_id == models.Project.id,
        )
        .outerjoin(
            models.ProjectRole,
            models.ProjectRole.id == models.ProjectMember.project_role_id,
        )
        .filter(
            models.Project.id == project_id,
            models.ProjectMember.user_id == current_user.id,
        )
        .first()
    )

    if not row:
        raise HTTPException(
            status_code=404,
            detail="Project not found or not accessible",
        )

    project, role_key, role_name = row

    changes: Dict[str, Dict[str, Any]] = {}

    def apply(field: str, new_value: Any):
        """Only apply and log if value is not None and actually changed."""
        if new_value is None:
            return
        old_value = getattr(project, field, None)
        if new_value != old_value:
            setattr(project, field, new_value)
            changes[field] = {"old": old_value, "new": new_value}

    # Name
    name_to_apply = payload.name or getattr(payload, "project_name", None)
    apply("name", name_to_apply)

    # Description
    apply("description", payload.description)

    # Address
    if hasattr(payload, "address_line1"):
        apply("address_line1", payload.address_line1)

    if hasattr(payload, "address_line2"):
        apply("address_line2", payload.address_line2)

    apply("city", payload.city)
    apply("state", payload.state)
    apply("postal_code", payload.postal_code)

    # Project type
    if hasattr(payload, "project_type"):
        apply("project_type", payload.project_type)

    # End date
    if getattr(payload, "end_date", None) is not None:
        try:
            new_end_date = _to_date(payload.end_date)
        except ValueError as e:
            raise HTTPException(status_code=400, detail=str(e))

        old_end_date = getattr(project, "end_date", None)

        if new_end_date != old_end_date:
            project.end_date = new_end_date

            def _to_iso(d):
                if isinstance(d, (date, datetime)):
                    return d.isoformat()
                return d

            changes["end_date"] = {
                "old": _to_iso(old_end_date),
                "new": _to_iso(new_end_date),
            }

    # Status
    if payload.status is not None:
        status_key = payload.status.upper()
        old_status = project.status
        project.status = status_key

        old_status_id = getattr(project, "status_id", None)
        new_status_id = old_status_id

        if hasattr(models, "ProjectStatus"):
            status_row = (
                db.query(models.ProjectStatus)
                .filter(models.ProjectStatus.key == status_key)
                .first()
            )
            new_status_id = status_row.id if status_row else None
            if hasattr(project, "status_id"):
                project.status_id = new_status_id
        else:
            status_row = None  # noqa

        if status_key != old_status:
            changes["status"] = {"old": old_status, "new": status_key}
        if old_status_id != new_status_id:
            changes["status_id"] = {"old": old_status_id, "new": new_status_id}

    def _normalize_for_json(value):
        if isinstance(value, (date, datetime)):
            return value.isoformat()
        if isinstance(value, UUID):
            return str(value)
        if isinstance(value, dict):
            return {k: _normalize_for_json(v) for k, v in value.items()}
        if isinstance(value, (list, tuple)):
            return [_normalize_for_json(v) for v in value]
        return value

    normalized_changes = _normalize_for_json(changes)

    if changes:
        log_action(
            db=db,
            user_id=current_user.id,
            action="PROJECT_UPDATED",
            entity_type="Project",
            entity_id=project.id,
            project_id=project.id,
            metadata={"changes": normalized_changes},
        )

    db.commit()
    db.refresh(project)

    return build_project_summary(
        db=db,
        project=project,
        role_key=role_key,
        role_name=role_name,
        current_user=current_user,
    )


@router.get(
    "/projects/{project_id}/members",
    response_model=List[schemas.ProjectMemberDetail],
)
def get_project_members(
    project_id: UUID,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """
    Return all members for a given project.
    """

    project_exists = (
        db.query(models.ProjectMember)
        .filter(
            models.ProjectMember.project_id == project_id,
            models.ProjectMember.user_id == current_user.id,
        )
        .first()
    )
    if not project_exists:
        raise HTTPException(status_code=404, detail="Project not found or not accessible")

    rows = (
        db.query(
            models.ProjectMember.id.label("membership_id"),
            models.User.id.label("user_id"),
            models.User.full_name,
            models.User.email,
            models.User.phone_number,
            models.ProjectRole.key.label("role_key"),
            models.ProjectRole.name.label("role_name"),
        )
        .join(
            models.ProjectMember,
            models.ProjectMember.user_id == models.User.id,
        )
        .outerjoin(
            models.ProjectRole,
            models.ProjectRole.id == models.ProjectMember.project_role_id,
        )
        .filter(models.ProjectMember.project_id == project_id)
        .all()
    )

    return [
        schemas.ProjectMemberDetail(
            membership_id=row.membership_id,
            user_id=row.user_id,
            full_name=row.full_name,
            email=row.email,
            phone_number=row.phone_number,
            role_key=row.role_key,
            role_name=row.role_name,
        )
        for row in rows
    ]


# ---------- MEMBER ROLE MANAGEMENT ----------


class ProjectMemberRoleUpdate(BaseModel):
    role_key: str  # 'PROJECT_OWNER' | 'PROJECT_CO_OWNER' | 'PROJECT_TEAM_MEMBER'


@router.post(
    "/projects/{project_id}/members/{member_id}/role",
    response_model=schemas.ProjectMemberDetail,
)
def update_project_member_role(
    project_id: UUID,
    member_id: int,
    payload: ProjectMemberRoleUpdate = Body(...),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """
    Change a member's project role (Owner / Co-Owner / Team Member).

    Rules:
    - Only Owner or Co-Owner can call this.
    - Only Owner can:
        * Promote to Co-Owner
        * Transfer ownership (make someone else Owner)
    - At most 1 Owner and 1 Co-Owner per project.
    """

    # 1) Ensure current user belongs to this project
    current_member, current_project_role = get_member_and_role(db, project_id, current_user.id)
    current_role_key = current_project_role.key if current_project_role else None

    if current_role_key not in {"PROJECT_OWNER", "PROJECT_CO_OWNER"}:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to manage member roles.",
        )

    # 2) Resolve target role
    target_role_key = payload.role_key.strip().upper()

    if target_role_key not in {
        "PROJECT_OWNER",
        "PROJECT_CO_OWNER",
        "PROJECT_TEAM_MEMBER",
    }:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid role_key. Must be PROJECT_OWNER, PROJECT_CO_OWNER, or PROJECT_TEAM_MEMBER.",
        )

    target_project_role = get_project_role_by_key(db, target_role_key)

    # 3) Load target member row
    target_member = (
        db.query(models.ProjectMember)
        .filter(
            models.ProjectMember.id == member_id,
            models.ProjectMember.project_id == project_id,
        )
        .first()
    )
    if not target_member:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project member not found.",
        )

    is_self_target = (target_member.user_id == current_user.id)

    # 4) Apply business rules

    if target_role_key == "PROJECT_OWNER":
        # Only current Owner can transfer ownership
        if current_role_key != "PROJECT_OWNER":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only the Project Owner can transfer ownership.",
            )

        # Find existing owner
        existing_owner = (
            db.query(models.ProjectMember, models.ProjectRole)
            .join(models.ProjectRole, models.ProjectMember.project_role_id == models.ProjectRole.id)
            .filter(
                models.ProjectMember.project_id == project_id,
                models.ProjectRole.key == "PROJECT_OWNER",
            )
            .first()
        )

        co_project_role = (
            db.query(models.ProjectRole)
            .filter(models.ProjectRole.key == "PROJECT_CO_OWNER")
            .first()
        )
        if not co_project_role:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="PROJECT_CO_OWNER role not configured.",
            )

        if existing_owner:
            prev_owner_member, _ = existing_owner
            if prev_owner_member.id != target_member.id:
                prev_owner_member.project_role_id = co_project_role.id
                if hasattr(prev_owner_member, "role_name"):
                    prev_owner_member.role_name = "Co-Owner"

        target_member.project_role_id = target_project_role.id
        if hasattr(target_member, "role_name"):
            target_member.role_name = "Project Owner"

    elif target_role_key == "PROJECT_CO_OWNER":
        # Only Owner can promote to Co-Owner
        if current_role_key != "PROJECT_OWNER":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only the Project Owner can assign a Co-Owner.",
            )

        # Ensure there isn't already a Co-Owner
        existing_co = (
            db.query(models.ProjectMember, models.ProjectRole)
            .join(models.ProjectRole, models.ProjectMember.project_role_id == models.ProjectRole.id)
            .filter(
                models.ProjectMember.project_id == project_id,
                models.ProjectRole.key == "PROJECT_CO_OWNER",
            )
            .first()
        )
        if existing_co and existing_co[0].id != target_member.id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="This project already has a Co-Owner.",
            )

        target_member.project_role_id = target_project_role.id
        if hasattr(target_member, "role_name"):
            target_member.role_name = "Co-Owner"

    elif target_role_key == "PROJECT_TEAM_MEMBER":
        # Owner & Co-Owner can set Team Member roles
        if current_role_key not in {"PROJECT_OWNER", "PROJECT_CO_OWNER"}:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not have permission to change member roles.",
            )

        # Protect against removing the only Owner without transfer
        if is_self_target and current_role_key == "PROJECT_OWNER":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Transfer ownership to another member before removing yourself as Owner.",
            )

        target_member.project_role_id = target_project_role.id
        if hasattr(target_member, "role_name"):
            target_member.role_name = "Team Member"

    db.add(target_member)
    db.commit()

    # Reload with user + role info to return consistent DTO
    row = (
        db.query(
            models.User.id.label("user_id"),
            models.User.full_name,
            models.User.email,
            models.User.phone_number,
            models.ProjectRole.key.label("role_key"),
            models.ProjectRole.name.label("role_name"),
        )
        .join(
            models.ProjectMember,
            models.ProjectMember.user_id == models.User.id,
        )
        .outerjoin(
            models.ProjectRole,
            models.ProjectRole.id == models.ProjectMember.project_role_id,
        )
        .filter(
            models.ProjectMember.id == member_id,
            models.ProjectMember.project_id == project_id,
        )
        .first()
    )

    if not row:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to reload updated project member.",
        )

    return schemas.ProjectMemberDetail(
        user_id=row.user_id,
        full_name=row.full_name,
        email=row.email,
        phone_number=row.phone_number,
        role_key=row.role_key,
        role_name=row.role_name,
    )

# ---------- ACTIVITY CATALOG + SCHEDULING ----------


@router.get(
    "/activities",
    response_model=List[schemas.ActivityDefinitionRead],
)
def list_activities(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """
    List all activity definitions (global catalog + custom).
    """
    rows = (
        db.query(models.Activity)
        .order_by(models.Activity.name.asc())
        .all()
    )
    return rows


@router.post(
    "/activities",
    response_model=schemas.ActivityDefinitionRead,
)
def create_activity_definition(
    payload: schemas.ActivityDefinitionCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """
    Create a new activity definition in the catalog (custom activity).
    """
    activity = models.Activity(
        name=payload.name,
        description=payload.description,
        is_custom=True,
        created_by_id=current_user.id,
    )
    db.add(activity)

    log_action(
        db=db,
        user_id=current_user.id,
        action="ACTIVITY_DEFINITION_CREATED",
        entity_type="Activity",
        entity_id=activity.id,
        project_id=None,
        metadata={"name": activity.name},
    )

    db.commit()
    db.refresh(activity)
    return activity


@router.get(
    "/projects/{project_id}/activity-schedules",
    response_model=List[schemas.ActivityScheduleRead],
)
def list_activity_schedules_for_project(
    project_id: UUID,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """
    List all scheduled activities for a project, ordered by scheduled_start_date.
    """
    membership = (
        db.query(models.ProjectMember)
        .filter(
            models.ProjectMember.project_id == project_id,
            models.ProjectMember.user_id == current_user.id,
        )
        .first()
    )
    if not membership:
        raise HTTPException(status_code=404, detail="Project not found or not accessible")

    rows = (
        db.query(
            models.ActivitySchedule,
            models.Activity,
        )
        .join(models.Activity, models.ActivitySchedule.activity_id == models.Activity.id)
        .filter(models.ActivitySchedule.project_id == project_id)
        .order_by(
            models.ActivitySchedule.scheduled_start_date.asc(),
            models.Activity.name.asc(),
        )
        .all()
    )

    result: List[schemas.ActivityScheduleRead] = []
    for sched, activity in rows:
        result.append(
            schemas.ActivityScheduleRead(
                id=sched.id,
                project_id=sched.project_id,
                activity_id=sched.activity_id,
                activity_name=activity.name,
                description=activity.description,
                project_member_id=sched.project_member_id,
                scheduled_start_date=sched.scheduled_start_date,
                scheduled_end_date=sched.scheduled_end_date,
                actual_start_date=sched.actual_start_date,
                actual_end_date=sched.actual_end_date,
                status=sched.status.value if sched.status else None,
            )
        )

    return result


@router.post(
    "/projects/{project_id}/activity-schedules",
    response_model=schemas.ActivityScheduleRead,
)
def create_activity_schedule(
    project_id: UUID,
    payload: schemas.ActivityScheduleItemCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """
    Schedule a catalog activity onto a project.
    """

    membership = (
        db.query(models.ProjectMember)
        .filter(
            models.ProjectMember.project_id == project_id,
            models.ProjectMember.user_id == current_user.id,
        )
        .first()
    )
    if not membership:
        raise HTTPException(status_code=404, detail="Project not found or not accessible")

    project = db.query(models.Project).filter(models.Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    activity = (
        db.query(models.Activity)
        .filter(models.Activity.id == payload.activity_id)
        .first()
    )
    if not activity:
        raise HTTPException(status_code=400, detail="Invalid activity_id")

    assigned_pm = None
    if payload.project_member_id is not None:
        assigned_pm = (
            db.query(models.ProjectMember)
            .filter(
                models.ProjectMember.id == payload.project_member_id,
                models.ProjectMember.project_id == project_id,
            )
            .first()
        )
        if not assigned_pm:
            raise HTTPException(
                status_code=400,
                detail="Invalid project_member_id for this project",
            )

    sched = models.ActivitySchedule(
        project_id=project_id,
        activity_id=activity.id,
        project_member_id=assigned_pm.id if assigned_pm else None,
        scheduled_start_date=payload.scheduled_start_date,
        scheduled_end_date=payload.scheduled_end_date,
        status=models.ActivityStatus.SCHEDULED,
    )
    db.add(sched)
    db.flush()

    log_action(
        db=db,
        user_id=current_user.id,
        action="ACTIVITY_SCHEDULE_CREATED",
        entity_type="ActivitySchedule",
        entity_id=sched.id,
        project_id=project_id,
        metadata={
            "activity_name": activity.name,
            "scheduled_start_date": str(sched.scheduled_start_date),
            "scheduled_end_date": str(sched.scheduled_end_date)
            if sched.scheduled_end_date
            else None,
        },
    )

    db.commit()
    db.refresh(sched)

    return schemas.ActivityScheduleRead(
        id=sched.id,
        project_id=sched.project_id,
        activity_id=sched.activity_id,
        activity_name=activity.name,
        description=activity.description,
        project_member_id=sched.project_member_id,
        scheduled_start_date=sched.scheduled_start_date,
        scheduled_end_date=sched.scheduled_end_date,
        actual_start_date=sched.actual_start_date,
        actual_end_date=sched.actual_end_date,
        status=sched.status.value if sched.status else None,
    )


# GET catalog of activities (DB stored)
@router.get("/projects/{project_id}/activities/catalog")
def get_activity_catalog(
    project_id: UUID,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    # user must be a member of the project
    exists = (
        db.query(models.ProjectMember)
        .filter(
            models.ProjectMember.project_id == project_id,
            models.ProjectMember.user_id == current_user.id,
        )
        .first()
    )
    if not exists:
        raise HTTPException(status_code=403, detail="Not a project member.")

    items = (
        db.query(models.Activity)
        .order_by(models.Activity.name.asc())
        .all()
    )

    return [
        {
            "id": str(a.id),
            "name": a.name,
            "description": a.description,
            "is_custom": a.is_custom,
        }
        for a in items
    ]


@router.get("/projects/{project_id}/activities")
def list_project_activities(
    project_id: UUID,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """
    Return all scheduled activities for this project, in the shape
    expected by the frontend `Activity` interface:
      {
        id: string,
        project_id: string,
        project_member_id?: number,
        title: string,
        description?: string,
        scheduled_date?: string (ISO),
        status?: string,
        completed_at?: string (ISO)
      }
    """

    # Ensure the current user is a member of the project
    membership = (
        db.query(models.ProjectMember)
        .filter(
            models.ProjectMember.project_id == project_id,
            models.ProjectMember.user_id == current_user.id,
        )
        .first()
    )
    if not membership:
        raise HTTPException(status_code=404, detail="Project not found or not accessible")

    # Join ActivitySchedule with Activity to pull the catalog info
    rows = (
        db.query(
            models.ActivitySchedule,
            models.Activity.name.label("activity_name"),
            models.Activity.description.label("activity_description"),
        )
        .join(
            models.Activity,
            models.Activity.id == models.ActivitySchedule.activity_id,
        )
        .filter(models.ActivitySchedule.project_id == project_id)
        .order_by(models.ActivitySchedule.scheduled_start_date.asc())
        .all()
    )

    activities: list[dict] = []
    for sched, activity_name, activity_description in rows:
        activities.append(
            {
                "id": str(sched.id),
                "project_id": str(sched.project_id),
                "project_member_id": sched.project_member_id,
                "title": activity_name,
                "description": activity_description,
                "scheduled_date": (
                    sched.scheduled_start_date.isoformat()
                    if sched.scheduled_start_date
                    else None
                ),
                "status": (
                    sched.status.value if hasattr(sched.status, "value") else sched.status
                ),
                "completed_at": (
                    sched.actual_end_date.isoformat()
                    if sched.actual_end_date
                    else None
                ),
            }
        )

    return activities


# 🔹 POST create scheduled activity (with optional new custom Activity)
@router.post("/projects/{project_id}/activities")
def create_scheduled_activity(
    project_id: UUID,
    payload: schemas.ActivityCreatePayload,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    # 0. Confirm membership
    membership = (
        db.query(models.ProjectMember)
        .filter(
            models.ProjectMember.project_id == project_id,
            models.ProjectMember.user_id == current_user.id,
        )
        .first()
    )
    if not membership:
        raise HTTPException(status_code=403, detail="Not a project member.")

    # 1. Resolve or create the Activity
    activity_id: UUID | None = None

    # Case A: create a new custom activity
    create_custom = (
        payload.title.startswith("custom_") or payload.activity_id is None
    )

    if create_custom:
        new_activity = models.Activity(
            name=payload.title,
            description=payload.description,
            is_custom=True,
            created_by_id=current_user.id,
        )
        db.add(new_activity)
        db.flush()  # 🔑 get new_activity.id without committing yet
        activity_id = new_activity.id
    else:
        # Case B: use existing activity_id from payload
        activity = (
            db.query(models.Activity)
            .filter(models.Activity.id == payload.activity_id)
            .first()
        )
        if not activity:
            raise HTTPException(
                status_code=400,
                detail=f"Activity {payload.activity_id} not found",
            )
        activity_id = activity.id

    # 2. Who is this scheduled for?
    # If no project_member_id provided, default to the current membership.id
    assignee_member_id = payload.project_member_id or membership.id

    # 3. Create the scheduled row (now with a real activity_id)
    schedule = models.ActivitySchedule(
        project_id=project_id,
        activity_id=activity_id,  # ✅ no longer None
        project_member_id=assignee_member_id,  # assigned to someone on the project
        scheduled_start_date=payload.scheduled_date,
        scheduled_end_date=None,
        status=models.ActivityStatus.SCHEDULED,
    )

    db.add(schedule)
    db.commit()
    db.refresh(schedule)

    return {
        "id": str(schedule.id),
        "title": payload.title,
        "scheduled_date": str(schedule.scheduled_start_date),
        "status": schedule.status.value,
    }


# ---------- CHECK-INS ----------


@router.post(
    "/projects/{project_id}/activities/{activity_id}/checkin",
)
def check_in_to_activity(
    project_id: UUID,
    activity_id: UUID,
    payload: Dict[str, Any] = Body(default={}),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """
    Check in the current user to a scheduled activity.

    NOTE: activity_id here refers to ActivitySchedule.id (scheduled row).
    """

    membership = (
        db.query(models.ProjectMember)
        .filter(
            models.ProjectMember.project_id == project_id,
            models.ProjectMember.user_id == current_user.id,
        )
        .first()
    )
    if not membership:
        raise HTTPException(status_code=404, detail="Project not found or not accessible")

    sched = (
        db.query(models.ActivitySchedule)
        .filter(
            models.ActivitySchedule.id == activity_id,
            models.ActivitySchedule.project_id == project_id,
        )
        .first()
    )
    if not sched:
        raise HTTPException(status_code=404, detail="Activity schedule not found")

    # Close any open check-ins for this member on this project
    now = datetime.utcnow()
    open_checkins = (
        db.query(models.MemberCheckIn)
        .filter(
            models.MemberCheckIn.project_id == project_id,
            models.MemberCheckIn.project_member_id == membership.id,
            models.MemberCheckIn.check_out_time.is_(None),
        )
        .all()
    )
    for oc in open_checkins:
        oc.check_out_time = now

    notes = payload.get("notes")

    checkin = models.MemberCheckIn(
        project_id=project_id,
        project_member_id=membership.id,
        activity_schedule_id=sched.id,
        check_in_time=now,
        notes=notes,
    )
    db.add(checkin)

    log_action(
        db=db,
        user_id=current_user.id,
        action="CHECK_IN",
        entity_type="MemberCheckIn",
        entity_id=checkin.id,
        project_id=project_id,
        metadata={
            "activity_schedule_id": str(sched.id),
            "notes": notes,
        },
    )

    db.commit()
    db.refresh(checkin)

    return {
        "id": str(checkin.id),
        "project_id": str(checkin.project_id),
        "project_member_id": checkin.project_member_id,
        "activity_schedule_id": str(checkin.activity_schedule_id)
        if checkin.activity_schedule_id
        else None,
        "check_in_time": checkin.check_in_time.isoformat(),
        "check_out_time": checkin.check_out_time.isoformat()
        if checkin.check_out_time
        else None,
        "notes": checkin.notes,
    }


@router.post(
    "/checkins/{checkin_id}/checkout",
)
def check_out(
    checkin_id: UUID,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """
    Check out of a previously opened check-in.
    """

    checkin = (
        db.query(models.MemberCheckIn)
        .filter(models.MemberCheckIn.id == checkin_id)
        .first()
    )
    if not checkin:
        raise HTTPException(status_code=404, detail="Check-in not found")

    membership = (
        db.query(models.ProjectMember)
        .filter(
            models.ProjectMember.id == checkin.project_member_id,
            models.ProjectMember.user_id == current_user.id,
        )
        .first()
    )
    if not membership:
        raise HTTPException(status_code=403, detail="Not authorized to check out this entry")

    if checkin.check_out_time is not None:
        return {
            "id": str(checkin.id),
            "project_id": str(checkin.project_id),
            "project_member_id": checkin.project_member_id,
            "activity_schedule_id": str(checkin.activity_schedule_id)
            if checkin.activity_schedule_id
            else None,
            "check_in_time": checkin.check_in_time.isoformat(),
            "check_out_time": checkin.check_out_time.isoformat(),
            "notes": checkin.notes,
        }

    now = datetime.utcnow()
    checkin.check_out_time = now

    log_action(
        db=db,
        user_id=current_user.id,
        action="CHECK_OUT",
        entity_type="MemberCheckIn",
        entity_id=checkin.id,
        project_id=checkin.project_id,
        metadata={
            "activity_schedule_id": str(checkin.activity_schedule_id)
            if checkin.activity_schedule_id
            else None
        },
    )

    db.commit()
    db.refresh(checkin)

    return {
        "id": str(checkin.id),
        "project_id": str(checkin.project_id),
        "project_member_id": checkin.project_member_id,
        "activity_schedule_id": str(checkin.activity_schedule_id)
        if checkin.activity_schedule_id
        else None,
        "check_in_time": checkin.check_in_time.isoformat(),
        "check_out_time": checkin.check_out_time.isoformat()
        if checkin.check_out_time
        else None,
        "notes": checkin.notes,
    }

@router.post(
    "/projects/{project_id}/activity-schedules/{activity_schedule_id}/assignments",
    response_model=schemas.ActivityScheduleRead,
)
def assign_activity(
    project_id: UUID,
    activity_schedule_id: UUID,
    payload: schemas.ActivityAssignmentCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    # ✅ permission: owner/co-owner
    membership = (
        db.query(models.ProjectMember)
        .options(joinedload(models.ProjectMember.project_role))
        .filter(
            models.ProjectMember.project_id == project_id,
            models.ProjectMember.user_id == current_user.id
        )
        .first()
    )
    if not membership or membership.project_role.key not in ("PROJECT_OWNER", "PROJECT_CO_OWNER"):
        raise HTTPException(status_code=403, detail="Not authorized.")

    # Find the activity schedule with eager loading
    activity_schedule = (
        db.query(models.ActivitySchedule)
        .options(
            joinedload(models.ActivitySchedule.activity),  # 👈 Add this
            joinedload(models.ActivitySchedule.project_member)  # 👈 And this if needed
        )
        .filter(
            models.ActivitySchedule.id == activity_schedule_id,
            models.ActivitySchedule.project_id == project_id
        )
        .first()
    )
    if not activity_schedule:
        raise HTTPException(status_code=404, detail="Activity schedule not found.")

    # Validate target membership belongs to same project
    target_member = (
        db.query(models.ProjectMember)
        .filter(
            models.ProjectMember.id == payload.membership_id,
            models.ProjectMember.project_id == project_id
        )
        .first()
    )
    if not target_member:
        raise HTTPException(status_code=404, detail="Member not found.")

    # Update the activity_schedule with the assigned member
    activity_schedule.project_member_id = payload.membership_id
    
    db.commit()
    db.refresh(activity_schedule)
    return activity_schedule

# ---------- MESSAGES: list, create, mark read ----------

@router.get(
    "/projects/{project_id}/messages",
    response_model=List[schemas.ProjectMessageRead],
)
def get_project_messages(
    project_id: UUID,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
    limit: int = Query(50, ge=1, le=200),
    before: Optional[datetime] = Query(None),
):
    """
    Paginated list of messages for a project.
    - Returns latest messages first by default.
    """

    membership = (
        db.query(models.ProjectMember)
        .filter(
            models.ProjectMember.project_id == project_id,
            models.ProjectMember.user_id == current_user.id,
        )
        .first()
    )
    if not membership:
        raise HTTPException(status_code=404, detail="Project not found or not accessible")

    q = (
        db.query(models.Message, models.User)
        .outerjoin(models.User, models.Message.sender_id == models.User.id)
        .filter(models.Message.project_id == project_id)
        .order_by(models.Message.created_at.desc())
    )

    if before is not None:
        q = q.filter(models.Message.created_at < before)

    rows = q.limit(limit).all()

    results: List[schemas.ProjectMessageRead] = []
    for message, user in rows:
        sender_name = None
        if user:
            sender_name = user.full_name or user.email

        attachments = [
            schemas.MessageAttachmentRead.from_orm(att)
            for att in message.attachments
        ]

        results.append(
            schemas.ProjectMessageRead(
                id=message.id,
                project_id=message.project_id,
                sender_id=message.sender_id,
                sender_name=sender_name,
                content=message.content,
                message_type=message.message_type,
                created_at=message.created_at,
                attachments=attachments,
            )
        )

    return results


@router.post(
    "/projects/{project_id}/messages",
    response_model=schemas.ProjectMessageRead,
)
def create_project_message(
    project_id: UUID,
    payload: schemas.ProjectMessageCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """
    Create a new user message in a project.
    (Attachments will come from a separate upload flow later.)
    """

    membership = (
        db.query(models.ProjectMember)
        .filter(
            models.ProjectMember.project_id == project_id,
            models.ProjectMember.user_id == current_user.id,
        )
        .first()
    )
    if not membership:
        raise HTTPException(status_code=404, detail="Project not found or not accessible")

    project = db.query(models.Project).filter(models.Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    message = models.Message(
        project_id=project_id,
        sender_id=current_user.id,
        content=payload.content,
        message_type="user",
    )
    db.add(message)
    db.flush()

    log_action(
        db=db,
        user_id=current_user.id,
        action="MESSAGE_SENT",
        entity_type="Message",
        entity_id=message.id,
        project_id=project_id,
        metadata={"content_preview": message.content[:120]},
    )

    db.commit()
    db.refresh(message)

    sender_name = current_user.full_name or current_user.email
    return schemas.ProjectMessageRead(
        id=message.id,
        project_id=message.project_id,
        sender_id=message.sender_id,
        sender_name=sender_name,
        content=message.content,
        message_type=message.message_type,
        created_at=message.created_at,
        attachments=[],
    )


@router.post(
    "/projects/{project_id}/messages/read",
)
def mark_project_messages_read(
    project_id: UUID,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """
    Mark all messages in a project as read for the current user.
    """

    membership = (
        db.query(models.ProjectMember)
        .filter(
            models.ProjectMember.project_id == project_id,
            models.ProjectMember.user_id == current_user.id,
        )
        .first()
    )
    if not membership:
        raise HTTPException(status_code=404, detail="Project not found or not accessible")

    existing_reads_subq = (
        db.query(models.MessageRead.message_id)
        .filter(models.MessageRead.user_id == current_user.id)
        .subquery()
    )

    unread_messages = (
        db.query(models.Message.id)
        .filter(
            models.Message.project_id == project_id,
            models.Message.sender_id != current_user.id,
            ~models.Message.id.in_(existing_reads_subq),
        )
        .all()
    )

    now = datetime.utcnow()
    created_count = 0

    for (message_id,) in unread_messages:
        read = models.MessageRead(
            message_id=message_id,
            user_id=current_user.id,
            read_at=now,
        )
        db.add(read)
        created_count += 1

    if created_count > 0:
        log_action(
            db=db,
            user_id=current_user.id,
            action="MESSAGES_MARKED_READ",
            entity_type="Message",
            entity_id=str(project_id),
            project_id=project_id,
            metadata={"messages_marked": created_count},
        )

    db.commit()

    return {
        "project_id": str(project_id),
        "messages_marked": created_count,
    }

@router.post("/upload")
async def upload_project_document(
    project_id: str,
    file: UploadFile = File(...),
    storage: StorageService = Depends(get_storage_service),
):
    key = f"projects/{project_id}/docs/{file.filename}"

    url = storage.upload_file(
        key=key,
        file_obj=file.file,
        content_type=file.content_type or "application/octet-stream",
    )

    # here you'd create the ProjectDocument DB row using `key`, `url`, etc.
    # ...
    return {"url": url}

@router.get("/{project_id}/text-notes", response_model=List[schemas.ProjectTextNoteRead])
def list_project_text_notes(
    project_id: UUID,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    project = (
        db.query(models.Project)
        .filter(models.Project.id == project_id)
        .first()
    )
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    notes = (
        db.query(models.ProjectTextNote)
        .filter(models.ProjectTextNote.project_id == project_id)
        .order_by(models.ProjectTextNote.created_at.desc())
        .all()
    )
    return notes


@router.post(
    "/{project_id}/text-notes",
    response_model=schemas.ProjectTextNoteRead,
    status_code=201,
)
def create_project_text_note(
    project_id: UUID,
    payload: schemas.ProjectTextNoteCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    project = (
        db.query(models.Project)
        .filter(models.Project.id == project_id)
        .first()
    )
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    note = models.ProjectTextNote(
        project_id=project_id,
        title=payload.title,
        content=payload.content,
        created_by_id=current_user.id,
    )
    db.add(note)
    db.commit()
    db.refresh(note)
    return note


@router.patch(
    "/{project_id}/text-notes/{note_id}",
    response_model=schemas.ProjectTextNoteRead,
)
def update_project_text_note(
    project_id: UUID,
    note_id: UUID,
    payload: schemas.ProjectTextNoteUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    note = (
        db.query(models.ProjectTextNote)
        .filter(
            models.ProjectTextNote.id == note_id,
            models.ProjectTextNote.project_id == project_id,
        )
        .first()
    )

    if not note:
        raise HTTPException(status_code=404, detail="Note not found")

    if payload.title is not None:
        note.title = payload.title
    if payload.content is not None:
        note.content = payload.content

    db.commit()
    db.refresh(note)
    return note


@router.delete(
    "/{project_id}/text-notes/{note_id}",
    status_code=204,
)
def delete_project_text_note(
    project_id: UUID,
    note_id: UUID,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    note = (
        db.query(models.ProjectTextNote)
        .filter(
            models.ProjectTextNote.id == note_id,
            models.ProjectTextNote.project_id == project_id,
        )
        .first()
    )

    if not note:
        raise HTTPException(status_code=404, detail="Note not found")

    db.delete(note)
    db.commit()
    
    