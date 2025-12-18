from datetime import datetime, date
from typing import Optional, List, Literal
from uuid import UUID
from pydantic import BaseModel, EmailStr, Field
from typing import Literal
from enum import Enum


# ---------------------------------------------------------
# USER MODELS
# ---------------------------------------------------------


class LanguageCode(str, Enum):
    ENGLISH = "en"
    MANDARIN = "zh"
    JAPANESE = "ja"
    GERMAN = "de"
    KOREAN = "ko"
    SPANISH = "es"
    FRENCH = "fr"
    RUSSIAN = "ru"
    ARABIC = "ar"


class UserBase(BaseModel):
    email: Optional[EmailStr] = None
    phone_number: Optional[str] = None
    full_name: Optional[str] = None
    company_name: Optional[str] = None
    # NEW: avatar / profile picture URL
    avatar_url: Optional[str] = None
    preferred_language: Optional[LanguageCode] = LanguageCode.ENGLISH


class UserCreate(UserBase):
    """
    Generic create model for admin/system-created users.
    Registration flow can still use UserRegisterRequest.
    """
    password: str
    is_active: Optional[bool] = True


class UserUpdate(BaseModel):
    """
    Partial update model for user profile / admin updates.
    All fields optional so it works for PATCH-style endpoints.
    """
    email: Optional[EmailStr] = None
    phone_number: Optional[str] = None
    full_name: Optional[str] = None
    company_name: Optional[str] = None
    avatar_url: Optional[str] = None
    preferred_language: Optional[LanguageCode] = None
    password: Optional[str] = None
    is_active: Optional[bool] = None


class UserRead(UserBase):
    id: UUID
    is_active: bool
    created_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class UserRegisterRequest(BaseModel):
    # Core identity info
    email: Optional[EmailStr] = None
    phone_number: Optional[str] = None
    password: str
    full_name: Optional[str] = None
    company_name: Optional[str] = None
    avatar_url: Optional[str] = None
    preferred_language: Optional[LanguageCode] = LanguageCode.ENGLISH

    # Invite context (for links coming from project/activity invites)
    join_mode: Optional[Literal["creator", "member", "contractor"]] = None
    project_id: Optional[UUID] = None
    activity_id: Optional[UUID] = None


class UserLoginRequest(BaseModel):
    # email OR phone
    identifier: str
    password: str



class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserRead


# ---------------------------------------------------------
# PERMISSION MODELS
# ---------------------------------------------------------


class PermissionBase(BaseModel):
    key: str
    label: str
    category: Optional[str] = None
    description: Optional[str] = None


class PermissionCreate(PermissionBase):
    """
    Create model for permissions.
    """
    pass


class PermissionUpdate(BaseModel):
    """
    Partial update model for permissions.
    """
    key: Optional[str] = None
    label: Optional[str] = None
    category: Optional[str] = None
    description: Optional[str] = None


class PermissionRead(BaseModel):
    id: int
    key: str
    label: str
    category: Optional[str] = None
    description: Optional[str] = None

    class Config:
        from_attributes = True


# ---------------------------------------------------------
# ROLE MODELS
# ---------------------------------------------------------


class RoleBase(BaseModel):
    key: str
    name: str
    description: Optional[str] = None
    sort_order: Optional[int] = None


class RoleCreate(RoleBase):
    """
    Create model for roles.
    """
    pass


class RoleUpdate(BaseModel):
    """
    Partial update model for roles.
    """
    key: Optional[str] = None
    name: Optional[str] = None
    description: Optional[str] = None
    sort_order: Optional[int] = None


class RoleRead(BaseModel):
    id: int
    key: str
    name: str
    description: Optional[str] = None
    sort_order: Optional[int] = None

    class Config:
        from_attributes = True


class RoleWithPermissionsRead(BaseModel):
    id: int
    key: str
    name: str
    description: Optional[str] = None
    sort_order: Optional[int] = None
    permissions: List[PermissionRead] = Field(default_factory=list)

    class Config:
        from_attributes = True


# ---------------------------------------------------------
# PROJECT MODELS
# ---------------------------------------------------------


class ProjectRead(BaseModel):
    id: UUID
    name: str
    description: Optional[str] = None
    status: Optional[str] = None

    # 🔹 Location info (for display + weather)
    city: Optional[str] = None
    state: Optional[str] = None
    postal_code: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None

    class Config:
        from_attributes = True


class ProjectCreateRequest(BaseModel):
    name: str
    description: Optional[str] = None

    # User-entered address fields
    city: Optional[str] = None
    state: Optional[str] = None
    postal_code: Optional[str] = None
    # ❌ No latitude/longitude here – backend will compute them


