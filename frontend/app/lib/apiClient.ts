// frontend/app/lib/apiClient.ts

import { start } from "repl";
import { API_BASE_URL, isDevelopment, ENVIRONMENT } from './config';

// Log API configuration
if (isDevelopment && typeof window !== 'undefined') {
    console.log('API Client initialized:', {
        environment: ENVIRONMENT,
        baseUrl: API_BASE_URL
    });
}

if (!API_BASE_URL) {
    throw new Error("API_BASE_URL could not be determined!");
}

export { API_BASE_URL };
/* -------------------------------------------------------------------------- */
/*                                  AUTH TYPES                                */
/* -------------------------------------------------------------------------- */

export type LanguageCode =
    | "en"
    | "zh"
    | "ja"
    | "de"
    | "ko"
    | "es"
    | "fr"
    | "ru"
    | "ar";

export const LANGUAGE_OPTIONS: { code: LanguageCode; label: string }[] = [
    { code: "en", label: "English" },
    { code: "zh", label: "Mandarin Chinese" },
    { code: "ja", label: "Japanese" },
    { code: "de", label: "German" },
    { code: "ko", label: "Korean" },
    { code: "es", label: "Spanish" },
    { code: "fr", label: "French" },
    { code: "ru", label: "Russian" },
    { code: "ar", label: "Arabic" },
];

export interface TokenResponse {
    access_token: string;
    token_type: string;
    user: {
        id: string;
        email?: string | null;
        phone_number?: string | null;
        full_name?: string | null;
        company_name?: string | null;
        preferred_language?: LanguageCode | null;
        is_active: boolean;
        created_at?: string | null;
    };
}

export interface MeResponse {
    id: string;
    full_name?: string | null;
    email?: string | null;
    preferred_language?: LanguageCode | null;
    avatar_url: string | null;
}

/* -------------------------------------------------------------------------- */
/*                         DASHBOARD / PROJECT SUMMARY                        */
/* -------------------------------------------------------------------------- */

//  Summary of today’s activities for the project card
export interface ProjectActivityTodaySummary {
    id: string;
    title: string;
    member_name?: string | null;
    member_on_site?: boolean;
}

//  Project summary for dashboard / project cards
export type ProjectSummary = {
    project_id: string;
    project_name: string;
    description?: string | null;
    status?: string | null;
    key?: string | null;
    name?: string | null;

    address_line1?: string | null;
    address_line2?: string | null;
    city?: string | null;
    state?: string | null;
    postal_code?: string | null;

    latitude?: number | null;
    longitude?: number | null;

    completion_percentage: number;
    has_unread_messages: boolean;
    todays_activities: any[]; // or ProjectActivityTodaySummary

    project_type?: string | null;
    start_date?: string | null;
    actual_start_date?: string | null;
    actual_end_date?: string | null;
    end_date?: string | null;
    is_owner?: boolean | null;
    is_active?: boolean | null;
    archived_at?: string | null;
};


// Payload coming from the Project Settings dialog
export type UpdateProjectPayload = {
    project_name?: string;
    description?: string;
    address_line1?: string;
    address_line2?: string;
    city?: string;
    state?: string;
    postal_code?: string;
    status?: string;
    project_type?: string | null;
    end_date?: string | null;
    start_date?: string | null;
    actual_start_date?: string | null;
    actual_end_date?: string | null;
};

export type RecentActivityItem = {
    id: string;
    actor_initials: string;
    actor_name: string;
    message: string;
    project_name: string;
    minutes_ago: number;
    accent: string; // "teal" | "coral" etc
};

export async function fetchRecentActivity(): Promise<RecentActivityItem[]> {
    return apiFetch<RecentActivityItem[]>("/api/activity/recent");
}

/* -------------------------------------------------------------------------- */
/*                              MEMBER / INVITES                              */
/* -------------------------------------------------------------------------- */

export interface ProjectMemberDetail {
    membership_id: number;
    user_id: string;
    full_name?: string | null;
    email?: string | null;
    phone_number?: string | null;
    key?: string | null;
    name?: string | null;
}

export interface InviteCreatedResponse {
    token: string;
    project_id: string;
    project_name: string;
    invitee_email?: string | null;
    invitee_phone?: string | null;
    status: string;
}

export interface InvitePendingForPM {
    id: string;
    project_id: string;
    project_name: string;
    invitee_user_id?: string | null;
    invitee_name?: string | null;
    invitee_email?: string | null;
    invitee_phone?: string | null;
    status: string;
    accepted_at?: string | null;
}

export interface InviteInfo {
    project_name: string;
    project_id: string;
    status: string;
    invitee_email?: string | null;
    invitee_phone?: string | null;
    has_account: boolean;
}

export interface InviteAcceptPayload {
    email?: string;
    phone_number?: string;
    password?: string;
    full_name?: string;
    company_name?: string;
}

export interface InviteAcceptResponse {
    project_id: string;
    project_name: string;
    message: string;
}

/* -------------------------------------------------------------------------- */
/*                              ASSISTANT MESSAGES                            */
/* -------------------------------------------------------------------------- */

export interface ProjectAssistantResponse {
    reply: string;
    project_id: string;
    user_message_id: string;
    assistant_message_id: string;
    run_id: string;
}

export interface ProjectAssistantMessage {
    id: string;
    role: "user" | "assistant";
    content: string;
    created_at?: string | null;
}

export interface ProjectAssistantHistoryResponse {
    messages: ProjectAssistantMessage[];
}

export interface TranslationResponse {
    translated_text: string;
    target_language: LanguageCode;
    detected_source_language?: string | null;
}

/* -------------------------------------------------------------------------- */
/*                                RAG DOCUMENTS                               */
/* -------------------------------------------------------------------------- */

export interface ProjectTextNote {
    id: string;
    project_id: string;
    title: string;
    content: string;
    created_at: string;
    created_by_id?: string | null;
}

export type ProjectDocument = {
    id: string;
    project_id: string;
    file_name: string;
    mime_type: string;
    url: string;
    size_bytes?: number;
    is_rag_enabled: boolean;
    created_at: string;
    uploaded_by_name?: string | null;
};

/* -------------------------------------------------------------------------- */
/*                                Budgeting                              */
/* -------------------------------------------------------------------------- */

