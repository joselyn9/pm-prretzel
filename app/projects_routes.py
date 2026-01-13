# app/project_routes.py
from __future__ import annotations

from datetime import date, datetime, timezone
from typing import Any, Dict, List, Optional
from uuid import UUID


from fastapi import (
    APIRouter,
    Body,
    Depends,
    HTTPException,
    status,
)
from pydantic import BaseModel
from sqlalchemy import func as sa_func
from sqlalchemy.orm import Session, joinedload

from app.dependencies.storage import get_storage_service
from app.services.storage import StorageService

from app.schemas import AttendanceOut
from app.deps import get_db, get_current_user
from app import schemas, models
from app.models import ProjectAttendance, ProjectMember

from app.services.activity_service import (
    apply_schedule_status_rules, check_in_activity, check_out_activity
)
from app.services.project_service import (
    compute_project_progress_percent,
    update_project_progress_fields,
)

router = APIRouter()


# ---------- Helpers ----------
def coerce_uuid(value) -> UUID:
    if value is None:
        raise ValueError("missing")
    if isinstance(value, UUID):
        return value
    return UUID(str(value))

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

def capitalize_project_name(name: str) -> str:
    """
    Capitalize the first letter of each word in the project name.
    Handles edge cases like empty strings, None, and preserves existing formatting.
    """
    if not name or not isinstance(name, str):
        return name
    
    # Use title() for basic capitalization, which capitalizes first letter of each word
    return name.title()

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
    key: str | None,
    name: str | None,
    current_user: models.User,
    membership_id: int | None = None,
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

    # ---- today's activities ----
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

    # ---- unread messages flag ----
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
    if getattr(project, "status_ref", None) is not None and getattr(project.status_ref, "key", None):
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
        membership_id=membership_id,
        project_id=project.id,
        project_name=project.name,
        description=project.description,
        status=status_key,
        key=key,
        name=name,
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
    try:
        address = payload.get("address") or {}

        address_line1 = address.get("line1") or address.get("address1") or payload.get("address_line1")
        address_line2 = address.get("line2") or address.get("address2") or payload.get("address_line2")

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

        name = (
            payload.get("project_name_final")
            or payload.get("project_name")
            or payload.get("name")
            or address_line1
            or "Untitled project"
        )
        
        name = capitalize_project_name(name)
        
        description = (
            payload.get("description")
            or payload.get("summary")
            or payload.get("project_summary")
            or ""
        )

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
        db.flush()

        owner_project_role = get_project_role_by_key(db, "PROJECT_OWNER")

        member = models.ProjectMember(
            project_id=project.id,
            user_id=current_user.id,
            project_role_id=owner_project_role.id,
        )
        if hasattr(member, "name"):
            member.name = "Project Owner"

        db.add(member)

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
    
    except Exception as e:
        print(f"❌ CREATE PROJECT ERROR: {e}")
        import traceback
        traceback.print_exc()
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail=f"Failed to create project: {str(e)}"
        )

