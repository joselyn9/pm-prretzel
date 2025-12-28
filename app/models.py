import uuid
from datetime import datetime, date
from enum import Enum as PyEnum


from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
    CheckConstraint,
    text,
    Float,
    Date,
    Enum as SAEnum,
    Numeric,
    Index,
)
from sqlalchemy.dialects.postgresql import UUID as PGUUID
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import relationship

from app.database import Base


# ---------- CORE USER / PROJECT MODELS ----------


class User(Base):
    __tablename__ = "users"

    id = Column(PGUUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    email = Column(String(255), unique=True, nullable=True, index=True)
    phone_number = Column(String(20), unique=True, nullable=True, index=True)
    full_name = Column(String(255), nullable=True)
    company_name = Column(String(255), nullable=True)
    preferred_language = Column(String(8), nullable=False, server_default="en")
    avatar_url = Column(String(500), nullable=True)

    password_hash = Column(String(255), nullable=True)
    is_active = Column(Boolean, nullable=False, default=True)
    created_at = Column(
        DateTime(timezone=True),
        server_default=text("now()"),
    )

    memberships = relationship("ProjectMember", back_populates="user")
    messages = relationship("Message", back_populates="sender")
    ai_runs = relationship("AIRunLog", back_populates="user")

    notifications = relationship("Notification", back_populates="user")

    sent_invites = relationship(
        "ProjectInvite",
        back_populates="inviter",
        foreign_keys="ProjectInvite.inviter_id",
    )
    received_invites = relationship(
        "ProjectInvite",
        back_populates="invitee_user",
        foreign_keys="ProjectInvite.invitee_user_id",
    )

    created_activities = relationship(
        "Activity",
        back_populates="created_by",
        cascade="all, delete-orphan",
    )
    
    my_events = relationship(
        "MyEvent",
        back_populates="user",
        cascade="all, delete-orphan",
    )
    
    created_documents = relationship(
        "ProjectDocument",
        back_populates="created_by",
        cascade="all, delete-orphan",
    )

    audit_logs = relationship("AuditLog", back_populates="user")
    message_reads = relationship("MessageRead", back_populates="user")


class ProjectStatus(Base):
    """
    Normalized project status for dashboard:
    - ON_TRACK
    - CATCHING_UP
    - BEHIND
    - WAY_BEHIND
    """

    __tablename__ = "project_statuses"

    id = Column(Integer, primary_key=True, autoincrement=True)
    key = Column(String(50), unique=True, nullable=False, index=True)
    label = Column(String(100), nullable=False)
    color_hex = Column(String(7), nullable=True)  # e.g. "#22c55e"
    sort_order = Column(Integer, default=0)

    projects = relationship("Project", back_populates="status_ref")


class Project(Base):
    __tablename__ = "projects"

    id = Column(PGUUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name = Column(String(255), nullable=False)
    description = Column(Text, nullable=True)

    # High-level status string
    status = Column(String(50), default="active")

    # Normalized status FK
    status_id = Column(Integer, ForeignKey("project_statuses.id"), nullable=True)
    status_ref = relationship("ProjectStatus", back_populates="projects")

    created_by_id = Column(PGUUID(as_uuid=True), ForeignKey("users.id"), nullable=True)
    created_at = Column(
        DateTime(timezone=True),
        server_default=text("now()"),
    )

    # 🔹 Project metadata
    project_type = Column(String(50), nullable=True)  
    start_date = Column(Date, nullable=True)
    end_date = Column(Date, nullable=True)
    actual_start_date = Column(Date, nullable=True)
    actual_end_date = Column(Date, nullable=True)           

    # Location fields (for weather + mapping)
    address_line1 = Column(String(255), nullable=True)
    address_line2 = Column(String(255), nullable=True)
    city = Column(String(100), nullable=True)
    state = Column(String(100), nullable=True)
    postal_code = Column(String(20), nullable=True)
    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)

    # Blocker / on-hold status (permits, inspections, etc.)
    is_blocked = Column(Boolean, nullable=False, default=False)
    blocker_reason = Column(Text, nullable=True)

    members = relationship("ProjectMember", back_populates="project")
    messages = relationship("Message", back_populates="project")
    ai_runs = relationship("AIRunLog", back_populates="project")

    invites = relationship(
        "ProjectInvite",
        back_populates="project",
        cascade="all, delete-orphan",
    )

    notifications = relationship("Notification", back_populates="project")

    activity_schedules = relationship(
        "ActivitySchedule",
        back_populates="project",
        cascade="all, delete-orphan",
    )
    check_ins = relationship(
        "MemberCheckIn",
        back_populates="project",
        cascade="all, delete-orphan",
    )

    audit_logs = relationship(
        "AuditLog",
        back_populates="project",
        cascade="all, delete-orphan",
    )
    
    budget_items = relationship(
    "BudgetItem",
    back_populates="project",
    cascade="all, delete-orphan",
    )
    
    budget = relationship("ProjectBudget", back_populates="project", uselist=False)
    
    my_events = relationship(
        "MyEvent",
        back_populates="project",
        cascade="all, delete-orphan",
    )
    
    documents = relationship(
        "ProjectDocument",
        back_populates="project",
        cascade="all, delete-orphan",
    )



# ---------- ROLES & PERMISSIONS ----------


class Permission(Base):
    """
    A single capability in the system, e.g.
    - project.create
    - project.manage_members
    - message.post
    - financials.view_budget
    """

    __tablename__ = "permissions"

    id = Column(Integer, primary_key=True, autoincrement=True)
    key = Column(String(100), unique=True, nullable=False, index=True)
    label = Column(String(255), nullable=False)
    category = Column(String(100), nullable=True)  # e.g. "Project", "Messaging"
    description = Column(Text, nullable=True)

    project_roles = relationship("RolePermission", back_populates="permission")  # ✅ Correct


class ProjectRole(Base):
    __tablename__ = "project_roles"

    id = Column(Integer, primary_key=True, autoincrement=True)
    key = Column(String(100), unique=True, nullable=False, index=True)
    name = Column(String(100), nullable=False)
    description = Column(Text, nullable=True)
    sort_order = Column(Integer, default=0)

    members = relationship("ProjectMember", back_populates="project_role")  
    permissions = relationship(
        "RolePermission",
        back_populates="project_role",  
        cascade="all, delete-orphan",
    )


class RolePermission(Base):
    """
    Many-to-many link between project Role and Permission.
    If `allowed` is true, project role has that permission.
    """

    __tablename__ = "role_permissions"
    __table_args__ = (
        UniqueConstraint("project_role_id", "permission_id", name="uq_role_permission"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    project_role_id = Column(Integer, ForeignKey("project_roles.id"), nullable=False)
    permission_id = Column(Integer, ForeignKey("permissions.id"), nullable=False)
    allowed = Column(Boolean, nullable=False, default=True)

    project_role = relationship("ProjectRole", back_populates="permissions")
    permission = relationship("Permission", back_populates="project_roles")  


class ProjectMember(Base):
    __tablename__ = "project_members"
    __table_args__ = (
        UniqueConstraint("project_id", "user_id", name="uq_project_user"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    project_id = Column(PGUUID(as_uuid=True), ForeignKey("projects.id"), nullable=False)
    user_id = Column(PGUUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    project_role_id = Column(Integer, ForeignKey("project_roles.id"), nullable=True)

    project = relationship("Project", back_populates="members")
    user = relationship("User", back_populates="memberships")
    project_role = relationship("ProjectRole", back_populates="members") 


    activity_schedules = relationship(
        "ActivitySchedule",
        back_populates="project_member",
        cascade="all, delete-orphan",
    )

    check_ins = relationship(
        "MemberCheckIn",
        back_populates="project_member",
        cascade="all, delete-orphan",
    )


# ---------- MESSAGING ----------


class Message(Base):
    __tablename__ = "messages"

    id = Column(PGUUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id = Column(PGUUID(as_uuid=True), ForeignKey("projects.id"), nullable=False)
    sender_id = Column(PGUUID(as_uuid=True), ForeignKey("users.id"), nullable=True)
    content = Column(Text, nullable=False)
    message_type = Column(
        SAEnum("user", "assistant", "system", name="message_type_enum"),
        default="user",
        nullable=False,
    )
    created_at = Column(
        DateTime(timezone=True),
        server_default=text("now()"),
    )

    project = relationship("Project", back_populates="messages")
    sender = relationship("User", back_populates="messages")

    attachments = relationship(
        "MessageAttachment",
        back_populates="message",
        cascade="all, delete-orphan",
    )

    reads = relationship(
        "MessageRead",
        back_populates="message",
        cascade="all, delete-orphan",
    )


class MessageAttachment(Base):
    """
    File metadata for attachments on a message.
    Actual binary lives in object storage (S3, etc.).
    """

    __tablename__ = "message_attachments"

    id = Column(PGUUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    message_id = Column(PGUUID(as_uuid=True), ForeignKey("messages.id"), nullable=False)

    file_name = Column(String(255), nullable=False)
    file_type = Column(String(100), nullable=True)  # e.g. "image/png", "video/mp4"
    file_size = Column(Integer, nullable=True)      # bytes

    storage_url = Column(Text, nullable=False)      # pre-signed or public URL
    thumbnail_url = Column(Text, nullable=True)     # optional image thumb
    s3_key = Column(String(500))  # Stores GCS/local storage key
    
    created_at = Column(
        DateTime(timezone=True),
        server_default=text("now()"),
    )

    message = relationship("Message", back_populates="attachments")


class MessageRead(Base):
    """
    Tracks which users have read which messages.
    Drives has_unread_messages on project cards.
    """

    __tablename__ = "message_reads"
    __table_args__ = (
        UniqueConstraint("message_id", "user_id", name="uq_message_user_read"),
    )

    id = Column(PGUUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    message_id = Column(PGUUID(as_uuid=True), ForeignKey("messages.id"), nullable=False)
    user_id = Column(PGUUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    read_at = Column(
        DateTime(timezone=True),
        server_default=text("now()"),
    )

    message = relationship("Message", back_populates="reads")
    user = relationship("User", back_populates="message_reads")


# ---------- AI RUNS ----------


class AIRunLog(Base):
    __tablename__ = "ai_run_logs"

    id = Column(PGUUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id = Column(PGUUID(as_uuid=True), ForeignKey("projects.id"), nullable=True)
    user_id = Column(PGUUID(as_uuid=True), ForeignKey("users.id"), nullable=True)
    input_message = Column(Text, nullable=False)
    output_message = Column(Text, nullable=False)
    tools_used = Column(JSON, nullable=True)
    created_at = Column(
        DateTime(timezone=True),
        server_default=text("now()"),
    )

    project = relationship("Project", back_populates="ai_runs")
    user = relationship("User", back_populates="ai_runs")


class ProjectInvite(Base):
    """
    Invitation flow:
    - Created by a PM for a given project, via email/phone/QR.
    - Invitee lands on frontend with token.
    - They create an account (or log in), then accept.
    - PM later approves and assigns a Role.
    """

    __tablename__ = "project_invites"

    id = Column(PGUUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id = Column(PGUUID(as_uuid=True), ForeignKey("projects.id"), nullable=False)
    inviter_id = Column(PGUUID(as_uuid=True), ForeignKey("users.id"), nullable=False)

    invitee_email = Column(String(255), nullable=True, index=True)
    invitee_phone = Column(String(20), nullable=True, index=True)

    token = Column(String(64), unique=True, nullable=False, index=True)

    status = Column(
        SAEnum("pending", "accepted", "cancelled", "expired", name="invite_status_enum"),
        default="pending",
        nullable=False,
    )

    invitee_user_id = Column(PGUUID(as_uuid=True), ForeignKey("users.id"), nullable=True)

    created_at = Column(
        DateTime(timezone=True),
        server_default=text("now()"),
    )
    accepted_at = Column(DateTime(timezone=True), nullable=True)

    project = relationship("Project", back_populates="invites")
    inviter = relationship("User", foreign_keys=[inviter_id], back_populates="sent_invites")
    invitee_user = relationship("User", foreign_keys=[invitee_user_id], back_populates="received_invites")


class ProjectDocumentEmbedding(Base):
    __tablename__ = "project_document_embeddings"

    id = Column(PGUUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_document_id = Column(PGUUID(as_uuid=True), ForeignKey("project_documents.id"), nullable=False)
    project_id = Column(PGUUID(as_uuid=True), ForeignKey("projects.id"), nullable=False)

    chunk_index = Column(Integer, nullable=False)
    content = Column(Text, nullable=False)
    embedding = Column(ARRAY(Float), nullable=False)  # or JSONB

    created_at = Column(DateTime(timezone=True), server_default=text("now()"))
    
    
class ProjectDocument(Base):
    __tablename__ = "project_documents"

    id = Column(PGUUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id = Column(PGUUID(as_uuid=True), ForeignKey("projects.id"), nullable=False)

    file_name = Column(String(255), nullable=False)
    storage_key = Column(String(500), nullable=False)  # GCS/R2 path
    mime_type = Column(String(100), nullable=False)
    size_bytes = Column(Integer, nullable=True)
    is_rag_enabled = Column(Boolean, default=False)
    created_by_id = Column(PGUUID(as_uuid=True), ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime(timezone=True),server_default=text("now()"),)

    project = relationship("Project", back_populates="documents")
    created_by = relationship("User", back_populates="created_documents")


class ProjectTextNote(Base):
    __tablename__ = "project_text_notes"

    id = Column(PGUUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id = Column(PGUUID(as_uuid=True), ForeignKey("projects.id"), nullable=False)

    title = Column(String(255), nullable=False)
    content = Column(Text, nullable=False)

    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    created_by_id = Column(PGUUID(as_uuid=True), ForeignKey("users.id"), nullable=True)

    # Keep relationships simple to avoid back_populates issues
    project = relationship("Project")
    created_by = relationship("User")



class Notification(Base):
    __tablename__ = "notifications"

    id = Column(PGUUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(PGUUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    project_id = Column(PGUUID(as_uuid=True), ForeignKey("projects.id"), nullable=True)
    type = Column(String(50), nullable=False)
    message = Column(Text, nullable=False)
    is_read = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime(timezone=True),   server_default=text("now()"),
    )
    due_at = Column(DateTime(timezone=True), nullable=True)

    user = relationship("User", back_populates="notifications")
    project = relationship("Project", back_populates="notifications")


# ---------- ACTIVITIES (CATALOG) & SCHEDULING ----------


class Activity(Base):
    __tablename__ = "activities"

    id = Column(
        PGUUID(as_uuid=True),
        primary_key=True,
        nullable=False,
        default=uuid.uuid4,                  # Python-side default
        server_default=text("gen_random_uuid()"),  # DB-side default (see SQL below)
    )

    name = Column(String(255), nullable=False)
    description = Column(Text, nullable=True)
    is_custom = Column(Boolean, nullable=False, default=False)

    date_added = Column(
        DateTime(timezone=True),
        server_default=text("timezone('utc', now())"),
        nullable=False,
    )

    created_by_id = Column(
        PGUUID(as_uuid=True),
        ForeignKey("users.id"),
        nullable=True,
    )
    created_by = relationship("User", back_populates="created_activities")

    schedules = relationship(
        "ActivitySchedule",
        back_populates="activity",
        cascade="all, delete-orphan",
    )
    
class ActivityMemberAssignment(Base):
    __tablename__ = "activity_member_assignments"

    id = Column(PGUUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    project_id = Column(PGUUID(as_uuid=True), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
    activity_id = Column(PGUUID(as_uuid=True), ForeignKey("activities.id", ondelete="CASCADE"), nullable=False)

    # ✅ IMPORTANT: your DB has project_members, not project_memberships
    project_member_id = Column(Integer, ForeignKey("project_members.id", ondelete="CASCADE"), nullable=False)

    created_at = Column(DateTime(timezone=True), server_default=text("now()"), nullable=False)

    __table_args__ = (
        UniqueConstraint("activity_id", "project_member_id", name="uq_activity_member_assignment"),
        Index("ix_activity_assignments_activity_id", "activity_id"),
        Index("ix_activity_assignments_project_id", "project_id"),
        Index("ix_activity_assignments_project_member_id", "project_member_id"),
    )    

class ActivityAssignment(Base):
    __tablename__ = "activity_assignments"

    id = Column(PGUUID(as_uuid=True), primary_key=True, default=uuid.uuid4)

    project_id = Column(PGUUID(as_uuid=True), ForeignKey("projects.id"), nullable=False)
    activity_id = Column(PGUUID(as_uuid=True), ForeignKey("activities.id"), nullable=False)
    membership_id = Column(Integer, ForeignKey("project_members.id"), nullable=False)

    created_at = Column(DateTime(timezone=True), server_default=text("now()"), nullable=False)

    __table_args__ = (
        UniqueConstraint("activity_id", "membership_id", name="uq_activity_member_assignment"),
        Index("ix_activity_assignments_activity_id", "activity_id"),
        Index("ix_activity_assignments_project_id", "project_id"),
    )

class ActivityStatus(PyEnum):
    PLANNED = "PLANNED"
    SCHEDULED = "SCHEDULED"
    IN_PROGRESS = "IN_PROGRESS"
    PENDING_COMPLETION = "PENDING_COMPLETION"
    COMPLETED = "COMPLETED"
    BLOCKED = "BLOCKED"
    CANCELLED = "CANCELLED"


class ActivitySchedule(Base):
    __tablename__ = "activity_schedules"

    id = Column(PGUUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id = Column(PGUUID(as_uuid=True), ForeignKey("projects.id"), nullable=False)
    activity_id = Column(PGUUID(as_uuid=True), ForeignKey("activities.id"), nullable=False)
    project_member_id = Column(Integer, ForeignKey("project_members.id"), nullable=True)
    scheduled_start_date = Column(Date, nullable=False)
    scheduled_end_date = Column(Date, nullable=True)
    actual_start_date = Column(Date, nullable=True)
    actual_end_date = Column(Date, nullable=True)

    status = Column(
        SAEnum(ActivityStatus, name="activity_schedule_status_enum"),
        nullable=False,
        default=ActivityStatus.PLANNED,
    )

    created_at = Column(DateTime(timezone=True), server_default=text("now()"))
    updated_at = Column(DateTime(timezone=True), server_default=text("now()"))


    project = relationship("Project", back_populates="activity_schedules")
    activity = relationship("Activity", back_populates="schedules")
    project_member = relationship("ProjectMember", back_populates="activity_schedules")
    check_ins = relationship("MemberCheckIn", back_populates="activity_schedule")

    completion = relationship(
        "ActivityCompletion", 
        back_populates="activity_schedule",
        uselist=False  
    )
    

    rating = relationship(
        "MemberRating", 
        back_populates="schedule",
        uselist=False  
    )
  
    daily_progress = relationship(
        "DailyProgress", 
        back_populates="activity_schedule"
    )


class MemberCheckIn(Base):
    """
    Tracks when a member is on-site for a project (optionally tied to a scheduled activity).
    """

    __tablename__ = "member_checkins"

    id = Column(PGUUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id = Column(PGUUID(as_uuid=True), ForeignKey("projects.id"), nullable=False)
    project_member_id = Column(Integer, ForeignKey("project_members.id"), nullable=False)

    activity_schedule_id = Column(
        PGUUID(as_uuid=True),
        ForeignKey("activity_schedules.id"),
        nullable=True,
    )

    check_in_time = Column(DateTime(timezone=True), nullable=False)
    check_out_time = Column(DateTime(timezone=True), nullable=True)

    notes = Column(Text, nullable=True)

    project = relationship("Project", back_populates="check_ins")
    project_member = relationship("ProjectMember", back_populates="check_ins")
    activity_schedule = relationship("ActivitySchedule", back_populates="check_ins")


class ProjectAttendance(Base):
    __tablename__ = "project_attendance"

    id = Column(Integer, primary_key=True, index=True)

    project_id = Column(String, nullable=False, index=True)
    activity_schedule_id = Column(String, nullable=True, index=True)  # schedule row id (uuid string)
    member_id = Column(Integer, nullable=False, index=True)           # your chosen id (ProjectMember.id)

    checked_in_at = Column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
    checked_out_at = Column(DateTime(timezone=True), nullable=True)
    notes = Column(Text, nullable=True)

    created_at = Column(DateTime(timezone=True), nullable=False, server_default=text("now()"))



class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(PGUUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(PGUUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    project_id = Column(PGUUID(as_uuid=True), ForeignKey("projects.id"), nullable=True)

    action = Column(String(100), nullable=False)       # e.g. "PROJECT_CREATED"
    entity_type = Column(String(50), nullable=False)   # e.g. "Project", "Activity"
    entity_id = Column(String(50), nullable=False)     # generic string ID

    # Use metadata_json as Python attr, but DB column name "metadata" is fine
    metadata_json = Column("metadata", JSON, nullable=True)

    created_at = Column(
        DateTime(timezone=True),
        server_default=text("now()"),
    )

    user = relationship("User", back_populates="audit_logs")
    project = relationship("Project", back_populates="audit_logs")

# ---------- BUDGETING & FINANCIALS ----------

class BudgetTemplateType(str, PyEnum):
    COMPREHENSIVE = "COMPREHENSIVE"
    STANDARD = "STANDARD"
    BASIC = "BASIC"


class BudgetTemplate(Base):
    __tablename__ = "budget_templates"

    id = Column(PGUUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name = Column(String(100), nullable=False)
    description = Column(Text)
    template_type = Column(
        SAEnum(BudgetTemplateType, name="budget_template_type_enum"),
        nullable=False
    )
    fields_config = Column(JSON, nullable=False)  # JSONB in PostgreSQL
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))
    updated_at = Column(DateTime(timezone=True), server_default=text("now()"))

    # Relationships
    project_budgets = relationship("ProjectBudget", back_populates="template")


class ProjectBudget(Base):
    __tablename__ = "project_budgets"

    id = Column(PGUUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id = Column(PGUUID(as_uuid=True), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, unique=True)
    template_id = Column(PGUUID(as_uuid=True), ForeignKey("budget_templates.id"), nullable=False)
    budget_name = Column(String(200))
    total_budget = Column(Numeric(15, 2), default=0)
    contingency_percentage = Column(Numeric(5, 2), default=0)
    is_locked = Column(Boolean, default=False)
    created_by = Column(PGUUID(as_uuid=True), ForeignKey("users.id"))
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))
    updated_at = Column(DateTime(timezone=True), server_default=text("now()"))

    # Relationships
    project = relationship("Project", back_populates="budget")
    template = relationship("BudgetTemplate", back_populates="project_budgets")
    items = relationship("BudgetItem", back_populates="project_budget", cascade="all, delete-orphan")
    snapshots = relationship("BudgetSnapshot", back_populates="project_budget", cascade="all, delete-orphan")
    created_by_user = relationship("User", foreign_keys=[created_by])


class BudgetItem(Base):
    __tablename__ = "budget_items"

    id = Column(PGUUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_budget_id = Column(PGUUID(as_uuid=True), ForeignKey("project_budgets.id", ondelete="CASCADE"), nullable=False)
    project_id = Column(PGUUID(as_uuid=True), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
    
    # Comprehensive fields (optional depending on template)
    phase = Column(String(100))
    category = Column(String(100))
    cost_code = Column(String(50))
    
    # Common fields
    description = Column(Text, nullable=False)
    
    # Unit cost tracking
    quantity = Column(Numeric(15, 4))
    unit_cost = Column(Numeric(15, 2))
    
    # Budget tracking
    original_budget = Column(Numeric(15, 2), nullable=False, default=0)
    approved_changes = Column(Numeric(15, 2), default=0)
    committed_cost = Column(Numeric(15, 2), default=0)
    actual_cost = Column(Numeric(15, 2), nullable=False, default=0)
    forecast_cost = Column(Numeric(15, 2), nullable=False, default=0)
    
    # Metadata
    notes = Column(Text)
    line_number = Column(Integer)
    created_by = Column(PGUUID(as_uuid=True), ForeignKey("users.id"))
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))
    updated_at = Column(DateTime(timezone=True), server_default=text("now()"))

    # Relationships
    project_budget = relationship("ProjectBudget", back_populates="items")
    project = relationship("Project")
    created_by_user = relationship("User", foreign_keys=[created_by])


class BudgetSnapshot(Base):
    __tablename__ = "budget_snapshots"

    id = Column(PGUUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_budget_id = Column(PGUUID(as_uuid=True), ForeignKey("project_budgets.id", ondelete="CASCADE"), nullable=False)
    snapshot_name = Column(String(200), nullable=False)
    snapshot_date = Column(Date, nullable=False)
    snapshot_data = Column(JSON, nullable=False)  # JSONB in PostgreSQL
    created_by = Column(PGUUID(as_uuid=True), ForeignKey("users.id"))
    created_at = Column(DateTime(timezone=True), server_default=text("now()"))

    # Relationships
    project_budget = relationship("ProjectBudget", back_populates="snapshots")
    created_by_user = relationship("User", foreign_keys=[created_by])
    
    #---------- Calendar ----------
    
class MyEvent(Base):
    __tablename__ = "my_events"

    id = Column(PGUUID(as_uuid=True), primary_key=True, default=uuid.uuid4)

    user_id = Column(
        PGUUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    project_id = Column(
        PGUUID(as_uuid=True),
        ForeignKey("projects.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )

    title = Column(String(255), nullable=False)
    description = Column(Text, nullable=True)

    start_time = Column(DateTime(timezone=True), nullable=False)
    end_time = Column(DateTime(timezone=True), nullable=True)

    location = Column(String(255), nullable=True)

    created_at = Column(
        DateTime(timezone=True),
        nullable=False,
        server_default=text("CURRENT_TIMESTAMP"),
    )
    updated_at = Column(
        DateTime(timezone=True),
        nullable=False,
        server_default=text("CURRENT_TIMESTAMP"),
        onupdate=text("CURRENT_TIMESTAMP"),
    )

    user = relationship("User", back_populates="my_events")
    project = relationship("Project", back_populates="my_events")


class ActivityCompletion(Base):
    __tablename__ = "activity_completions"

    id = Column(PGUUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id = Column(PGUUID(as_uuid=True), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
    activity_schedule_id = Column(PGUUID(as_uuid=True), ForeignKey("activity_schedules.id", ondelete="CASCADE"), nullable=False)
    project_member_id = Column(Integer, ForeignKey("project_members.id", ondelete="CASCADE"), nullable=False)
    submitted_actual_end_date = Column(Date, nullable=False)
    submitted_at = Column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
    status = Column(String(20), nullable=False, default="pending")
    reviewed_by_user_id = Column(PGUUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    reviewed_at = Column(DateTime(timezone=True), nullable=True)
    decline_reason = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
    updated_at = Column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
    
    __table_args__ = (
        UniqueConstraint("activity_schedule_id", name="uq_activity_completion_schedule"),
    )

    project = relationship("Project")
    activity_schedule = relationship("ActivitySchedule", back_populates="completion")
    project_member = relationship("ProjectMember")
    reviewed_by = relationship("User", foreign_keys=[reviewed_by_user_id])


# ============================================================================
# NEW MODEL: MemberRating
# ============================================================================
class MemberRating(Base):
    __tablename__ = "member_ratings"

    id = Column(PGUUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id = Column(PGUUID(as_uuid=True), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
    activity_schedule_id = Column(PGUUID(as_uuid=True), ForeignKey("activity_schedules.id", ondelete="CASCADE"), nullable=False)
    project_member_id = Column(Integer, ForeignKey("project_members.id", ondelete="CASCADE"), nullable=False)
    rated_by_user_id = Column(PGUUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    ontime_rating = Column(Integer, nullable=False)
    respectful_rating = Column(Integer, nullable=False)
    easy_to_work_with_rating = Column(Integer, nullable=False)
    work_quality_rating = Column(Integer, nullable=False)
    overall_score = Column(Numeric(3, 2), nullable=False)
    review_text = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
    updated_at = Column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
    
    __table_args__ = (
        UniqueConstraint("activity_schedule_id", name="uq_member_rating_schedule"),
        CheckConstraint("ontime_rating >= 1 AND ontime_rating <= 5", name="check_ontime_rating"),
        CheckConstraint("respectful_rating >= 1 AND respectful_rating <= 5", name="check_respectful_rating"),
        CheckConstraint("easy_to_work_with_rating >= 1 AND easy_to_work_with_rating <= 5", name="check_easy_rating"),
        CheckConstraint("work_quality_rating >= 1 AND work_quality_rating <= 5", name="check_quality_rating"),
    )
    
    project = relationship("Project")
    schedule = relationship("ActivitySchedule", back_populates="rating")  # Changed from activity_schedule
    project_member = relationship("ProjectMember")
    rated_by = relationship("User", foreign_keys=[rated_by_user_id])


# ============================================================================
# NEW MODEL: DailyProgress
# ============================================================================
class DailyProgress(Base):
    __tablename__ = "daily_progress"

    id = Column(PGUUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id = Column(PGUUID(as_uuid=True), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
    activity_schedule_id = Column(PGUUID(as_uuid=True), ForeignKey("activity_schedules.id", ondelete="CASCADE"), nullable=False)
    project_member_id = Column(Integer, ForeignKey("project_members.id", ondelete="CASCADE"), nullable=False)
    progress_date = Column(Date, nullable=False, server_default=text("CURRENT_DATE"))
    on_site_at = Column(DateTime(timezone=True), nullable=True)
    posted_progress_at = Column(DateTime(timezone=True), nullable=True)
    done_at = Column(DateTime(timezone=True), nullable=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
    updated_at = Column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
    
    __table_args__ = (
        UniqueConstraint("activity_schedule_id", "progress_date", name="uq_daily_progress_schedule_date"),
    )
    
    # ✅ RELATIONSHIPS - CORRECT
    project = relationship("Project")
    activity_schedule = relationship("ActivitySchedule", back_populates="daily_progress")
    project_member = relationship("ProjectMember")