export type BudgetTemplateType = 'COMPREHENSIVE' | 'STANDARD' | 'BASIC';

export interface BudgetTemplate {
    id: string;
    name: string;
    description: string;
    template_type: BudgetTemplateType;
    fields_config: {
        fields: string[];
        features: string[];
    };
    created_at: string;
    updated_at: string;
}

export interface BudgetItem {
    id: string;
    project_budget_id: string;
    project_id: string;
    project_name?: string;
    phase?: string;
    category?: string;
    cost_code?: string;
    description: string;
    quantity?: number;
    unit_cost?: number;
    original_budget: number;
    approved_changes: number;
    committed_cost: number;
    actual_cost: number;
    forecast_cost: number;
    revised_budget?: number;
    variance?: number;
    variance_percentage?: number;
    notes?: string;
    line_number?: number;
    created_by?: string;
    created_at: string;
    updated_at: string;
}

export interface ProjectBudget {
    id: string;
    project_id: string;
    template_id: string;
    template_type: BudgetTemplateType;
    template_name: string;
    budget_name?: string;
    total_budget: number;
    contingency_percentage: number;
    is_locked: boolean;
    created_by?: string;
    created_at: string;
    updated_at: string;
}

export interface BudgetSummary {
    project_id: string;
    project_name: string;
    template_type: BudgetTemplateType;
    total_original: number;
    total_changes: number;
    total_revised: number;
    total_committed: number;
    total_actual: number;
    total_forecast: number;
    total_variance: number;
    variance_percentage: number;
    item_count: number;
}

export interface ProjectBudgetWithItems {
    budget: ProjectBudget;
    items: BudgetItem[];
    summary: BudgetSummary;
}

export interface BudgetItemCreatePayload {
    phase?: string;
    category?: string;
    cost_code?: string;
    description: string;
    quantity?: number;
    unit_cost?: number;
    original_budget: number;
    approved_changes?: number;
    committed_cost?: number;
    actual_cost: number;
    forecast_cost: number;
    notes?: string;
    line_number?: number;
}



// ---- FILE-BASED PROJECT DOCUMENTS (what the new UI uses) ----

// List files for a project
export async function fetchProjectFileDocuments(projectId: string): Promise<ProjectDocument[]> {
    return apiFetch<ProjectDocument[]>(`/api/projects/${projectId}/files`);
}

/**
 * Backwards-compatible alias used by the chat page.
 * Treat project "documents" == project file records.
 */
export async function fetchProjectDocuments(
    projectId: string
): Promise<ProjectDocument[]> {
    return fetchProjectFileDocuments(projectId);
}

// NOTE TEXT-NOTE HELPERS STILL HERE (unused for the new UI, but kept in case
// you later reintroduce a notes feature with matching backend routes).

export async function fetchProjectTextNotes(projectId: string) {
    return apiFetch(`/api/projects/${projectId}/text-notes`);
}

export async function createProjectTextNote(
    projectId: string,
    title: string,
    content: string
) {
    return apiFetch(`/api/projects/${projectId}/text-notes`, {
        method: "POST",
        body: JSON.stringify({ title, content }),
    });
}

export async function updateProjectTextNote(
    projectId: string,
    noteId: string,
    payload: { title: string; content: string }
) {
    return apiFetch(`/api/projects/${projectId}/text-notes/${noteId}`, {
        method: "PUT",
        body: JSON.stringify(payload),
    });
}

export async function deleteProjectTextNote(projectId: string, noteId: string) {
    return apiFetch(`/api/projects/${projectId}/text-notes/${noteId}`, {
        method: "DELETE",
    });
}

/* -------------------------------------------------------------------------- */
/*                           ACTIVITIES + CHECK-INS                           */
/* -------------------------------------------------------------------------- */

export interface Activity {
    id: string;
    activity_id: string;
    project_id: string;
    project_member_id?: number | null;
    title: string;
    description?: string | null;
    scheduled_date?: string | null;
    status?: string | null;
    completed_at?: string | null;
}

export interface ActivityCreatePayload {
    activity_id: string;
    scheduled_start_date: string;
    scheduled_end_date?: string;
    project_member_id?: number | null;
}

export interface ActivityUpdatePayload {
    title?: string;
    description?: string;
    scheduled_date?: string;
    status?: string; // SCHEDULED, IN_PROGRESS, COMPLETED, BLOCKED, CANCELLED
}

export interface MemberCheckIn {
    id: string;
    project_id: string;
    project_member_id: number;
    activity_id?: string | null;
    check_in_time: string;
    check_out_time?: string | null;
    notes?: string | null;
}

export type ActivityScheduleRead = {
    id: string;
    project_id: string;
    activity_id: string;
    title: string;
    description?: string | null;
    project_member_id?: number | null;

    scheduled_start_date: string;
    scheduled_end_date?: string | null;
    actual_start_date?: string | null;
    actual_end_date?: string | null;
    status?: string | null;
};

// frontend/app/lib/apiClient.ts

export type ProjectAttendance = {
    id: number;
    project_id: string;
    activity_schedule_id: string | null;
    member_id: number;

    checked_in_at: string;
    checked_out_at: string | null;

    checked_in_lat?: number | null;
    checked_in_lon?: number | null;
    checked_out_lat?: number | null;
    checked_out_lon?: number | null;

    notes?: string | null;
};

export type AttendanceOut = {
    notes?: string | null;
};

// ✅ CHECK IN
export async function checkInActivity(
    projectId: string,
    activityScheduleId: string,
    body: AttendanceOut = {}
): Promise<ProjectAttendance> {
    return apiFetch<ProjectAttendance>(
        `/api/projects/${encodeURIComponent(projectId)}/activities/${encodeURIComponent(
            activityScheduleId
        )}/checkin`,
        {
            method: "POST",
            body: JSON.stringify(body),
        }
    );
}

// ✅ CHECK OUT
export async function checkOutActivity(
    projectId: string,
    activityScheduleId: string,
    body: AttendanceOut = {}
): Promise<ProjectAttendance> {
    return apiFetch<ProjectAttendance>(
        `/api/projects/${encodeURIComponent(projectId)}/activities/${encodeURIComponent(
            activityScheduleId
        )}/checkout`,
        {
            method: "POST",
            body: JSON.stringify(body),
        }
    );
}



