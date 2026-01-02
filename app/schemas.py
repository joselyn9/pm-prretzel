from datetime import datetime, date
from typing import Optional, List, Literal, Dict, Any
from uuid import UUID
from pydantic import BaseModel, EmailStr, Field, model_validator, ConfigDict
from enum import Enum
from decimal import Decimal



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

    key: Optional[str] = None
    role: Optional[str] = None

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

class ProjectMessageCreateWithAttachments(BaseModel):
    content: Optional[str] = None
    attachment_ids: List[str] = []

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
    name: str
    description: Optional[str] = None
    scheduled_date: date
    project_member_id: Optional[int] = None
    
class ActivityScheduleUpdate(BaseModel):
    scheduled_start_date: Optional[date] = None
    scheduled_end_date: Optional[date] = None
    status: Optional[str] = None
    project_member_id: Optional[int] = None  # Explicitly allow None to unassign

    class Config:
        from_attributes = True    

class ActualStartUpdate(BaseModel):
    actual_start_date: date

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
    key: str  # e.g. "FOREMAN", "HOMEOWNER", etc.


class InviteApproveResponse(BaseModel):
    project_id: UUID
    project_name: str
    user_id: UUID
    key: str
    message: str


# ---------------------------------------------------------
# PROJECT MEMBERS
# ---------------------------------------------------------


class ProjectMemberCreate(BaseModel):
    project_id: UUID
    user_id: UUID
    key: Optional[str] = None


class ProjectMemberUpdate(BaseModel):
    key: Optional[str] = None


class ProjectMemberRead(BaseModel):
    id: int
    project_id: UUID
    user_id: UUID
    key: Optional[str] = None

    class Config:
        from_attributes = True


class ProjectMemberDetail(BaseModel):
    membership_id: int
    user_id: UUID
    full_name: Optional[str] = None
    email: Optional[EmailStr] = None
    phone_number: Optional[str] = None
    key: Optional[str] = None
    name: Optional[str] = None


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

class BudgetTemplateType(str, Enum):
    COMPREHENSIVE = "COMPREHENSIVE"
    STANDARD = "STANDARD"
    BASIC = "BASIC"


# ============= Budget Template Schemas =============

class BudgetTemplateRead(BaseModel):
    id: UUID
    name: str
    description: Optional[str] = None
    template_type: BudgetTemplateType
    fields_config: Dict[str, Any]
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


# ============= Project Budget Schemas =============

class ProjectBudgetCreate(BaseModel):
    template_id: UUID
    budget_name: Optional[str] = None
    total_budget: Optional[Decimal] = Field(default=Decimal(0), max_digits=15, decimal_places=2)
    contingency_percentage: Optional[Decimal] = Field(default=Decimal(0), max_digits=5, decimal_places=2)


class ProjectBudgetUpdate(BaseModel):
    template_id: Optional[UUID] = None
    budget_name: Optional[str] = None
    total_budget: Optional[Decimal] = Field(default=None, max_digits=15, decimal_places=2)
    contingency_percentage: Optional[Decimal] = Field(default=None, max_digits=5, decimal_places=2)
    is_locked: Optional[bool] = None


class ProjectBudgetRead(BaseModel):
    id: UUID
    project_id: UUID
    template_id: UUID
    template_type: BudgetTemplateType
    template_name: str
    budget_name: Optional[str] = None
    total_budget: Decimal
    contingency_percentage: Decimal
    is_locked: bool
    created_by: Optional[UUID] = None
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


# ============= Budget Item Schemas =============

class BudgetItemCreate(BaseModel):
    # Optional fields for comprehensive template
    phase: Optional[str] = None
    category: Optional[str] = None
    cost_code: Optional[str] = None
    
    # Required fields
    description: str
    
    # Optional unit cost tracking
    quantity: Optional[Decimal] = Field(default=None, max_digits=15, decimal_places=4)
    unit_cost: Optional[Decimal] = Field(default=None, max_digits=15, decimal_places=2)
    
    # Budget fields
    original_budget: Decimal = Field(default=Decimal(0), max_digits=15, decimal_places=2)
    approved_changes: Optional[Decimal] = Field(default=Decimal(0), max_digits=15, decimal_places=2)
    committed_cost: Optional[Decimal] = Field(default=Decimal(0), max_digits=15, decimal_places=2)
    actual_cost: Decimal = Field(default=Decimal(0), max_digits=15, decimal_places=2)
    forecast_cost: Decimal = Field(default=Decimal(0), max_digits=15, decimal_places=2)
    
    # Metadata
    notes: Optional[str] = None
    line_number: Optional[int] = None