@router.get("/projects/my", response_model=List[schemas.ProjectWithRoleSummary])
def list_my_projects(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    rows = (
        db.query(
            models.ProjectMember.id.label("membership_id"),
            models.Project,
            models.ProjectRole.key.label("key"),
            models.ProjectRole.name.label("name"),
        )
        .join(models.Project, models.ProjectMember.project_id == models.Project.id)
        .outerjoin(models.ProjectRole, models.ProjectRole.id == models.ProjectMember.project_role_id)
        .filter(models.ProjectMember.user_id == current_user.id)
        .order_by(models.Project.created_at.desc())
        .all()
    )

    summaries: list[schemas.ProjectWithRoleSummary] = []
    for membership_id, project, key, name in rows:
        summaries.append(
            build_project_summary(
                db=db,
                project=project,
                key=key,
                name=name,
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
            models.ProjectRole.key.label("key"),
            models.ProjectRole.name.label("name"),
        )
        .join(models.Project, models.ProjectMember.project_id == models.Project.id)
        .outerjoin(models.ProjectRole, models.ProjectRole.id == models.ProjectMember.project_role_id)
        .filter(
            models.Project.id == project_id,
            models.ProjectMember.user_id == current_user.id,
        )
        .first()
    )

    if not row:
        raise HTTPException(status_code=404, detail="Project not found or not accessible")

    membership_id, project, key, name = row

    return build_project_summary(
        db=db,
        project=project,
        key=key,
        name=name,
        current_user=current_user,
        membership_id=membership_id,
    )


@router.patch("/projects/{project_id}", response_model=schemas.ProjectWithRoleSummary)
def update_project(
    project_id: UUID,
    payload: schemas.ProjectUpdateRequest,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    row = (
        db.query(
            models.Project,
            models.ProjectRole.key.label("key"),
            models.ProjectRole.name.label("name"),
        )
        .join(models.ProjectMember, models.ProjectMember.project_id == models.Project.id)
        .outerjoin(models.ProjectRole, models.ProjectRole.id == models.ProjectMember.project_role_id)
        .filter(
            models.Project.id == project_id,
            models.ProjectMember.user_id == current_user.id,
        )
        .first()
    )

    if not row:
        raise HTTPException(status_code=404, detail="Project not found or not accessible")

    project, key, name = row

    changes: Dict[str, Dict[str, Any]] = {}

    def apply(field: str, new_value: Any):
        if new_value is None:
            return
        old_value = getattr(project, field, None)
        if new_value != old_value:
            setattr(project, field, new_value)
            changes[field] = {"old": old_value, "new": new_value}

    name_to_apply = payload.name or getattr(payload, "project_name", None)
    if name_to_apply:
        name_to_apply = capitalize_project_name(name_to_apply)
    apply("name", name_to_apply)
    apply("description", payload.description)

    if hasattr(payload, "address_line1"):
        apply("address_line1", payload.address_line1)
    if hasattr(payload, "address_line2"):
        apply("address_line2", payload.address_line2)

    apply("city", payload.city)
    apply("state", payload.state)
    apply("postal_code", payload.postal_code)

    if hasattr(payload, "project_type"):
        apply("project_type", payload.project_type)

    if getattr(payload, "end_date", None) is not None:
        try:
            new_end_date = _to_date(payload.end_date)
        except ValueError as e:
            raise HTTPException(status_code=400, detail=str(e))

        old_end_date = getattr(project, "end_date", None)
        if new_end_date != old_end_date:
            project.end_date = new_end_date
            changes["end_date"] = {
                "old": old_end_date.isoformat() if old_end_date else None,
                "new": new_end_date.isoformat() if new_end_date else None,
            }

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

        if status_key != old_status:
            changes["status"] = {"old": old_status, "new": status_key}
        if old_status_id != new_status_id:
            changes["status_id"] = {"old": old_status_id, "new": new_status_id}

    if changes:
        log_action(
            db=db,
            user_id=current_user.id,
            action="PROJECT_UPDATED",
            entity_type="Project",
            entity_id=project.id,
            project_id=project.id,
            metadata={"changes": changes},
        )

    db.commit()
    db.refresh(project)

    return build_project_summary(
        db=db,
        project=project,
        key=key,
        name=name,
        current_user=current_user,
    )
    
@router.post("/projects/{project_id}/activities/{activity_id}/checkin", response_model=AttendanceOut)
def api_check_in(
    project_id: UUID,
    activity_id: UUID,
    db: Session = Depends(get_db),
    user=Depends(get_current_user),
):
    raw_user_id = getattr(user, "id", None) or getattr(user, "user_id", None) or getattr(user, "sub", None)
    try:
        user_uuid = coerce_uuid(raw_user_id)
    except Exception:
        raise HTTPException(status_code=401, detail=f"Unauthenticated: invalid user id ({raw_user_id})")

    membership = (
        db.query(ProjectMember)
        .filter(ProjectMember.project_id == project_id, ProjectMember.user_id == user_uuid)
        .first()
    )
    if not membership:
        raise HTTPException(status_code=403, detail="You are not a member of this project")

    return check_in_activity(db, project_id, activity_id, membership.id)


@router.post("/projects/{project_id}/activities/{activity_id}/checkout", response_model=AttendanceOut)
def api_check_out(
    project_id: UUID,
    activity_id: UUID,
    db: Session = Depends(get_db),
    user=Depends(get_current_user),
):
    raw_user_id = getattr(user, "id", None) or getattr(user, "user_id", None) or getattr(user, "sub", None)
    try:
        user_uuid = coerce_uuid(raw_user_id)
    except Exception:
        raise HTTPException(status_code=401, detail=f"Unauthenticated: invalid user id ({raw_user_id})")

    membership = (
        db.query(ProjectMember)
        .filter(ProjectMember.project_id == project_id, ProjectMember.user_id == user_uuid)
        .first()
    )
    if not membership:
        raise HTTPException(status_code=403, detail="You are not a member of this project")

    return check_out_activity(db, project_id, activity_id, membership.id)

@router.get("/projects/{project_id}/attendance/active")
def api_active_attendance(project_id: str, db: Session = Depends(get_db), user=Depends(get_current_user)):
    rows = db.query(ProjectAttendance).filter(
        ProjectAttendance.project_id == project_id,
        ProjectAttendance.checked_out_at.is_(None),
    ).all()

    # Return simple shape for frontend:
    return [
        {
            "activity_schedule_id": r.activity_schedule_id,
            "member_id": r.member_id,
            "checked_in_at": r.checked_in_at,
        }
        for r in rows
    ]

# ---------- ACTIVITY CATALOG + SCHEDULING ----------


@router.get("/projects/{project_id}/activity-schedules", response_model=List[schemas.ActivityScheduleRead])
def list_activity_schedules_for_project(
    project_id: UUID,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    membership = (
        db.query(models.ProjectMember)
        .filter(models.ProjectMember.project_id == project_id, models.ProjectMember.user_id == current_user.id)
        .first()
    )
    if not membership:
        raise HTTPException(status_code=404, detail="Project not found or not accessible")

    rows = (
        db.query(models.ActivitySchedule, models.Activity)
        .join(models.Activity, models.ActivitySchedule.activity_id == models.Activity.id)
        .filter(models.ActivitySchedule.project_id == project_id)
        .order_by(models.ActivitySchedule.scheduled_start_date.asc(), models.Activity.name.asc())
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


@router.post("/projects/{project_id}/activity-schedules", response_model=schemas.ActivityScheduleRead)
def create_activity_schedule(
    project_id: UUID,
    payload: schemas.ActivityScheduleItemCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    membership = (
        db.query(models.ProjectMember)
        .filter(models.ProjectMember.project_id == project_id, models.ProjectMember.user_id == current_user.id)
        .first()
    )
    if not membership:
        raise HTTPException(status_code=404, detail="Project not found or not accessible")

    project = db.query(models.Project).filter(models.Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    activity = db.query(models.Activity).filter(models.Activity.id == payload.activity_id).first()
    if not activity:
        raise HTTPException(status_code=400, detail=f"Invalid activity_id: {payload.activity_id}. Activity not found.")

    assigned_pm = None
    if payload.project_member_id is not None:
        assigned_pm = (
            db.query(models.ProjectMember)
            .filter(models.ProjectMember.id == payload.project_member_id, models.ProjectMember.project_id == project_id)
            .first()
        )
        if not assigned_pm:
            raise HTTPException(status_code=400, detail="Invalid project_member_id for this project")

    sched = models.ActivitySchedule(
        project_id=project_id,
        activity_id=payload.activity_id,
        project_member_id=assigned_pm.id if assigned_pm else None,
        scheduled_start_date=payload.scheduled_start_date,
        scheduled_end_date=payload.scheduled_end_date,
    )

    # ✅ enforce your label rules at creation time
    apply_schedule_status_rules(sched)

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
            "scheduled_end_date": str(sched.scheduled_end_date) if sched.scheduled_end_date else None,
            "assigned": assigned_pm is not None,
        },
    )

    # optional: update progress immediately on schedule create
    progress = compute_project_progress_percent(db, project_id)
    update_project_progress_fields(db, project.id, progress)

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


@router.patch("/projects/{project_id}/activity-schedules/{schedule_id}", response_model=schemas.ActivityScheduleRead)
def update_activity_schedule(
    project_id: UUID,
    schedule_id: UUID,
    payload: schemas.ActivityScheduleUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    membership = (
        db.query(models.ProjectMember)
        .filter(models.ProjectMember.project_id == project_id, models.ProjectMember.user_id == current_user.id)
        .first()
    )
    if not membership:
        raise HTTPException(status_code=404, detail="Project not found or not accessible")

    sched = (
        db.query(models.ActivitySchedule)
        .filter(models.ActivitySchedule.id == schedule_id, models.ActivitySchedule.project_id == project_id)
        .first()
    )
    if not sched:
        raise HTTPException(status_code=404, detail="Activity schedule not found")

    activity = db.query(models.Activity).filter(models.Activity.id == sched.activity_id).first()
    project = db.query(models.Project).filter(models.Project.id == project_id).first()

    if payload.scheduled_start_date is not None:
        sched.scheduled_start_date = payload.scheduled_start_date
    if payload.scheduled_end_date is not None:
        sched.scheduled_end_date = payload.scheduled_end_date

    # handle assignment changes (explicitly allow None)
    if hasattr(payload, "project_member_id"):
        if payload.project_member_id is None:
            sched.project_member_id = None
            log_action(
                db=db,
                user_id=current_user.id,
                action="ACTIVITY_SCHEDULE_UNASSIGNED",
                entity_type="ActivitySchedule",
                entity_id=sched.id,
                project_id=project_id,
                metadata={"activity_name": activity.name if activity else None},
            )
        else:
            assigned_pm = (
                db.query(models.ProjectMember)
                .filter(models.ProjectMember.id == payload.project_member_id, models.ProjectMember.project_id == project_id)
                .first()
            )
            if not assigned_pm:
                raise HTTPException(status_code=400, detail="Invalid project_member_id for this project")
            sched.project_member_id = assigned_pm.id
            log_action(
                db=db,
                user_id=current_user.id,
                action="ACTIVITY_SCHEDULE_ASSIGNED",
                entity_type="ActivitySchedule",
                entity_id=sched.id,
                project_id=project_id,
                metadata={"activity_name": activity.name if activity else None},
            )

    # ✅ enforce your label rules after any change
    apply_schedule_status_rules(sched)

    # update project progress (optional but recommended)
    if project:
        progress = compute_project_progress_percent(db, project_id)
        update_project_progress_fields(db, project.id, progress)

    db.commit()
    db.refresh(sched)

    return schemas.ActivityScheduleRead(
        id=sched.id,
        project_id=sched.project_id,
        activity_id=sched.activity_id,
        activity_name=activity.name if activity else None,
        description=activity.description if activity else None,
        project_member_id=sched.project_member_id,
        scheduled_start_date=sched.scheduled_start_date,
        scheduled_end_date=sched.scheduled_end_date,
        actual_start_date=sched.actual_start_date,
        actual_end_date=sched.actual_end_date,
        status=sched.status.value if sched.status else None,
    )


# --- Actual Start Date Endpoint (Member starts work) ---


class ActualStartUpdate(BaseModel):
    actual_start_date: date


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
            models.ProjectRole.key.label("key"),
            models.ProjectRole.name.label("name"),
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
            key=row.key,
            name=row.name,
        )
        for row in rows
    ]

class ProjectMemberRoleUpdate(BaseModel):
    key: str  # 'PROJECT_OWNER' | 'PROJECT_CO_OWNER' | 'PROJECT_TEAM_ME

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
    target_role_key = payload.key.strip().upper()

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
                if hasattr(prev_owner_member, "name"):
                    prev_owner_member.name = "Co-Owner"

        target_member.project_role_id = target_project_role.id
        if hasattr(target_member, "name"):
            target_member.name = "Project Owner"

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
        if hasattr(target_member, "name"):
            target_member.name = "Co-Owner"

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
        if hasattr(target_member, "name"):
            target_member.name = "Team Member"

    db.add(target_member)
    db.commit()

    # Reload with user + role info to return consistent DTO
    row = (
        db.query(
            models.User.id.label("user_id"),
            models.User.full_name,
            models.User.email,
            models.User.phone_number,
            models.ProjectRole.key.label("key"),
            models.ProjectRole.name.label("name"),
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
        key=row.key,
        name=row.name,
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

@router.post(
    "/projects/{project_id}/activity-schedules/{schedule_id}/completion/submit",
    response_model=schemas.ActivityCompletionRead,
    status_code=status.HTTP_201_CREATED,
)
def submit_activity_completion(
    project_id: UUID,
    schedule_id: UUID,
    payload: schemas.CompletionSubmit,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """
    Team member submits their completion of an activity.
    Creates a pending completion request for owner review.
    """
    # Verify user is a member of this project
    member = (
        db.query(models.ProjectMember)
        .filter(
            models.ProjectMember.project_id == project_id,
            models.ProjectMember.user_id == current_user.id,
        )
        .first()
    )
    if not member:
        raise HTTPException(status_code=403, detail="Not a member of this project")
    
    # Verify schedule exists and belongs to project
    schedule = (
        db.query(models.ActivitySchedule)
        .filter(
            models.ActivitySchedule.id == schedule_id,
            models.ActivitySchedule.project_id == project_id,
        )
        .first()
    )
    if not schedule:
        raise HTTPException(status_code=404, detail="Activity schedule not found")
    
    # Verify this member is assigned to this activity
    if schedule.project_member_id != member.id:
        raise HTTPException(
            status_code=403,
            detail="You are not assigned to this activity"
        )
    
    # Check if completion already exists
    existing = (
        db.query(models.ActivityCompletion)
        .filter(
            models.ActivityCompletion.activity_schedule_id == schedule_id
        )
        .first()
    )
    
    if existing:
        # Allow updating if still pending
        if existing.status != "pending":
            raise HTTPException(
                status_code=400,
                detail=f"Completion has already been {existing.status}"
            )
        
        # Update the existing pending completion
        existing.submitted_actual_end_date = payload.actual_end_date
        db.commit()
        db.refresh(existing)
        return existing
    
    # Create completion request
    completion = models.ActivityCompletion(
        project_id=project_id,
        activity_schedule_id=schedule_id,
        project_member_id=member.id,
        submitted_actual_end_date=payload.actual_end_date,
        status="pending",
    )
    
    # ✅ UPDATE ACTIVITY STATUS TO PENDING_COMPLETION
    schedule.status = models.ActivityStatus.PENDING_COMPLETION

    db.add(completion)
    db.add(schedule)
    db.commit()

    db.refresh(completion)
    db.refresh(schedule)  

    return completion

@router.get(
    "/projects/{project_id}/completions/pending",
    response_model=List[schemas.ActivityCompletionRead],
)
def get_pending_completions(
    project_id: UUID,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """
    Owner/Co-Owner views all pending completion requests for their project.
    """
    # Get the member record
    member = (
        db.query(models.ProjectMember)
        .filter(
            models.ProjectMember.project_id == project_id,
            models.ProjectMember.user_id == current_user.id,
        )
        .first()
    )
    if not member:
        raise HTTPException(
            status_code=403, 
            detail="Not a member of this project"
        )
    
    # Get the role separately
    role = (
        db.query(models.ProjectRole)
        .filter(models.ProjectRole.id == member.project_role_id)
        .first()
    )
    
    
    if not role or role.key not in ["PROJECT_OWNER", "PROJECT_CO_OWNER"]:
        raise HTTPException(
            status_code=403, 
            detail="Only project owners can view completion requests"
        )
    
    # Get all pending completions
    completions = (
        db.query(models.ActivityCompletion)
        .filter(
            models.ActivityCompletion.project_id == project_id,
            models.ActivityCompletion.status == "pending"
        )
        .order_by(models.ActivityCompletion.created_at.desc())
        .all()
    )
    
    return completions

@router.post(
    "/projects/{project_id}/activity-schedules/{schedule_id}/completion/review",
    status_code=status.HTTP_200_OK,
)
def review_completion_by_schedule(
    project_id: UUID,
    schedule_id: UUID,
    payload: schemas.CompletionReviewRequest,  # { "action": "approve" | "decline", "decline_reason"?: "..." }
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """
    Owner approves or declines a completion request by schedule_id.
    """
    # Verify owner/co-owner
    member = (
        db.query(models.ProjectMember)
        .filter(
            models.ProjectMember.project_id == project_id,
            models.ProjectMember.user_id == current_user.id,
        )
        .first()
    )
    if not member:
        raise HTTPException(status_code=403, detail="Not a member of this project")
    
    role = (
        db.query(models.ProjectRole)
        .filter(models.ProjectRole.id == member.project_role_id)
        .first()
    )
    
    key = getattr(role, 'key', None)
    if not role or key not in ["PROJECT_OWNER", "PROJECT_CO_OWNER"]:
        raise HTTPException(status_code=403, detail="Only owners can review completions")
    
    # Get completion by schedule_id
    completion = (
        db.query(models.ActivityCompletion)
        .filter(
            models.ActivityCompletion.activity_schedule_id == schedule_id,
            models.ActivityCompletion.project_id == project_id,
        )
        .first()
    )
    if not completion:
        raise HTTPException(status_code=404, detail="Completion request not found")
    
    if completion.status != "pending":
        raise HTTPException(
            status_code=400, 
            detail=f"Completion already {completion.status}"
        )
    
    # Get the schedule
    schedule = (
        db.query(models.ActivitySchedule)
        .filter(models.ActivitySchedule.id == schedule_id)
        .first()
    )
    if not schedule:
        raise HTTPException(status_code=404, detail="Activity schedule not found")
    
    if payload.action == "approve":
        # ✅ APPROVE: Set actual_end_date and mark COMPLETED
        schedule.actual_end_date = completion.submitted_actual_end_date
        schedule.status = models.ActivityStatus.COMPLETED
        
        completion.status = "approved"
        completion.reviewed_at = datetime.now(timezone.utc)
        completion.reviewed_by_user_id = current_user.id
        
    elif payload.action == "decline":
        # ✅ DECLINE: Revert to IN_PROGRESS
        schedule.status = models.ActivityStatus.IN_PROGRESS
        
        completion.status = "declined"
        completion.decline_reason = payload.decline_reason
        completion.reviewed_at = datetime.now(timezone.utc)
        completion.reviewed_by_user_id = current_user.id
    
    else:
        raise HTTPException(status_code=400, detail="Invalid action")
    
    db.commit()
    db.refresh(completion)
    
    return completion

@router.post(
    "/projects/{project_id}/completions/{completion_id}/approve",
    status_code=status.HTTP_200_OK,
)
def approve_completion(
    project_id: UUID,
    completion_id: UUID,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """
    Owner approves a completion request.
    Sets actual_end_date and marks activity as COMPLETED.
    """
    # Verify owner/co-owner
    member = (
        db.query(models.ProjectMember)
        .join(models.ProjectRole)
        .filter(
            models.ProjectMember.project_id == project_id,
            models.ProjectMember.user_id == current_user.id,
            models.ProjectRole.key.in_(["PROJECT_OWNER", "PROJECT_CO_OWNER"])
        )
        .first()
    )
    if not member:
        raise HTTPException(status_code=403, detail="Only owners can approve completions")
    
    # Get completion
    completion = (
        db.query(models.ActivityCompletion)
        .filter(
            models.ActivityCompletion.id == completion_id,
            models.ActivityCompletion.project_id == project_id,
        )
        .first()
    )
    if not completion:
        raise HTTPException(status_code=404, detail="Completion request not found")
    
    if completion.status != "pending":
        raise HTTPException(
            status_code=400, 
            detail=f"Completion already {completion.status}"
        )
    
    # Get the schedule
    schedule = completion.activity_schedule
    
    # ✅ APPROVE: Set actual_end_date and mark COMPLETED
    schedule.actual_end_date = completion.submitted_actual_end_date
    schedule.status = models.ActivityStatus.COMPLETED
    
    completion.status = "approved"
    completion.reviewed_at = datetime.now(timezone.utc)
    completion.reviewed_by_id = member.id
    
    db.commit()
    
    return {"message": "Completion approved", "schedule_id": str(schedule.id)}


@router.post(
    "/projects/{project_id}/completions/{completion_id}/decline",
    status_code=status.HTTP_200_OK,
)
def decline_completion(
    project_id: UUID,
    completion_id: UUID,
    payload: schemas.CompletionDeclineRequest,  # { "reason": "..." }
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    """
    Owner declines a completion request.
    Returns activity to IN_PROGRESS state.
    """
    # Verify owner/co-owner
    member = (
        db.query(models.ProjectMember)
        .join(models.ProjectRole)
        .filter(
            models.ProjectMember.project_id == project_id,
            models.ProjectMember.user_id == current_user.id,
            models.ProjectRole.key.in_(["PROJECT_OWNER", "PROJECT_CO_OWNER"])
        )
        .first()
    )
    if not member:
        raise HTTPException(status_code=403, detail="Only owners can decline completions")
    
    # Get completion
    completion = (
        db.query(models.ActivityCompletion)
        .filter(
            models.ActivityCompletion.id == completion_id,
            models.ActivityCompletion.project_id == project_id,
        )
        .first()
    )
    if not completion:
        raise HTTPException(status_code=404, detail="Completion request not found")
    
    if completion.status != "pending":
        raise HTTPException(
            status_code=400, 
            detail=f"Completion already {completion.status}"
        )
    
    # Get the schedule
    schedule = completion.activity_schedule
    
    # ✅ DECLINE: Revert to IN_PROGRESS, don't set actual_end_date
    schedule.status = models.ActivityStatus.IN_PROGRESS
    
    completion.status = "declined"
    completion.decline_reason = payload.reason
    completion.reviewed_at = datetime.now(timezone.utc)
    completion.reviewed_by_id = member.id
    
    db.commit()
    
    return {"message": "Completion declined", "schedule_id": str(schedule.id)}