/* -------------------------------------------------------------------------- */
/*                           HUMAN PROJECT MESSAGES                           */
/* -------------------------------------------------------------------------- */

export interface ProjectMessageAttachment {
    id: string;
    file_name: string;
    file_type?: string | null;
    file_size?: number | null;
    storage_url?: string | null;
    thumbnail_url?: string | null;
}

export interface ProjectMessage {
    id: string;
    project_id: string;
    sender_id?: string | null;
    sender_name?: string | null;
    content: string;
    message_type: string;
    created_at: string;
    attachments: ProjectMessageAttachment[];
}

/* -------------------------------------------------------------------------- */
/*                            TOKEN / AUTH HELPERS                            */
/* -------------------------------------------------------------------------- */

const TOKEN_KEY = "pretzel_access_token";

export function saveToken(token: string) {
    if (typeof window === "undefined") return;
    localStorage.setItem(TOKEN_KEY, token);
}

export function getToken(): string | null {
    if (typeof window === "undefined") return null;
    return localStorage.getItem(TOKEN_KEY);
}

export function clearToken() {
    if (typeof window === "undefined") return;
    localStorage.removeItem(TOKEN_KEY);
}

/* -------------------------------------------------------------------------- */
/*                              GENERIC API FETCH                             */
/* -------------------------------------------------------------------------- */

async function apiFetch<T>(
    path: string,
    options: RequestInit = {},
    withAuth = true
): Promise<T> {
    const isFormData = options.body instanceof FormData;

    const headers: Record<string, string> = {
        ...(options.headers as Record<string, string> | undefined),
    };

    // Only set JSON Content-Type if we're NOT sending FormData
    if (!isFormData && !headers["Content-Type"]) {
        headers["Content-Type"] = "application/json";
    }

    if (withAuth) {
        const token = getToken();
        if (!token) {
            throw new Error("Not authenticated: missing access token.");
        }
        headers["Authorization"] = `Bearer ${token}`;
    }

    let res: Response;
    try {
        res = await fetch(`${API_BASE_URL}${path}`, {
            ...options,
            headers,
        });
    } catch (err: any) {
        console.error("[apiFetch] network error:", err);
        const msg = String(err?.message || "").toLowerCase();
        if (msg.includes("failed to fetch") || msg.includes("network")) {
            throw new Error(
                "Network or CORS error talking to the Pretzel API. " +
                "Check that the backend is running and CORS is configured."
            );
        }
        throw new Error(`Network error calling API: ${err?.message || "unknown error"}`);
    }

    if (!res.ok) {
        let message = `Request failed with status ${res.status}`;

        try {
            const data = await res.json();
            console.error("[apiFetch] error response:", data);

            if (Array.isArray((data as any).detail)) {
                const parts = (data as any).detail.map((d: any) => {
                    const loc = Array.isArray(d.loc) ? d.loc.join(".") : d.loc;
                    return `${loc}: ${d.msg}`;
                });
                message = `(${res.status}) ${parts.join(" | ")}`;
            } else if ((data as any).detail) {
                const d = (data as any).detail;
                const detail = typeof d === "string" ? d : JSON.stringify(d);
                message = `(${res.status}) ${detail}`;
            }
        } catch {
            // ignore parse errors
        }

        throw new Error(message);
    }

    if (res.status === 204) {
        return undefined as unknown as T;
    }

    return res.json();
}


/* -------------------------------------------------------------------------- */
/*                                   AUTH API                                 */
/* -------------------------------------------------------------------------- */

export type LoginPayload = {
    identifier: string;
    password: string;
};

export async function loginUser(payload: LoginPayload): Promise<TokenResponse> {
    const res = await fetch(`${API_BASE_URL}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
    });

    if (!res.ok) {
        let msg = "Login failed.";
        try {
            const data = await res.json();
            if ((data as any)?.detail) msg = (data as any).detail;
        } catch { }
        throw new Error(msg);
    }

    const data: TokenResponse = await res.json();
    saveToken(data.access_token);
    return data;
}

// Convenience wrapper for your login page form
export async function login(identifier: string, password: string) {
    return loginUser({ identifier, password });
}

export async function googleLogin(idToken: string): Promise<TokenResponse> {
    const res = await fetch(`${API_BASE_URL}/api/auth/google`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id_token: idToken }),
    });

    if (!res.ok) {
        let msg = res.statusText || "Login failed";
        try {
            const data = await res.json();
            if ((data as any)?.detail) msg = (data as any).detail;
        } catch {
        }
        throw new Error(msg);
    }

    const data: TokenResponse = await res.json();
    // Save the JWT so /api/auth/me & others can use it
    saveToken(data.access_token);
    return data;
}

// Registration for email/password users
export type RegisterPayload = {
    email?: string;
    phone_number?: string;
    full_name?: string;
    company_name?: string;
    password: string;
    preferred_language?: LanguageCode;

    // Optional
    join_mode?: "creator" | "member" | "contractor";
    project_id?: string;
    activity_id?: string;
    avatar_url?: string | null;
};

export async function registerUser(payload: RegisterPayload) {
    const res = await fetch(`${API_BASE_URL}/api/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
    });

    if (!res.ok) {
        let text: string;
        try {
            text = await res.text();
        } catch {
            text = "<no body>";
        }
        throw new Error(`Register failed: ${res.status} ${text}`);
    }

    return res.json();
}


// Current authenticated user (for dashboard/nav)
export async function getCurrentUser(): Promise<MeResponse | null> {
    const token = getToken();
    if (!token) return null;

    const res = await fetch(`${API_BASE_URL}/api/auth/me`, {
        headers: {
            Authorization: `Bearer ${token}`,
        },
    });

    if (res.status === 401) {
        clearToken();
        return null;
    }

    if (!res.ok) {
        return null;
    }

    return res.json();
}

/* -------------------------------------------------------------------------- */
/*                           NOTIFICATION HELPERS                             */
/* -------------------------------------------------------------------------- */