class BudgetItemUpdate(BaseModel):
    phase: Optional[str] = None
    category: Optional[str] = None
    cost_code: Optional[str] = None
    description: Optional[str] = None
    quantity: Optional[Decimal] = Field(default=None, max_digits=15, decimal_places=4)
    unit_cost: Optional[Decimal] = Field(default=None, max_digits=15, decimal_places=2)
    original_budget: Optional[Decimal] = Field(default=None, max_digits=15, decimal_places=2)
    approved_changes: Optional[Decimal] = Field(default=None, max_digits=15, decimal_places=2)
    committed_cost: Optional[Decimal] = Field(default=None, max_digits=15, decimal_places=2)
    actual_cost: Optional[Decimal] = Field(default=None, max_digits=15, decimal_places=2)
    forecast_cost: Optional[Decimal] = Field(default=None, max_digits=15, decimal_places=2)
    notes: Optional[str] = None
    line_number: Optional[int] = None


class BudgetItemRead(BaseModel):
    id: UUID
    project_budget_id: UUID
    project_id: UUID
    project_name: Optional[str] = None
    
    # Template-dependent fields
    phase: Optional[str] = None
    category: Optional[str] = None
    cost_code: Optional[str] = None
    
    # Common fields
    description: str
    quantity: Optional[Decimal] = None
    unit_cost: Optional[Decimal] = None
    original_budget: Decimal
    approved_changes: Decimal
    committed_cost: Decimal
    actual_cost: Decimal
    forecast_cost: Decimal
    
    # Calculated fields (can be computed in route)
    revised_budget: Optional[Decimal] = None
    variance: Optional[Decimal] = None
    variance_percentage: Optional[Decimal] = None
    
    # Metadata
    notes: Optional[str] = None
    line_number: Optional[int] = None
    created_by: Optional[UUID] = None
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


# ============= Budget Summary Schemas =============

class BudgetSummary(BaseModel):
    project_id: UUID
    project_name: str
    template_type: BudgetTemplateType
    total_original: Decimal
    total_changes: Decimal
    total_revised: Decimal
    total_committed: Decimal
    total_actual: Decimal
    total_forecast: Decimal
    total_variance: Decimal
    variance_percentage: Decimal
    item_count: int


class ProjectBudgetWithItems(BaseModel):
    budget: ProjectBudgetRead
    items: List[BudgetItemRead]
    summary: BudgetSummary

    class Config:
        from_attributes = True


# ============= Budget Snapshot Schemas =============

class BudgetSnapshotCreate(BaseModel):
    snapshot_name: str
    snapshot_date: date = Field(default_factory=date.today)


class BudgetSnapshotRead(BaseModel):
    id: UUID
    project_budget_id: UUID
    snapshot_name: str
    snapshot_date: date
    snapshot_data: Dict[str, Any]
    created_by: Optional[UUID] = None
    created_at: datetime

    class Config:
        from_attributes = True
    
# ---------------------------------------------------------
# Calendar Models
# ---------------------------------------------------------

class MyEventType(str, Enum):
    GENERAL = "GENERAL"
    MEETING = "MEETING"
    INSPECTION = "INSPECTION"
    

class MyEventCreate(BaseModel):
    title: str
    start: datetime
    end: Optional[datetime] = None
    project_id: Optional[UUID] = None
    location: Optional[str] = None
    description: Optional[str] = None
    event_type: str = "GENERAL"
    is_all_day: bool = False
    color: Optional[str] = None  # only for non-project events

class MyEventUpdate(BaseModel):
    model_config = ConfigDict(populate_by_name=True, extra="forbid")

    title: Optional[str] = None
    start_time: Optional[datetime] = Field(default=None, alias="start")
    end_time: Optional[datetime] = Field(default=None, alias="end")
    project_id: Optional[UUID] = None
    location: Optional[str] = None
    description: Optional[str] = None
    event_type: Optional[str] = None
    is_all_day: Optional[bool] = None
    color: Optional[str] = None

class MyEventRead(BaseModel):
    model_config = ConfigDict(from_attributes=True, populate_by_name=True)

    id: UUID
    title: str

    start: datetime = Field(alias="start_time")
    end: Optional[datetime] = Field(default=None, alias="end_time")

    project_id: Optional[UUID] = None
    project_name: Optional[str] = None

    location: Optional[str] = None
    description: Optional[str] = None

    source: str = "my"

    event_type: str = "GENERAL"
    is_all_day: bool = False
    color: Optional[str] = None

class CalendarEventRead(BaseModel):
    id: UUID
    title: str
    project_id: Optional[UUID] = None
    project_name: Optional[str] = None
    start: datetime
    end: Optional[datetime] = None
    location: Optional[str] = None
    description: Optional[str] = None
    source: Literal["my"] = "my"
    event_type: str = "GENERAL"
    is_all_day: bool = False
    color: Optional[str] = None
    
    