class ProjectUpdateRequest(BaseModel):
    name: str | None = None
    description: str | None = None

    address_line1: str | None = None
    address_line2: str | None = None
    city: str | None = None
    state: str | None = None
    postal_code: str | None = None

    project_type: str | None = None
    end_date: date | str | None = None
    status: str | None = None

# -------- Today’s activities summary for project cards --------


# app/schemas.py (or wherever this lives)
from datetime import date
from typing import List, Optional
from uuid import UUID
from pydantic import BaseModel, Field


class ProjectActivityTodaySummary(BaseModel):
    id: UUID
    title: str
    member_name: Optional[str] = None
    member_on_site: bool = False


class ProjectWithRoleSummary(BaseModel):
    membership_id: Optional[int] = None

    project_id: UUID
    project_name: str
    description: Optional[str] = None
    status: Optional[str] = None

    role_key: Optional[str] = None
    role_name: Optional[str] = None

    # Location info
    address_line1: Optional[str] = None
    address_line2: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    postal_code: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None

    # Dashboard extras
    completion_percentage: float = 0.0
    has_unread_messages: bool = False
    todays_activities: List[ProjectActivityTodaySummary] = Field(default_factory=list)

    project_type: Optional[str] = None

    # Dates
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    actual_start_date: Optional[date] = None
    actual_end_date: Optional[date] = None

    is_owner: bool = False




class ProjectAssistantRequest(BaseModel):
    message: str


class ProjectAssistantResponse(BaseModel):
    reply: str
    project_id: str
    user_message_id: str
    assistant_message_id: str
    run_id: str


class ProjectAssistantMessage(BaseModel):
    id: str
    role: str              # "user" or "assistant"
    content: str
    created_at: datetime | None = None


class ProjectAssistantHistoryResponse(BaseModel):
    messages: list[ProjectAssistantMessage]


class ProjectIntakeCreate(BaseModel):
    address: dict
    zoning_precheck: Optional[dict] = None
    project_type: str
    project_name_suggested: str
    project_name_final: str
    intake_method: str
    timeline_docs_uploaded: Optional[bool] = None
    restraints_docs_uploaded: Optional[bool] = None
    notes: Optional[str] = None


# ---------------------------------------------------------
# Project Documents
# ---------------------------------------------------------


class ProjectDocumentBase(BaseModel):
    project_id: UUID
    file_name: str
    mime_type: str
    size_bytes: Optional[int] = None
    is_rag_enabled: bool = False


# You *may* still keep this, but it's not used directly by the upload endpoint.
class ProjectDocumentCreate(ProjectDocumentBase):
    pass


class ProjectDocumentRead(ProjectDocumentBase):
    id: UUID
    created_at: datetime
    url: str
    uploaded_by_name: Optional[str] = None

    class Config:
        orm_mode = True
        

class ProjectDocumentUpdate(BaseModel):
    file_name: Optional[str] = None
    is_rag_enabled: Optional[bool] = None

# ---------------------------------------------------------
# Project Text Notes (RAG text content)
# ---------------------------------------------------------

class ProjectTextNoteBase(BaseModel):
    title: str
    content: str


class ProjectTextNoteCreate(ProjectTextNoteBase):
    pass


class ProjectTextNoteUpdate(BaseModel):
    title: str | None = None
    content: str | None = None


class ProjectTextNoteRead(ProjectTextNoteBase):
    id: UUID
    project_id: UUID
    created_at: datetime | None = None
    created_by_id: UUID | None = None

    class Config:
        from_attributes = True  # Pydantic v2 (replaces orm_mode=True)

# ---------------------------------------------------------
# ACTIVITIES
# ---------------------------------------------------------


class ActivityCreate(BaseModel):
    title: str
    description: Optional[str] = None
    scheduled_date: date
    project_member_id: Optional[int] = None