export async function getUnreadNotificationCount(): Promise<number> {
    const token = getToken();
    if (!token) return 0;

    const res = await fetch(
        `${API_BASE_URL}/api/notifications/unread-count`,
        {
            headers: {
                Authorization: `Bearer ${token}`,
            },
        }
    );

    if (!res.ok) return 0;

    const data = await res.json();
    return typeof data.count === "number" ? data.count : 0;
}

/* -------------------------------------------------------------------------- */
/*                               PROJECT API CALLS                            */
/* -------------------------------------------------------------------------- */

export async function updateProject(
    projectId: string,
    payload: UpdateProjectPayload
): Promise<ProjectSummary> {
    const body: any = {
        name: payload.project_name,
        description: payload.description,
        address_line1: payload.address_line1,
        address_line2: payload.address_line2,
        city: payload.city,
        state: payload.state,
        postal_code: payload.postal_code,
        status: payload.status,
        project_type: payload.project_type,
        end_date: payload.end_date,
        start_date: payload.start_date,
        actual_start_date: payload.actual_start_date,
        actual_end_date: payload.actual_end_date,
    };

    return apiFetch<ProjectSummary>(`/api/projects/${projectId}`, {
        method: "PATCH",
        body: JSON.stringify(body),
    });
}

export async function fetchMyProjects(opts?: { include_archived?: boolean }) {
    const token = getToken();
    if (!token) throw new Error("Not authenticated");

    const params = new URLSearchParams();
    if (opts?.include_archived) params.set("include_archived", "true");

    const res = await fetch(
        `${API_BASE_URL}/api/projects/my?${params.toString()}`,
        {
            headers: {
                Authorization: `Bearer ${token}`,
            },
        }
    );

    if (!res.ok) throw new Error("Failed to fetch projects");
    return res.json();
}

export async function createProject(
    name: string,
    description?: string
): Promise<ProjectSummary> {
    return apiFetch<ProjectSummary>("/api/projects", {
        method: "POST",
        body: JSON.stringify({ name, description }),
    });
}

/* -------------------------------------------------------------------------- */
// Project Intake 
/* -------------------------------------------------------------------------- */
export interface ProjectIntakeAISuggestionActivity {
    name: string;
    description?: string | null;
}

export interface ProjectIntakeAISuggestions {
    proposed_description: string;
    proposed_activities: ProjectIntakeAISuggestionActivity[];
}

export async function saveProjectIntake(projectId: string, payload: any) {
    return apiFetch(`/api/projects/${projectId}/intake`, {
        method: "POST",
        body: JSON.stringify(payload),
    });
}

export async function fetchProjectIntake(projectId: string) {
    return apiFetch(`/api/projects/${projectId}/intake`);
}

export async function patchProjectIntake(projectId: string, patch: any) {
    return apiFetch(`/api/projects/${projectId}/intake`, {
        method: "PATCH",
        body: JSON.stringify({ patch }),
    });
}

export type ProposedActivitySuggestion = {
    name: string;
    description?: string | null;
    rationale?: string | null;
};


export async function fetchProjectIntakeAISuggestions(
    projectId: string
): Promise<ProjectIntakeAISuggestions> {
    return apiFetch<ProjectIntakeAISuggestions>(
        `/api/projects/${projectId}/intake/ai-suggestions`
    );
}

export async function fetchProjectById(
    projectId: string
): Promise<ProjectSummary> {
    return apiFetch<ProjectSummary>(`/api/projects/${projectId}`);
}

export async function fetchProjectMembers(
    projectId: string
): Promise<ProjectMemberDetail[]> {
    return apiFetch<ProjectMemberDetail[]>(
        `/api/projects/${projectId}/members`
    );
}

export async function deleteProject(projectId: string): Promise<void> {
    const token = getToken();
    if (!token) {
        throw new Error("Not authenticated");
    }

    const url = `${API_BASE_URL}/api/projects/${projectId}`;
    const response = await fetch(url, {
        method: "DELETE",
        headers: {
            Authorization: `Bearer ${token}`,
        },
    });

    if (!response.ok) {
        let errorMessage = "Failed to delete project";
        try {
            const errorData = await response.json();
            errorMessage = errorData.detail || errorData.message || errorMessage;
        } catch {
            // If JSON parsing fails, use status text
            errorMessage = response.statusText || errorMessage;
        }
        throw new Error(errorMessage);
    }

    // 204 No Content - no body to parse
    return;
}

export async function archiveProject(projectId: string) {
    const token = getToken();
    if (!token) throw new Error("Not authenticated");

    const res = await fetch(`${API_BASE_URL}/api/projects/${projectId}/archive`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
    });

    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Failed to archive project" }));
        throw new Error(err.detail || "Failed to archive project");
    }
}

export async function restoreProject(projectId: string) {
    const token = getToken();
    if (!token) throw new Error("Not authenticated");

    const res = await fetch(`${API_BASE_URL}/api/projects/${projectId}/restore`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
    });

    if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Failed to restore project" }));
        throw new Error(err.detail || "Failed to restore project");
    }
}
/* -------------------------------------------------------------------------- */
/*                        PROJECT ASSISTANT (PER PROJECT)                     */
/* -------------------------------------------------------------------------- */

export async function sendProjectChat(
    projectId: string,
    message: string
): Promise<ProjectAssistantResponse> {
    return apiFetch<ProjectAssistantResponse>(
        `/api/projects/${projectId}/assistant/chat`,
        {
            method: "POST",
            body: JSON.stringify({ message }),
        }
    );
}

export async function fetchProjectChatHistory(
    projectId: string
): Promise<ProjectAssistantHistoryResponse> {
    return apiFetch<ProjectAssistantHistoryResponse>(
        `/api/projects/${projectId}/assistant/history`
    );
}

// Translate any text (e.g., chat message) to a target language (defaults to user preference)
export async function translateText(
    text: string,
    target_language?: LanguageCode
): Promise<TranslationResponse> {
    return apiFetch<TranslationResponse>("/assistant/translate", {
        method: "POST",
        body: JSON.stringify({ text, target_language }),
    });
}

/* -------------------------------------------------------------------------- */
/*                                 INVITE CALLS                               */
/* -------------------------------------------------------------------------- */