# ============================================================================
# DAILY PROGRESS SCHEMAS    

class DailyProgressStage(str, Enum):
    """Progress stages in order"""
    ON_SITE = "on_site"
    POST_PROGRESS = "post_progress"
    DONE = "done"


class DailyProgressUpdate(BaseModel):
    """Update a single progress stage"""
    stage: DailyProgressStage
    notes: Optional[str] = None


class DailyProgressRead(BaseModel):
    """Current daily progress for a team member"""
    id: UUID
    activity_schedule_id: UUID
    progress_date: date
    on_site_at: Optional[datetime] = None
    posted_progress_at: Optional[datetime] = None
    done_at: Optional[datetime] = None
    notes: Optional[str] = None
    
    class Config:
        from_attributes = True

class AttendanceOut(BaseModel):
    id: UUID
    project_id: UUID
    activity_schedule_id: UUID
    member_id: int
    checked_in_at: datetime
    checked_out_at: Optional[datetime] = None

    class Config:
        from_attributes = True

# ============================================================================
# COMPLETION SUBMISSION SCHEMAS
# ============================================================================

class CompletionSubmit(BaseModel):
    actual_end_date: date = Field(..., description="The date the activity was actually completed")

    class Config:
        from_attributes = True
        
class CompletionReviewRequest(BaseModel):
    action: str = Field(..., pattern="^(approve|decline)$")
    decline_reason: Optional[str] = None

    class Config:
        from_attributes = True
        
class CompletionDeclineRequest(BaseModel):
    reason: str = Field(..., min_length=1, description="Reason for declining the completion")

    class Config:
        from_attributes = True


class CompletionApprovalAction(BaseModel):
    """Owner approves or declines completion"""
    action: Literal["approve", "decline"]
    decline_reason: Optional[str] = None


class ActivityCompletionRead(BaseModel):
    id: UUID
    project_id: UUID
    activity_schedule_id: UUID
    project_member_id: int
    submitted_actual_end_date: date
    status: str  # "pending", "approved", "declined"
    decline_reason: Optional[str] = None
    reviewed_at: Optional[datetime] = None
    reviewed_by_id: Optional[int] = None
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


# ============================================================================
# RATING SCHEMAS
# ============================================================================

class MemberRatingCreate(BaseModel):
    """Owner rates a team member after completion"""
    ontime_rating: int = Field(..., ge=1, le=5, description="Rating 1-5 for being on time")
    respectful_rating: int = Field(..., ge=1, le=5, description="Rating 1-5 for respectfulness")
    easy_to_work_with_rating: int = Field(..., ge=1, le=5, description="Rating 1-5 for ease of collaboration")
    work_quality_rating: int = Field(..., ge=1, le=5, description="Rating 1-5 for work quality")
    review_text: Optional[str] = Field(None, description="Written review")


class MemberRatingRead(BaseModel):
    """Team member's rating from owner"""
    id: UUID
    activity_schedule_id: UUID
    project_member_id: int
    rated_by_user_id: UUID
    ontime_rating: int
    respectful_rating: int
    easy_to_work_with_rating: int
    work_quality_rating: int
    overall_score: Decimal
    review_text: Optional[str] = None
    created_at: datetime
    
    class Config:
        from_attributes = True


# ============================================================================
# EXTENDED ACTIVITY SCHEDULE SCHEMA
# ============================================================================

class ActivityScheduleDetailedRead(BaseModel):
    """Extended activity schedule with completion and rating info"""
    id: UUID
    project_id: UUID
    activity_id: UUID
    activity_name: str
    project_member_id: Optional[int] = None
    member_name: Optional[str] = None
    
    # Dates
    scheduled_start_date: date
    scheduled_end_date: Optional[date] = None
    actual_start_date: Optional[date] = None
    actual_end_date: Optional[date] = None
    
    # Status
    status: str
    
    # Extended info
    pending_completion: Optional[ActivityCompletionRead] = None
    rating: Optional[MemberRatingRead] = None
    todays_progress: Optional[DailyProgressRead] = None
    
    class Config:
        from_attributes = True


# ============================================================================
# NOTIFICATION SCHEMAS (if not already in your schemas.py)
# ============================================================================

class NotificationRead(BaseModel):
    """Notification for user"""
    id: UUID
    type: str
    message: str
    project_id: Optional[UUID] = None
    is_read: bool
    created_at: datetime
    due_at: Optional[datetime] = None
    
    class Config:
        from_attributes = True


class NotificationUpdate(BaseModel):
    """Mark notification as read"""
    is_read: bool = True