class ActivityUpdate(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    scheduled_date: Optional[date] = None
    status: Optional[str] = None  # SCHEDULED, IN_PROGRESS, COMPLETED, etc.


class ActivityRead(BaseModel):
    id: UUID
    project_id: UUID
    project_member_id: Optional[int] = None
    title: str
    description: Optional[str] = None
    scheduled_date: date
    status: Optional[str] = None
    completed_at: Optional[datetime] = None

    class Config:
        from_attributes = True

# ---------------------------------------------------------
# ACTIVITY CATALOG + SCHEDULING
# ---------------------------------------------------------

class ActivityDefinitionCreate(BaseModel):
    name: str
    description: Optional[str] = None


class ActivityDefinitionRead(BaseModel):
    id: UUID
    name: str
    description: Optional[str] = None
    is_custom: bool
    date_added: datetime

    class Config:
        from_attributes = True


class ActivityScheduleItemCreate(BaseModel):
    activity_id: UUID
    project_member_id: Optional[int] = None
    scheduled_start_date: date
    scheduled_end_date: Optional[date] = None


from pydantic import field_validator, model_validator

class ActivityScheduleRead(BaseModel):
    id: UUID
    project_id: UUID
    activity_id: UUID
    activity_name: str
    description: Optional[str] = None
    project_member_id: Optional[int] = None

    scheduled_start_date: date
    scheduled_end_date: Optional[date] = None
    actual_start_date: Optional[date] = None
    actual_end_date: Optional[date] = None
    status: Optional[str] = None

    model_config = {"from_attributes": True}

    @model_validator(mode='before')
    @classmethod
    def extract_activity_fields(cls, data):
        # If data is an ORM object (ActivitySchedule)
        if hasattr(data, 'activity'):
            activity = data.activity
            # Create a dict with all fields
            result = {
                'id': data.id,
                'project_id': data.project_id,
                'activity_id': data.activity_id,
                'activity_name': activity.name if activity else None,
                'description': activity.description if activity else None,
                'project_member_id': data.project_member_id,
                'scheduled_start_date': data.scheduled_start_date,
                'scheduled_end_date': data.scheduled_end_date,
                'actual_start_date': data.actual_start_date,
                'actual_end_date': data.actual_end_date,
                'status': data.status.value if data.status else None,
            }
            return result
        return data
    
class ActivityCatalogItem(BaseModel):
    id: UUID
    name: str
    description: Optional[str] = None
    is_custom: Optional[bool] = False    


class ActivityCreatePayload(BaseModel):

    activity_id: Optional[UUID] = None   
    title: str
    description: Optional[str] = None
    scheduled_date: date
    project_member_id: Optional[int] = None


class ActivityUpdatePayload(BaseModel):

    title: Optional[str] = None
    description: Optional[str] = None
    scheduled_date: Optional[date] = None
    status: Optional[str] = None   # "PLANNED", "SCHEDULED", "COMPLETED", etc.    
    
class ActivityAssignmentCreate(BaseModel):
    membership_id: int

class ActivityAssignmentRead(BaseModel):
    id: UUID
    project_id: UUID
    activity_id: UUID
    membership_id: int
    created_at: datetime

    class Config:
        orm_mode = True    
    
# ---------------------------------------------------------
# INVITE CREATION (PM sends)
# ---------------------------------------------------------


class InviteCreateRequest(BaseModel):
    invitee_email: Optional[EmailStr] = None
    invitee_phone: Optional[str] = None


class InviteCreatedResponse(BaseModel):
    token: str
    project_id: UUID
    project_name: str
    invitee_email: Optional[EmailStr] = None
    invitee_phone: Optional[str] = None
    status: str


# ---------------------------------------------------------
# INVITE LOOKUP (invitee views)
# ---------------------------------------------------------


class InviteInfo(BaseModel):
    project_name: str
    project_id: UUID
    status: str
    invitee_email: Optional[EmailStr] = None
    invitee_phone: Optional[str] = None
    has_account: bool


# ---------------------------------------------------------
# INVITE ACCEPTANCE (invitee confirms)
# ---------------------------------------------------------


class InviteAcceptRequest(BaseModel):
    email: Optional[EmailStr] = None
    phone_number: Optional[str] = None
    password: Optional[str] = None
    full_name: Optional[str] = None
    company_name: Optional[str] = None


class InviteAcceptResponse(BaseModel):
    project_id: UUID
    project_name: str
    message: str


# ---------------------------------------------------------
# PM VIEW — INVITES AWAITING APPROVAL
# ---------------------------------------------------------


class InvitePendingForPM(BaseModel):
    id: UUID
    project_id: UUID
    project_name: str
    invitee_user_id: Optional[UUID] = None
    invitee_name: Optional[str] = None
    invitee_email: Optional[EmailStr] = None
    invitee_phone: Optional[str] = None
    status: str
    accepted_at: Optional[datetime] = None


# ---------------------------------------------------------
# PM APPROVAL — ASSIGN ROLE
# ---------------------------------------------------------


class InviteApproveRequest(BaseModel):
    role_key: str  # e.g. "FOREMAN", "HOMEOWNER", etc.


class InviteApproveResponse(BaseModel):
    project_id: UUID
    project_name: str
    user_id: UUID
    role_key: str
    message: str


# ---------------------------------------------------------
# PROJECT MEMBERS
# ---------------------------------------------------------


class ProjectMemberCreate(BaseModel):
    project_id: UUID
    user_id: UUID
    role_key: Optional[str] = None


class ProjectMemberUpdate(BaseModel):
    role_key: Optional[str] = None


class ProjectMemberRead(BaseModel):
    id: int
    project_id: UUID
    user_id: UUID
    role_key: Optional[str] = None

    class Config:
        from_attributes = True


class ProjectMemberDetail(BaseModel):
    membership_id: int
    user_id: UUID
    full_name: Optional[str] = None
    email: Optional[EmailStr] = None
    phone_number: Optional[str] = None
    role_key: Optional[str] = None
    role_name: Optional[str] = None


# ---------------------------------------------------------
# PROJECT MESSAGES (human chat)
# ---------------------------------------------------------


class MessageAttachmentRead(BaseModel):
    id: UUID
    file_name: str
    file_type: Optional[str] = None
    file_size: Optional[int] = None
    storage_url: Optional[str] = None
    thumbnail_url: Optional[str] = None

    class Config:
        from_attributes = True


class ProjectMessageRead(BaseModel):
    id: UUID
    project_id: UUID
    sender_id: Optional[UUID] = None
    sender_name: Optional[str] = None
    content: str
    message_type: str
    created_at: datetime
    attachments: List[MessageAttachmentRead] = Field(default_factory=list)


class ProjectMessageCreate(BaseModel):
    content: str
    # Attachments will be handled via a separate upload flow later.

# ---------------------------------------------------------
# NOTIFICATIONS
# ---------------------------------------------------------

# ---------------------------------------------------------
# Budget Models
# ---------------------------------------------------------

class BudgetItemBase(BaseModel):
    phase: Optional[str] = Field(default=None, example="Structure")
    category: Optional[str] = Field(default=None, example="Framing")
    cost_code: Optional[str] = Field(default=None, example="03-200")
    description: Optional[str] = Field(
        default=None, example="Framing labor & materials"
    )

    quantity: Optional[float] = Field(default=None, example=1.0)
    unit_cost: Optional[float] = Field(default=None, example=45000.0)

    original_budget: float = Field(default=0, example=45000.0)
    approved_changes: float = Field(default=0, example=5000.0)
    committed_cost: float = Field(default=0, example=49000.0)
    actual_cost: float = Field(default=0, example=46250.0)
    forecast_cost: float = Field(default=0, example=50500.0)


class BudgetItemCreate(BudgetItemBase):
    """
    Used when creating a budget item for a project.

    project_id comes from the path (/projects/{project_id}/budget-items).
    """
    pass


class BudgetItemUpdate(BaseModel):
    phase: Optional[str] = None
    category: Optional[str] = None
    cost_code: Optional[str] = None
    description: Optional[str] = None

    quantity: Optional[float] = None
    unit_cost: Optional[float] = None

    original_budget: Optional[float] = None
    approved_changes: Optional[float] = None
    committed_cost: Optional[float] = None
    actual_cost: Optional[float] = None
    forecast_cost: Optional[float] = None


class BudgetItemRead(BudgetItemBase):
    id: UUID
    project_id: UUID
    project_name: Optional[str] = None

    class Config:
        orm_mode = True


class BudgetPhaseBreakdown(BaseModel):
    phase: str
    revised_budget: float
    actual_cost: float
    forecast_cost: float
    share: float          # % of total revised budget, 0-1
    actual_pct: float     # actual / revised, 0-1


class BudgetSummary(BaseModel):
    original_budget: float
    approved_changes: float
    revised_budget: float
    committed_cost: float
    actual_cost: float
    forecast_cost: float
    variance: float
    variance_pct: float   # variance / revised


class ProjectBudgetResponse(BaseModel):
    project_id: UUID
    project_name: str

    summary: BudgetSummary
    items: List[BudgetItemRead]
    phase_breakdown: List[BudgetPhaseBreakdown]
    
# ---------------------------------------------------------
# Calendar Models
# ---------------------------------------------------------

class MyEventType(str, Enum):
    GENERAL = "GENERAL"
    MEETING = "MEETING"
    INSPECTION = "INSPECTION"

class MyEventCreate(BaseModel):
    title: str
    description: Optional[str] = None
    location: Optional[str] = None
    event_type: MyEventType = MyEventType.GENERAL
    start: datetime
    end: Optional[datetime] = None
    is_all_day: bool = False
    project_id: Optional[UUID] = None


class MyEventRead(BaseModel):
    id: UUID
    title: str
    start: datetime
    end: Optional[datetime] = None
    project_id: Optional[UUID] = None
    project_name: Optional[str] = None
    location: Optional[str] = None
    description: Optional[str] = None

    class Config:
        orm_mode = True


class CalendarEventRead(BaseModel):
    """
    Unified event type used by the /api/calendar/events endpoint.
    Matches your frontend CalendarEvent shape.
    """
    id: UUID
    title: str
    start: datetime
    end: Optional[datetime] = None
    source: Literal["my", "project"]
    project_id: Optional[UUID] = None
    project_name: Optional[str] = None
    location: Optional[str] = None    