export async function createInvite(
    projectId: string,
    invitee_email?: string,
    invitee_phone?: string
): Promise<InviteCreatedResponse> {
    return apiFetch<InviteCreatedResponse>(
        `/api/projects/${projectId}/invites`,
        {
            method: "POST",
            body: JSON.stringify({ invitee_email, invitee_phone }),
        }
    );
}

export async function fetchInvitesAwaitingApproval(
    projectId: string
): Promise<InvitePendingForPM[]> {
    return apiFetch<InvitePendingForPM[]>(
        `/api/projects/${projectId}/invites/awaiting-approval`
    );
}

// Invitee side – these may or may not be prefixed with /api depending on backend
export async function fetchInviteInfo(token: string): Promise<InviteInfo> {
    // Assuming invites router is under /api
    return apiFetch<InviteInfo>(`/api/invites/${token}`, {}, false);
}

export async function acceptInvite(
    token: string,
    payload: InviteAcceptPayload
): Promise<InviteAcceptResponse> {
    return apiFetch<InviteAcceptResponse>(
        `/api/invites/${token}/accept`,
        {
            method: "POST",
            body: JSON.stringify(payload),
        },
        false
    );
}

/* -------------------------------------------------------------------------- */
/*                         PROJECT DOCUMENT (RAG) CALLS                       */
/* -------------------------------------------------------------------------- */
/* Legacy text-note style calls kept for reference; the new UI is using
   the file-based helpers above instead. */


function getTokenOrThrow(): string {
    const token = getToken();
    if (!token) {
        throw new Error("Not authenticated");
    }
    return token;
}

// Upload a single file (legacy documents endpoint – not used by new UI)
export async function uploadProjectFileDocument(
    projectId: string,
    file: File
): Promise<ProjectDocument> {
    const token = getTokenOrThrow();

    const formData = new FormData();
    formData.append("file", file);

    const res = await fetch(
        `${process.env.NEXT_PUBLIC_API_BASE_URL}/api/projects/${projectId}/documents/upload`,
        {
            method: "POST",
            headers: {
                Authorization: `Bearer ${token}`,
            },
            body: formData,
        }
    );

    if (!res.ok) {
        throw new Error("Failed to upload document.");
    }

    return (await res.json()) as ProjectDocument;
}

// --- Project files (binary uploads) used by the new Files tab ---

export async function uploadProjectFile(
    projectId: string,
    file: File,
    isRagEnabled: boolean
): Promise<ProjectDocument> {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("is_rag_enabled", String(isRagEnabled));

    return apiFetch<ProjectDocument>(`/api/projects/${projectId}/files`, {
        method: "POST",
        body: formData,
    });
}

export async function deleteProjectFile(projectId: string, documentId: string): Promise<void> {
    await apiFetch<void>(`/api/projects/${projectId}/files/${documentId}`, {
        method: "DELETE",
    });
}


/* -------------------------------------------------------------------------- */
/*                                  ACTIVITIES                                */
/* -------------------------------------------------------------------------- */

// GET all scheduled activities for a project (for the card + dialog)
export async function fetchProjectActivities(
    projectId: string
): Promise<ActivityScheduleRead[]> {
    return apiFetch<ActivityScheduleRead[]>(
        `/api/projects/${projectId}/activity-schedules`
    );
}


export async function createActivity(
    projectId: string,
    payload: ActivityCreatePayload
): Promise<Activity> {
    return apiFetch<Activity>(`/api/projects/${projectId}/activity-schedules`, {
        method: "POST",
        body: JSON.stringify(payload),
    });
}

export async function updateActivity(
    projectId: string,
    activityId: string,
    payload: ActivityUpdatePayload
): Promise<Activity> {
    return apiFetch<Activity>(
        `/api/projects/${projectId}/activities/${activityId}`,
        {
            method: "PATCH",
            body: JSON.stringify(payload),
        }
    );
}

// Catalog items powering the left-hand list
export interface ActivityCatalogItem {
    id: string;
    name: string;
    description?: string | null;
    is_custom?: boolean;
}

export async function fetchActivityCatalog(): Promise<ActivityCatalogItem[]> {
    return apiFetch<ActivityCatalogItem[]>("/api/activities/catalog");
}

export type ActivityDefinitionRead = {
    id: string;
    name: string;
    description?: string | null;
    is_custom?: boolean;
};

export type ActivityDefinitionCreatePayload = {
    name: string;
    description?: string | null;
};

export async function createActivityDefinition(
    payload: ActivityDefinitionCreatePayload
): Promise<ActivityDefinitionRead> {
    return apiFetch<ActivityDefinitionRead>(`/api/activities`, {
        method: "POST",
        body: JSON.stringify(payload),
    });
}

// Alias: schedules are created via createActivity (legacy name)
export async function createActivitySchedule(
    projectId: string,
    payload: ActivityCreatePayload
): Promise<Activity> {
    return createActivity(projectId, payload);
}

/* -------------------------------------------------------------------------- */
/*                                  CHECK-INS                                 */
/* -------------------------------------------------------------------------- */

export async function checkInToActivity(
    projectId: string,
    activityId: string,
    notes?: string
): Promise<MemberCheckIn> {
    return apiFetch<MemberCheckIn>(
        `/api/projects/${projectId}/activities/${activityId}/checkin`,
        {
            method: "POST",
            body: JSON.stringify(notes ? { notes } : {}),
        }
    );
}

export async function checkOut(checkinId: string): Promise<MemberCheckIn> {
    return apiFetch<MemberCheckIn>(`/api/checkins/${checkinId}/checkout`, {
        method: "POST",
    });
}

export async function startActivity(projectId: string, scheduleId: string) {
    const res = await apiFetch(`/api/projects/${projectId}/activities/${scheduleId}/start`, {
        method: "POST",
    });

    if (!res) {
        throw new Error("Failed to start activity.");
    }

    return res;
}

/* -------------------------------------------------------------------------- */
/*                                MESSAGES API                                */
/* -------------------------------------------------------------------------- */

export interface MarkMessagesReadResponse {
    project_id: string;
    messages_marked: number;
}

export async function markProjectMessagesRead(
    projectId: string
): Promise<MarkMessagesReadResponse> {
    return apiFetch<MarkMessagesReadResponse>(
        `/api/projects/${projectId}/messages/read`,
        {
            method: "POST",
            body: JSON.stringify({}),
        }
    );
}

export interface FetchProjectMessagesOptions {
    limit?: number;
    before?: string; // ISO datetime for pagination
}

export async function fetchProjectMessages(
    projectId: string,
    options: FetchProjectMessagesOptions = {}
): Promise<ProjectMessage[]> {
    const params = new URLSearchParams();
    if (options.limit) params.set("limit", String(options.limit));
    if (options.before) params.set("before", options.before);

    const qs = params.toString();
    const path =
        qs.length > 0
            ? `/api/projects/${projectId}/messages?${qs}`
            : `/api/projects/${projectId}/messages`;

    return apiFetch<ProjectMessage[]>(path);
}

export async function sendProjectMessage(
    projectId: string,
    content: string
): Promise<ProjectMessage> {
    return apiFetch<ProjectMessage>(
        `/api/projects/${projectId}/messages`,
        {
            method: "POST",
            body: JSON.stringify({ content }),
        }
    );
}

/* -------------------------------------------------------------------------- */
/*                                 CALENDAR API                               */
/* -------------------------------------------------------------------------- */
export type UpdateCalendarEventPayload = Partial<{
    title: string;
    start: string; // ISO string
    end: string | null; // ISO string or null
    project_id: string | null;
    location: string | null;
    description: string | null;
    is_all_day: boolean;
    event_type: "GENERAL" | "MEETING" | "INSPECTION";
    color: string | null;
}>;

export interface CalendarEvent {
    id: string;
    title: string;
    start: string; // ISO datetime
    end: string | null; // ISO datetime or null
    source: string; // "my" | "project" | etc.
    projectId: string | null;
    projectName?: string | null;
    location?: string | null;
    description?: string | null;
    eventType?: string | null;
    is_all_day?: boolean | null;
    color?: string | null;
}

// 🔐 Payload we send to FastAPI (must match MyEventCreate)
export interface CreateCalendarEventPayload {
    title: string;
    start: string; // ISO datetime
    end?: string | null; // ISO datetime or null
    project_id?: string | null;
    location?: string | null;
    description?: string | null;
    event_type?: "GENERAL" | "MEETING" | "INSPECTION";
    is_all_day?: boolean | null;
    color?: string | null;
}

// Raw DTO from the backend (MyEventRead)
interface MyEventDTO {
    id: string;
    title: string;
    start: string;
    end?: string | null;
    project_id?: string | null;
    project_name?: string | null;
    location?: string | null;
    description?: string | null;
    source?: string | null;
    event_type?: "GENERAL" | "MEETING" | "INSPECTION";
    is_all_day?: boolean | null;
    color?: string | null;
}

// GET /api/calendar/events
export async function fetchCalendarEvents(): Promise<CalendarEvent[]> {
    const data = await apiFetch<MyEventDTO[]>("/api/calendar/events");

    return (data || []).map((e) => ({
        id: e.id,
        title: e.title,
        start: e.start,
        end: e.end ?? null,
        source: e.source ?? "my",
        projectId: e.project_id ?? null,
        projectName: e.project_name ?? null,
        location: e.location ?? null,
        description: e.description ?? null,
        eventType: e.event_type ?? null,
        is_all_day: e.is_all_day ?? null,
        color: e.color ?? null,
    }));
}

async function safeReadError(res: Response): Promise<string> {
    try {
        const contentType = res.headers.get("content-type") || "";

        if (contentType.includes("application/json")) {
            const j = await res.json();
            return (
                j?.detail ||
                j?.message ||
                j?.error ||
                JSON.stringify(j)
            );
        }

        const t = await res.text();
        return t || `${res.status} ${res.statusText}`;
    } catch {
        return `${res.status} ${res.statusText}`;
    }
}


// POST /api/calendar/events
export async function createMyEvent(
    payload: CreateCalendarEventPayload
): Promise<CalendarEvent> {
    const e = await apiFetch<MyEventDTO>("/api/calendar/events", {
        method: "POST",
        body: JSON.stringify(payload),
    });

    return {
        id: e.id,
        title: e.title,
        start: e.start,
        end: e.end ?? null,
        source: e.source ?? "my",
        projectId: e.project_id ?? null,
        projectName: e.project_name ?? null,
        location: e.location ?? null,
        description: e.description ?? null,
        eventType: e.event_type ?? null,
        is_all_day: e.is_all_day ?? null,
    };
}

export async function updateMyEvent(
    eventId: string,
    payload: UpdateCalendarEventPayload
): Promise<CalendarEvent> {
    if (!eventId) throw new Error("Missing eventId.");

    const e = await apiFetch<MyEventDTO>(`/api/calendar/events/${eventId}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
    });

    return {
        id: e.id,
        title: e.title,
        start: e.start,
        end: e.end ?? null,
        source: e.source ?? "my",
        projectId: e.project_id ?? null,
        projectName: e.project_name ?? null,
        location: e.location ?? null,
        description: e.description ?? null,
        eventType: e.event_type ?? null,
        is_all_day: e.is_all_day ?? null,
        color: e.color ?? null,
    };
}

export async function deleteMyEvent(eventId: string) {
    if (!eventId) throw new Error("Missing eventId.");

    // Some fetch wrappers expect JSON always; this endpoint returns 204 No Content
    await apiFetch(`/api/calendar/events/${eventId}`, {
        method: "DELETE",
    });

    return true;
}

/* -------------------------------------------------------------------------- */
/*                           PROJECT MEMBER ROLES                             */
/* -------------------------------------------------------------------------- */
export type ProjectRoleKey =
    | "PROJECT_OWNER"
    | "PROJECT_CO_OWNER"
    | "PROJECT_TEAM_MEMBER";

export async function updateProjectMemberRole(
    projectId: string,
    membershipId: number,
    key: ProjectRoleKey
): Promise<ProjectMemberDetail> {
    const token = getToken();
    const res = await fetch(
        `${API_BASE_URL}/projects/${projectId}/members/${membershipId}/role`,
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: JSON.stringify({ key }),
        }
    );

    if (!res.ok) {
        const text = await res.text();
        throw new Error(
            `Failed to update member role (${res.status}): ${text || res.statusText}`
        );
    }

    return res.json();
}

export async function removeProjectMember(projectId: string, membershipId: number) {
    const token = getToken();
    const res = await fetch(`${API_BASE_URL}/api/projects/${projectId}/members/${membershipId}`, {
        method: "DELETE",
        headers: {
            Authorization: `Bearer ${token}`,
        },
    });

    if (!res.ok) {
        const msg = await safeReadError(res);
        throw new Error(msg || "Failed to remove project member.");
    }
}

export async function unassignActivityMember(
    projectId: string,
    activityScheduleId: string
): Promise<Activity> {
    return apiFetch<Activity>(
        `/api/projects/${projectId}/activity-schedules/${activityScheduleId}`,
        {
            method: "PATCH",
            body: JSON.stringify({ project_member_id: null }),
        }
    );
}

export async function assignActivityToMember(
    projectId: string,
    activityScheduleId: string,
    payload: { membership_id: number } | number
) {
    if (!projectId) throw new Error("Missing projectId.");
    if (!activityScheduleId) throw new Error("Missing activityScheduleId.");

    const token = getToken();
    if (!token) throw new Error("Not authenticated.");

    const membership_id = typeof payload === "number" ? payload : payload.membership_id;

    // ✅ Backend assigns via PATCH to activity-schedule and expects project_member_id
    const url = `${API_BASE_URL}/api/projects/${projectId}/activity-schedules/${activityScheduleId}`;

    const res = await fetch(url, {
        method: "PATCH",
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ project_member_id: membership_id }),
    });

    if (!res.ok) {
        let msg = "";
        try {
            msg = await safeReadError(res);
        } catch {
            // ignore read errors
        }
        throw new Error(msg || `Failed to assign activity (${res.status}).`);
    }

    // backend returns ActivityScheduleRead
    const text = await res.text();
    return text ? JSON.parse(text) : null;
}


export async function deleteProjectActivity(projectId: string, activityScheduleId: string) {
    const token = getToken();
    if (!token) throw new Error("Not authenticated.");

    const res = await fetch(
        `${API_BASE_URL}/api/projects/${encodeURIComponent(projectId)}/activity-schedules/${encodeURIComponent(activityScheduleId)}`,
        {
            method: "DELETE",
            headers: {
                Authorization: `Bearer ${token}`,
            },
        }
    );

    if (!res.ok) {
        throw new Error(await safeReadError(res));
    }

    return true;
}

export async function deleteProjectDocument(projectId: string, documentId: string) {
    const token = getToken();
    if (!token) throw new Error("Not authenticated.");

    const res = await fetch(
        `${API_BASE_URL}/api/projects/${encodeURIComponent(projectId)}/documents/${encodeURIComponent(documentId)}`,
        {
            method: "DELETE",
            headers: {
                Authorization: `Bearer ${token}`,
            },
        }
    );

    if (!res.ok) {
        throw new Error(await safeReadError(res));
    }

    return true;
}

export async function setScheduleActualStartDate(
    projectId: string,
    scheduleId: string,
    actualStartDate: string // "YYYY-MM-DD"
) {
    return apiFetch(`/api/projects/${projectId}/activity-schedules/${scheduleId}/actual-start`, {
        method: "PATCH",
        body: JSON.stringify({ actual_start_date: actualStartDate }),
    });
}


/* -------------------------------------------------------------------------- */
/*                                 Budget API                               */
/* -------------------------------------------------------------------------- */

// Get all budget templates
export async function fetchBudgetTemplates(): Promise<BudgetTemplate[]> {
    return apiFetch<BudgetTemplate[]>('/api/budgeting/templates');
}

// Get specific budget template
export async function fetchBudgetTemplate(templateId: string): Promise<BudgetTemplate> {
    return apiFetch<BudgetTemplate>(`/api/budgeting/templates/${templateId}`);
}

// Create budget for a project
export async function createProjectBudget(
    projectId: string,
    payload: {
        template_id: string;
        budget_name?: string;
        total_budget?: number;
        contingency_percentage?: number;
    }
): Promise<ProjectBudget> {
    return apiFetch<ProjectBudget>(`/api/budgeting/projects/${projectId}/budget`, {
        method: 'POST',
        body: JSON.stringify(payload)
    });
}

// Get project budget with items and summary
export async function fetchProjectBudget(projectId: string): Promise<ProjectBudgetWithItems> {
    return apiFetch<ProjectBudgetWithItems>(`/api/budgeting/projects/${projectId}/budget`);
}

// Update project budget settings
export async function updateProjectBudget(
    projectId: string,
    payload: {
        template_id?: string;
        budget_name?: string;
        total_budget?: number;
        contingency_percentage?: number;
        is_locked?: boolean;
    }
): Promise<ProjectBudget> {
    return apiFetch<ProjectBudget>(`/api/budgeting/projects/${projectId}/budget`, {
        method: 'PATCH',
        body: JSON.stringify(payload)
    });
}

// Create budget item
export async function createBudgetItem(
    projectId: string,
    payload: BudgetItemCreatePayload
): Promise<BudgetItem> {
    return apiFetch<BudgetItem>(`/api/budgeting/projects/${projectId}/items`, {
        method: 'POST',
        body: JSON.stringify(payload)
    });
}

// Update budget item
export async function updateBudgetItem(
    itemId: string,
    payload: Partial<BudgetItemCreatePayload>
): Promise<BudgetItem> {
    return apiFetch<BudgetItem>(`/api/budgeting/items/${itemId}`, {
        method: 'PUT',
        body: JSON.stringify(payload)
    });
}

// Delete budget item
export async function deleteBudgetItem(itemId: string): Promise<void> {
    return apiFetch<void>(`/api/budgeting/items/${itemId}`, {
        method: 'DELETE'
    });
}

// Create budget snapshot
export async function createBudgetSnapshot(
    projectId: string,
    payload: {
        snapshot_name: string;
        snapshot_date?: string;
    }
): Promise<any> {
    return apiFetch(`/api/budgeting/projects/${projectId}/snapshots`, {
        method: 'POST',
        body: JSON.stringify(payload)
    });
}

// List budget snapshots
export async function fetchBudgetSnapshots(projectId: string): Promise<any[]> {
    return apiFetch(`/api/budgeting/projects/${projectId}/snapshots`);
}


/* -------------------------------------------------------------------------- */
/*                           DAILY PROGRESS TYPES                             */
/* -------------------------------------------------------------------------- */

export interface DailyProgress {
    id: string;
    activity_schedule_id: string;
    progress_date: string;
    on_site_at: string | null;
    posted_progress_at: string | null;
    done_at: string | null;
    notes: string | null;
}

export type DailyProgressStage = "on_site" | "post_progress" | "done";

/* -------------------------------------------------------------------------- */
/*                          COMPLETION TYPES                                  */
/* -------------------------------------------------------------------------- */

export interface ActivityCompletion {
    id: string;
    activity_schedule_id: string;
    project_member_id: number;
    submitted_actual_end_date: string;
    submitted_at: string;
    status: "pending" | "approved" | "declined";
    reviewed_by_user_id: string | null;
    reviewed_at: string | null;
    decline_reason: string | null;
}

/* -------------------------------------------------------------------------- */
/*                             RATING TYPES                                   */
/* -------------------------------------------------------------------------- */

export interface MemberRating {
    id: string;
    activity_schedule_id: string;
    project_member_id: number;
    rated_by_user_id: string;
    ontime_rating: number;
    respectful_rating: number;
    easy_to_work_with_rating: number;
    work_quality_rating: number;
    overall_score: number;
    review_text: string | null;
    created_at: string;
}

export interface CreateRatingPayload {
    ontime_rating: number;
    respectful_rating: number;
    easy_to_work_with_rating: number;
    work_quality_rating: number;
    review_text?: string;
}

/* -------------------------------------------------------------------------- */
/*                         DAILY PROGRESS API                                 */
/* -------------------------------------------------------------------------- */

export async function updateDailyProgress(
    projectId: string,
    scheduleId: string,
    stage: DailyProgressStage,
    notes?: string
): Promise<DailyProgress> {
    const token = getToken();
    if (!token) throw new Error("Not authenticated");

    const res = await fetch(
        `${API_BASE_URL}/api/projects/${projectId}/activity-schedules/${scheduleId}/daily-progress`,
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ stage, notes }),
        }
    );

    if (!res.ok) {
        throw new Error(await safeReadError(res));
    }

    return res.json();
}

export async function getDailyProgress(
    projectId: string,
    scheduleId: string
): Promise<DailyProgress | null> {
    const token = getToken();
    if (!token) throw new Error("Not authenticated");

    const res = await fetch(
        `${API_BASE_URL}/api/projects/${projectId}/activity-schedules/${scheduleId}/daily-progress`,
        {
            headers: {
                Authorization: `Bearer ${token}`,
            },
        }
    );

    if (res.status === 404) {
        return null;
    }

    if (!res.ok) {
        throw new Error(await safeReadError(res));
    }

    return res.json();
}

/* -------------------------------------------------------------------------- */
/*                         COMPLETION API                                     */
/* -------------------------------------------------------------------------- */

export async function submitCompletion(
    projectId: string,
    scheduleId: string,
    actualEndDate: string
): Promise<ActivityCompletion> {
    const token = getToken();
    if (!token) throw new Error("Not authenticated");

    const res = await fetch(
        `${API_BASE_URL}/api/projects/${projectId}/activity-schedules/${scheduleId}/completion/submit`,
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ actual_end_date: actualEndDate }),
        }
    );

    if (!res.ok) {
        throw new Error(await safeReadError(res));
    }

    return res.json();
}

export async function getCompletion(
    projectId: string,
    scheduleId: string
): Promise<ActivityCompletion | null> {
    const token = getToken();
    if (!token) throw new Error("Not authenticated");

    const res = await fetch(
        `${API_BASE_URL}/api/projects/${projectId}/activity-schedules/${scheduleId}/completion`,
        {
            headers: {
                Authorization: `Bearer ${token}`,
            },
        }
    );

    if (res.status === 404) {
        return null;
    }

    if (!res.ok) {
        throw new Error(await safeReadError(res));
    }

    return res.json();
}

export async function reviewCompletion(
    projectId: string,
    scheduleId: string,
    action: "approve" | "decline",
    declineReason?: string
): Promise<ActivityCompletion> {
    const token = getToken();
    if (!token) throw new Error("Not authenticated");

    const res = await fetch(
        `${API_BASE_URL}/api/projects/${projectId}/activity-schedules/${scheduleId}/completion/review`,
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ action, decline_reason: declineReason }),
        }
    );

    if (!res.ok) {
        throw new Error(await safeReadError(res));
    }

    return res.json();
}

export async function getPendingCompletions(
    projectId: string
): Promise<ActivityCompletion[]> {
    const token = getToken();
    if (!token) throw new Error("Not authenticated");

    const res = await fetch(
        `${API_BASE_URL}/api/projects/${projectId}/completions/pending`,
        {
            headers: {
                Authorization: `Bearer ${token}`,
            },
        }
    );

    if (!res.ok) {
        throw new Error(await safeReadError(res));
    }

    return res.json();
}

/* -------------------------------------------------------------------------- */
/*                             RATING API                                     */
/* -------------------------------------------------------------------------- */

export async function createRating(
    projectId: string,
    scheduleId: string,
    rating: CreateRatingPayload
): Promise<MemberRating> {
    const token = getToken();
    if (!token) throw new Error("Not authenticated");

    const res = await fetch(
        `${API_BASE_URL}/api/projects/${projectId}/activity-schedules/${scheduleId}/rating`,
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify(rating),
        }
    );

    if (!res.ok) {
        throw new Error(await safeReadError(res));
    }

    return res.json();
}

export async function getRating(
    projectId: string,
    scheduleId: string
): Promise<MemberRating | null> {
    const token = getToken();
    if (!token) throw new Error("Not authenticated");

    const res = await fetch(
        `${API_BASE_URL}/api/projects/${projectId}/activity-schedules/${scheduleId}/rating`,
        {
            headers: {
                Authorization: `Bearer ${token}`,
            },
        }
    );

    if (res.status === 404) {
        return null;
    }

    if (!res.ok) {
        throw new Error(await safeReadError(res));
    }

    return res.json();
}