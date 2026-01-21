"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { MessageCircle, UserCog, UserMinus, UserPlus, Trash2, Pencil } from "lucide-react";

// 🆕 Completion & Rating Components
import DailyProgress from "@/components/daily-progress";
import CompletionSubmitDialog from "@/components/completion-submit-dialog";
import CompletionReviewDialog from "@/components/completion-review-dialog";
import MemberRatingDialog from "@/components/member-rating-dialog";
import ViewRating from "@/components/view-rating";

import { ProjectWeatherBadge } from "@/components/project-weather-badge";
import { ProjectRoleBadge } from "@/components/project-role-badge";

import {
    getToken,
    fetchProjectById,
    fetchProjectMembers,
    fetchProjectActivities,
    fetchActivityCatalog,
    createActivity,
    updateProject,
    updateProjectMemberRole,
    removeProjectMember,
    archiveProject,
    restoreProject,
    assignActivityToMember,
    fetchProjectDocuments,
    deleteProjectActivity,
    deleteProjectDocument,
    unassignActivityMember,
    type ProjectRoleKey,
    type ProjectSummary,
    type ProjectMemberDetail,
    type Activity,
    type ActivityCatalogItem,
    // Completion & Rating API
    startActivity,
    submitCompletion,
    reviewCompletion,
    createRating,
    getRating,
    getCompletion,
    getPendingCompletions,  // ← ADD THIS LINE
    type MemberRating,
    type ActivityCompletion,
} from "@/app/lib/apiClient";
import { API_BASE_URL } from "@/app/lib/config";


type ViewState = "loading" | "unauthenticated" | "error" | "ready";

type ProjectType =
    | "NewBuild"
    | "MajorRenovation"
    | "MinorRenovation"
    | "CommercialFitOut";

type ProjectWithLocation = ProjectSummary & {
    latitude?: number | null;
    longitude?: number | null;
    address_line1?: string | null;
    address_line2?: string | null;
    project_type?: ProjectType | string | null;
    start_date?: string | null;
    actual_start_date?: string | null;
    actual_end_date?: string | null;
    end_date?: string | null;
    expected_end_date?: string | null;
    user_name?: string | null;
    userName?: string | null;
};

type DialogStep = 1 | 2;

type CatalogActivity = {
    id: string;
    name: string;
    description?: string;
    isCustom: boolean;
};

export type ProjectDocument = {
    id: string;
    project_id: string;
    file_name: string;
    mime_type: string;
    url: string;
    size_bytes?: number;
    is_rag_enabled: boolean;
    created_at: string;

    // existing
    uploaded_by_name?: string | null;

    // optional (if backend provides them — we'll try to use them)
    uploaded_by_user_id?: string | number | null;
    uploaded_by_membership_id?: number | null;
};

type AssignTab = "ROLE" | "ACTIVITY";

type ConfirmKind = "member" | "activity" | "document" | "start";

type ConfirmState =
    | {
        open: true;
        kind: ConfirmKind;
        title: string;
        message: string;
        confirmText?: string;
        cancelText?: string;
        danger?: boolean;
        onConfirm: () => Promise<void> | void;
    }
    | { open: false };

function ConfirmDialog({
    state,
    onClose,
}: {
    state: ConfirmState;
    onClose: () => void;
}) {
    if (!state.open) return null;

    return (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/45 px-4">
            <div className="w-full max-w-md rounded-2xl bg-white p-4 shadow-xl dark:bg-[#141B41] border border-[#E2D7C8] dark:border-[#452103]">
                {/* 🆕 Centered, larger title */}
                <div className="mb-4 text-center">
                    <h3 className="text-lg font-semibold text-[#141B41] dark:text-slate-50">
                        {state.title}
                    </h3>
                </div>

                <p className="text-[12px] text-slate-700 dark:text-slate-200 text-center">
                    {state.message}
                </p>

                {/* 🆕 Updated button styling - Cancel left, Delete right */}
                <div className="mt-4 flex justify-between gap-2">
                    <button
                        type="button"
                        onClick={onClose}
                        className="
                            rounded-full px-4 py-2 text-sm
                            bg-[#177E89] text-white hover:bg-[#145c65]
                            dark:bg-[#177E89] dark:text-white dark:hover:bg-[#145c65]
                        "
                    >
                        {state.cancelText ?? "Cancel"}
                    </button>

                    <button
                        type="button"
                        onClick={async () => {
                            try {
                                await state.onConfirm();
                            } finally {
                                onClose();
                            }
                        }}
                        className="
                            rounded-full px-4 py-2 text-sm font-semibold
                            bg-[#DC2626] text-white hover:bg-[#B91C1C]
                            disabled:opacity-50 disabled:cursor-not-allowed
                        "
                    >
                        {state.danger ? "Delete" : (state.confirmText ?? "Confirm")}
                    </button>
                </div>
            </div>
        </div>
    );
}

function toDateOrNull(v?: string | null) {
    if (!v) return null;
    const d = new Date(v);
    return isNaN(d.getTime()) ? null : d;
}

function isOnOrAfter(a: Date, b: Date) {
    return a.getTime() >= b.getTime();
}

function decodeJwtPayload(token: string | null): any | null {
    if (!token) return null;
    try {
        const parts = token.split(".");
        if (parts.length < 2) return null;
        const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
        const padded = b64.padEnd(Math.ceil(b64.length / 4) * 4, "=");
        const json = typeof window !== "undefined" ? atob(padded) : "";
        return JSON.parse(json);
    } catch {
        return null;
    }
}

/** Simple POST helper for the new check-in flow endpoints (keeps your file self-contained). */
async function apiPostJson<T>(
    path: string,
    token: string,
    body: unknown = {}
): Promise<T | null> {
    const url = path.startsWith("http") ? path : `${API_BASE_URL}${path}`;


    const res = await fetch(url, {
        method: "POST",
        headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify(body ?? {}),
    });

    if (res.status === 204) return null;
    if (!res.ok) {
        let detail = "Request failed.";
        try {
            const j = await res.json();
            detail = j?.detail || j?.message || detail;
        } catch { }
        throw new Error(`(${res.status}) ${detail}`);
    }

    try {
        return (await res.json()) as T;
    } catch {
        return null;
    }
}

function haversineMeters(aLat: number, aLng: number, bLat: number, bLng: number) {
    const R = 6371000;
    const toRad = (v: number) => (v * Math.PI) / 180;
    const dLat = toRad(bLat - aLat);
    const dLng = toRad(bLng - aLng);
    const lat1 = toRad(aLat);
    const lat2 = toRad(bLat);

    const h =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;

    return 2 * R * Math.asin(Math.sqrt(h));
}

async function getPosition(): Promise<{ lat: number; lng: number }> {
    return new Promise((resolve, reject) => {
        if (typeof navigator === "undefined" || !navigator.geolocation) {
            reject(new Error("Geolocation is not available in this browser."));
            return;
        }

        navigator.geolocation.getCurrentPosition(
            (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
            (err) => reject(err),
            { enableHighAccuracy: true, timeout: 10000, maximumAge: 10000 }
        );
    });
}

// ✅ NEW: Helper to check if activity is pending completion
function isPendingCompletion(activity: Activity | null | undefined): boolean {
    return activity?.status === "PENDING_COMPLETION";
}

type WorkFlowState = "IDLE" | "CHECKED_IN" | "PROGRESS_POSTED" | "CHECKED_OUT";

export default function ProjectOverviewPage() {
    const params = useParams<{ id: string }>();
    const router = useRouter();
    const projectId = (params?.id as string) || "";

    const [project, setProject] = useState<ProjectWithLocation | null>(null);
    const [showArchived, setShowArchived] = useState(false);
    const [members, setMembers] = useState<ProjectMemberDetail[]>([]);
    const [state, setState] = useState<ViewState>("loading");
    const [error, setError] = useState<string | null>(null);

    // Activities
    const [activities, setActivities] = useState<Activity[]>([]);
    const [activitiesLoading, setActivitiesLoading] = useState(false);
    const [activitiesError, setActivitiesError] = useState<string | null>(null);
    const [showInviteDialog, setShowInviteDialog] = useState(false);
    const [inviteCopied, setInviteCopied] = useState(false);
    const [pendingActivityAssignments, setPendingActivityAssignments] = useState<Record<string, number | null>>({});

    // Catalog
    const [catalog, setCatalog] = useState<CatalogActivity[]>([]);
    const [catalogLoading, setCatalogLoading] = useState(false);
    const [catalogError, setCatalogError] = useState<string | null>(null);

    // Add Activities modal
    const [showAddModal, setShowAddModal] = useState(false);
    const [dialogStep, setDialogStep] = useState<DialogStep>(1);
    const [searchTerm, setSearchTerm] = useState("");
    const [selectedCatalog, setSelectedCatalog] = useState<CatalogActivity[]>([]);
    const [customNameInput, setCustomNameInput] = useState("");
    const [scheduledDates, setScheduledDates] = useState<Record<string, string>>({});
    const [activitySubmitting, setActivitySubmitting] = useState(false);

    // Project edit modal
    const [isEditingProject, setIsEditingProject] = useState(false);
    const [editName, setEditName] = useState("");
    const [editDescription, setEditDescription] = useState("");
    const [editStatus, setEditStatus] = useState("");
    const [editAddress1, setEditAddress1] = useState("");
    const [editAddress2, setEditAddress2] = useState("");
    const [editCity, setEditCity] = useState("");
    const [editState, setEditState] = useState("");
    const [editPostalCode, setEditPostalCode] = useState("");
    const [editProjectType, setEditProjectType] = useState<ProjectType | "">("");
    const [editEndDate, setEditEndDate] = useState<string>("");
    const [projectEditError, setProjectEditError] = useState<string | null>(null);
    const [projectSaving, setProjectSaving] = useState(false);
    const [editStartDate, setEditStartDate] = useState<string>("");

    // Members
    const [isEditingMembers, setIsEditingMembers] = useState(false);
    const [savingMemberId, setSavingMemberId] = useState<number | null>(null);
    const [membersError, setMembersError] = useState<string | null>(null);
    const [inviteLink, setInviteLink] = useState<string | null>(null);
    const [showApprovalsDialog, setShowApprovalsDialog] = useState(false);

    // Activity invite modal
    const [showActivityInviteModal, setShowActivityInviteModal] = useState(false);
    const [activityInviteLink, setActivityInviteLink] = useState<string | null>(null);
    const [activityInviteActivity, setActivityInviteActivity] = useState<Activity | null>(null);
    const [activityInviteCopied, setActivityInviteCopied] = useState(false);

    // Documents
    const [documents, setDocuments] = useState<ProjectDocument[]>([]);
    const [docsLoading, setDocsLoading] = useState(false);
    const [docsError, setDocsError] = useState<string | null>(null);
    const [docsManageMode, setDocsManageMode] = useState(false);

    // Assign dialog
    const [showAssignDialog, setShowAssignDialog] = useState(false);
    const [assignTab, setAssignTab] = useState<AssignTab>("ROLE");
    const [selectedAssignActivityId, setSelectedAssignActivityId] = useState<string | null>(null);
    const [selectedAssignMemberId, setSelectedAssignMemberId] = useState<number | null>(null);
    const [assignSubmitting, setAssignSubmitting] = useState(false);

    // Confirm dialog
    const [confirm, setConfirm] = useState<ConfirmState>({ open: false });

    // Completion & Rating state
    const [selectedActivity, setSelectedActivity] = useState<Activity | null>(null);
    const [showCompletionDialog, setShowCompletionDialog] = useState(false);
    const [showReviewDialog, setShowReviewDialog] = useState(false);
    const [showRatingDialog, setShowRatingDialog] = useState(false);
    const [pendingCompletion, setPendingCompletion] = useState<ActivityCompletion | null>(null);
    const [pendingCompletions, setPendingCompletions] = useState<ActivityCompletion[]>([]);
    const [pendingCompletionsLoading, setPendingCompletionsLoading] = useState(false);
    const [activityRating, setActivityRating] = useState<MemberRating | null>(null);

    // My Work (assigned activities)
    const [myWorkOpenActivityId, setMyWorkOpenActivityId] = useState<string | null>(null);

    // ✅ New: per-activity check-in workflow (optimistic UI + can later be backed by server flags)
    const [workFlowByActivity, setWorkFlowByActivity] = useState<Record<string, WorkFlowState>>(
        {}
    );
    const [workFlowBusyByActivity, setWorkFlowBusyByActivity] = useState<Record<string, boolean>>(
        {}
    );

    // ✅ New: when you choose "End Task" we prefill today (used by completion dialog)
    const [completionPrefillDate, setCompletionPrefillDate] = useState<string>(() => {
        const d = new Date();
        return d.toISOString().slice(0, 10);
    });

    const token = getToken();
    const jwtPayload = useMemo(() => decodeJwtPayload(token), [token]);

    const myUserId = useMemo(() => {
        return jwtPayload?.sub ?? jwtPayload?.user_id ?? jwtPayload?.uid ?? null;
    }, [jwtPayload]);

    const myEmail = useMemo(() => jwtPayload?.email ?? jwtPayload?.upn ?? null, [jwtPayload]);

    const myMembership = useMemo(() => {
        if (!members || members.length === 0) return null;

        if (myUserId != null) {
            const found = members.find((m: any) => String(m.user_id) === String(myUserId));
            if (found) return found;
        }

        if (myEmail) {
            const found = members.find(
                (m) => (m.email || "").toLowerCase() === String(myEmail).toLowerCase()
            );
            if (found) return found;
        }

        return null;
    }, [members, myUserId, myEmail]);

    const myMembershipId = (myMembership as any)?.membership_id ?? null;



    useEffect(() => {
        if (project) {
            console.log("🔍 PROJECT ROLE DEBUG:", {
                projectName: project.project_name,
                keyField: project.key,
                userRoleKey: userRoleKey,
                canManageTeam: canManageTeam,
                expectedValues: ["PROJECT_OWNER", "PROJECT_CO_OWNER"],
                allProjectFields: Object.keys(project),
            });
        }
    }, [project]);

    const userRoleKey = (myMembership as any)?.key as ProjectRoleKey | undefined;
    const canManageTeam = userRoleKey === "PROJECT_OWNER" || userRoleKey === "PROJECT_CO_OWNER";
    const canChangeRoles = userRoleKey === "PROJECT_OWNER";
    const canManageSchedule = canManageTeam || userRoleKey === "PROJECT_TEAM_MEMBER";

    console.log("🔍 PERMISSION DEBUG:", {
        myUserId,
        myEmail,
        myMembership: myMembership ? {
            membership_id: myMembership.membership_id,
            user_id: (myMembership as any).user_id,
            email: myMembership.email,
            key: (myMembership as any).key,
            role: (myMembership as any).role,
            allKeys: Object.keys(myMembership)
        } : null,
        userRoleKey,
        canManageTeam,
        membersCount: members.length,
        firstMember: members[0] ? {
            user_id: (members[0] as any).user_id,
            key: (members[0] as any).key,
            allKeys: Object.keys(members[0])
        } : null
    });

    // Figure out "me" from token payload so we can enforce "delete own uploads"

    const now = new Date();

    // ---- Helpers for activity date logic (NO out-of-scope `activity`) ----
    function getActivityScheduledStart(activity: Activity | null | undefined): Date | null {
        if (!activity) return null;
        const anyA = activity as any;

        // Your mapped shape uses `scheduled_date` as scheduled_start_date
        const raw =
            anyA.scheduled_start_date ??
            anyA.scheduled_date ??
            anyA.schedule?.scheduled_start_date ??
            null;

        return toDateOrNull(raw ? String(raw) : null);
    }

    // 🆕 QR Code generation helper
    function generateQRCode(text: string): string {
        // Using a simple QR code API service
        return `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(text)}`;
    }

    function getActivityScheduledEnd(activity: Activity | null | undefined): Date | null {
        if (!activity) return null;
        const anyA = activity as any;

        const raw =
            anyA.scheduled_end_date ??
            anyA.expected_end_date ??
            anyA.schedule?.scheduled_end_date ??
            null;

        return toDateOrNull(raw ? String(raw) : null);
    }

    function getActivityActualStart(activity: Activity | null | undefined): Date | null {
        if (!activity) return null;
        const anyA = activity as any;

        const raw =
            anyA.actual_start_date ??
            anyA.started_at ??
            anyA.actualStartDate ??
            anyA.schedule?.actual_start_date ??
            null;

        return toDateOrNull(raw ? String(raw) : null);
    }

    const myWorkOpenActivity = useMemo(() => {
        if (!myWorkOpenActivityId) return null;
        return activities.find((a) => a.id === myWorkOpenActivityId) ?? null;
    }, [activities, myWorkOpenActivityId]);

    // These are now derived from a *real* activity (selected in My Work),
    // not a mystery `activity` variable.
    const scheduledStart = useMemo(
        () => getActivityScheduledStart(myWorkOpenActivity),
        [myWorkOpenActivity]
    );
    const scheduledEnd = useMemo(
        () => getActivityScheduledEnd(myWorkOpenActivity),
        [myWorkOpenActivity]
    );
    const actualStart = useMemo(
        () => getActivityActualStart(myWorkOpenActivity),
        [myWorkOpenActivity]
    );

    const hasScheduledStart = !!scheduledStart;
    const hasActualStart = !!actualStart;

    const canStart =
        !!myWorkOpenActivity &&
        !!scheduledStart &&
        isOnOrAfter(now, scheduledStart) &&
        !hasActualStart;

    const isTooEarly =
        !!myWorkOpenActivity &&
        !!scheduledStart &&
        !isOnOrAfter(now, scheduledStart) &&
        !hasActualStart;

    // Old flag name kept, but we're about to upgrade the meaning in the UI:
    // "canCheckIn" means: the activity has started and can enter the check-in flow.
    const canCheckIn = !!myWorkOpenActivity && hasActualStart;

    const canSeeRagUi = canManageTeam;

    const displayEndDate = (project as any)?.expected_end_date ?? project?.end_date ?? null;
    const ragDocsCount = documents.filter((d) => d.is_rag_enabled).length;

    const sortedMembers = useMemo(() => {
        const weight = (rk: string) =>
            rk === "PROJECT_OWNER" ? 0 : rk === "PROJECT_CO_OWNER" ? 1 : 2;

        return [...members].sort((a, b) => {
            const wa = weight(a.key || "");
            const wb = weight(b.key || "");
            if (wa !== wb) return wa - wb;

            const na = (a.full_name || a.email || a.phone_number || "").toLowerCase();
            const nb = (b.full_name || b.email || b.phone_number || "").toLowerCase();
            return na.localeCompare(nb);
        });
    }, [members]);

    function getMemberCompany(m: ProjectMemberDetail): string | null {
        const anyM = m as any;
        return anyM.company_name ?? anyM.companyName ?? anyM.company ?? anyM.organization ?? null;
    }

    function getMemberPhone(m: ProjectMemberDetail): string | null {
        const anyM = m as any;
        return anyM.phone_number ?? anyM.phoneNumber ?? null;
    }

    function getMemberInitials(m: ProjectMemberDetail | null | undefined): string {
        if (!m) return "??";

        if (m.full_name) {
            const parts = m.full_name.trim().split(/\s+/);
            if (parts.length >= 2) {
                return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
            }
            return parts[0].slice(0, 2).toUpperCase();
        }

        if (m.email) return m.email.slice(0, 2).toUpperCase();

        const phone = getMemberPhone(m);
        if (phone) return phone.slice(-2);

        return "??";
    }

    function getAssignedMember(activity: Activity | null | undefined): ProjectMemberDetail | null {
        if (!activity) return null;

        const anyActivity = activity as any;
        const membershipId =
            anyActivity.project_member_id ??
            anyActivity.assigned_project_member_id ??
            anyActivity.assigned_membership_id ??
            anyActivity.membership_id ??
            anyActivity.assignedMembershipId ??
            anyActivity.assigned_member_id ??
            anyActivity.assignedMemberId;

        if (membershipId == null) return null;

        return members.find((m) => m.membership_id === membershipId) ?? null;
    }

    const myAssignedActivities = useMemo(() => {
        if (!myMembershipId) return [];
        return activities.filter((a) => getAssignedMember(a)?.membership_id === myMembershipId);
    }, [activities, myMembershipId, members]);

    function getWorkState(activityId: string): WorkFlowState {
        return workFlowByActivity[activityId] ?? "IDLE";
    }

    function setWorkState(activityId: string, next: WorkFlowState) {
        setWorkFlowByActivity((prev) => ({ ...prev, [activityId]: next }));
    }

    function setWorkBusy(activityId: string, busy: boolean) {
        setWorkFlowBusyByActivity((prev) => ({ ...prev, [activityId]: busy }));
    }

    function isWorkBusy(activityId: string) {
        return !!workFlowBusyByActivity[activityId];
    }

    async function verifyOnSiteOrThrow() {
        const lat = project?.latitude ?? null;
        const lon = project?.longitude ?? null;
        if (lat == null || lon == null) {
            // If project has no coordinates yet, we allow check-in (but you may want to require it).
            return { isOnSite: true, position: null as any, meters: null as any };
        }

        const pos = await getPosition();
        const meters = haversineMeters(lat, lon, pos.lat, pos.lng);

        // You can tune this. 75m ≈ 246ft.
        const radiusMeters = 75;

        if (meters > radiusMeters) {
            throw new Error(
                `You're not close enough to the job site to check in. (Distance: ${Math.round(
                    meters
                )}m)`
            );
        }

        return { isOnSite: true, position: pos, meters };
    }

    // ✅ New: Daily Check-In → Post Progress → Checkout flow
    async function handleDailyCheckIn(activityId: string) {
        const t = getToken();
        if (!t) throw new Error("Not authenticated.");

        const current = getWorkState(activityId);
        if (current !== "IDLE") return;

        try {
            setWorkBusy(activityId, true);
            await verifyOnSiteOrThrow();

            await apiPostJson(
                `/api/projects/${projectId}/activities/${activityId}/checkin`,
                t,
                {}
            );

            setWorkState(activityId, "CHECKED_IN");
            await refreshActivities();
        } catch (err: any) {
            // ✅ Better error handling
            const message = err?.message || "Check-in failed";
            if (message.includes("completion submitted") || message.includes("awaiting review")) {
                alert("Cannot check in - completion is awaiting review");
            } else {
                throw err;
            }
        } finally {
            setWorkBusy(activityId, false);
        }
    }

    async function handlePostProgress(activityId: string) {
        const t = getToken();
        if (!t) throw new Error("Not authenticated.");

        const current = getWorkState(activityId);
        if (current !== "CHECKED_IN") return;

        try {
            setWorkBusy(activityId, true);

            // Optional server event (safe even if your backend returns 404—remove if you don't add it)
            try {
                await apiPostJson(
                    `/api/projects/${projectId}/activities/${activityId}/progress`,
                    t,
                    {}
                );
            } catch {
                // ignore if endpoint isn't implemented yet
            }

            setWorkState(activityId, "PROGRESS_POSTED");

            // Send them to the thread (this is the key UX moment)
            router.push(`/projects/${projectId}/chat?activityId=${encodeURIComponent(activityId)}`);
        } finally {
            setWorkBusy(activityId, false);
        }
    }

    async function handleCheckout(activityId: string) {
        const t = getToken();
        if (!t) throw new Error("Not authenticated.");

        const current = getWorkState(activityId);
        if (current !== "PROGRESS_POSTED") return;

        try {
            setWorkBusy(activityId, true);

            await apiPostJson(
                `/api/projects/${projectId}/activities/${activityId}/checkout`,
                t,
                {}
            );

            setWorkState(activityId, "CHECKED_OUT");
            await refreshActivities();
        } catch (err: any) {
            // ✅ Better error handling
            const message = err?.message || "Checkout failed";
            if (message.includes("completion submitted") || message.includes("awaiting review")) {
                alert("Cannot check out - completion is awaiting review");
            } else {
                throw err;
            }
        } finally {
            setWorkBusy(activityId, false);
        }
    }

    // ✅ Separate "End Task" (completion dialog with today prefilled)
    function handleEndTask(activity: Activity) {
        setMyWorkOpenActivityId(activity.id);
        setSelectedActivity(activity);

        const today = new Date().toISOString().slice(0, 10);
        setCompletionPrefillDate(today);

        // Your CompletionSubmitDialog opens here; we will pass prefill in the render section.
        setShowCompletionDialog(true);
    }

    async function startScheduledActivity(activityId: string) {
        try {
            await startActivity(projectId, activityId);
            await refreshActivities();
        } catch (err: any) {
            console.error(err);
            throw err;
        }
    }

    function getDocUploaderMembershipId(doc: ProjectDocument): number | null {
        const anyDoc = doc as any;
        const mid = anyDoc.uploaded_by_membership_id ?? anyDoc.uploader_membership_id ?? null;
        return typeof mid === "number" ? mid : mid ? Number(mid) : null;
    }

    function getDocUploaderUserId(doc: ProjectDocument): string | null {
        const anyDoc = doc as any;
        const uid = anyDoc.uploaded_by_user_id ?? anyDoc.uploader_user_id ?? null;
        if (uid == null) return null;
        return String(uid);
    }

    function canDeleteDocument(doc: ProjectDocument): boolean {
        if (canManageTeam) return true;

        // team member: only own uploads
        const uploaderMembershipId = getDocUploaderMembershipId(doc);
        if (uploaderMembershipId != null && myMembershipId != null) {
            return uploaderMembershipId === myMembershipId;
        }

        const uploaderUserId = getDocUploaderUserId(doc);
        if (uploaderUserId != null && myUserId != null) {
            return String(uploaderUserId) === String(myUserId);
        }

        // last fallback: compare uploaded_by_name
        const myDisplay = (myMembership?.full_name || myMembership?.email || "")
            ?.toLowerCase()
            .trim();
        const upName = (doc.uploaded_by_name || "")?.toLowerCase().trim();

        if (myDisplay && upName && (upName.includes(myDisplay) || myDisplay.includes(upName))) {
            return true;
        }

        return false;
    }

    async function refreshMembers() {
        const mems = await fetchProjectMembers(projectId);
        setMembers(mems);
    }

    async function refreshActivities() {
        console.log("📡 Fetching activities from backend...");
        const schedules = await fetchProjectActivities(projectId);

        console.log("📦 Raw schedules from backend:", schedules);

        const mapped: Activity[] = schedules.map((s: any) => ({
            id: String(s.id),
            project_id: String(s.project_id),
            activity_id: String(s.activity_id),
            project_member_id: s.project_member_id ?? undefined,
            title: s.activity_name,
            description: s.description ?? undefined,
            scheduled_date: s.scheduled_start_date ? String(s.scheduled_start_date) : undefined,
            actual_start_date: s.actual_start_date ? String(s.actual_start_date) : undefined,
            status: s.status ?? undefined,
            completed_at: s.actual_end_date ? String(s.actual_end_date) : undefined,
        })) as any;

        console.log("🗺️ Mapped activities:", mapped);

        const sorted = [...mapped].sort((a, b) =>
            (a.scheduled_date ?? "").localeCompare(b.scheduled_date ?? "")
        );

        setActivities(sorted);
        console.log("✅ Activities state updated");
    }

    async function refreshDocuments() {
        const docs = await fetchProjectDocuments(projectId);
        setDocuments(docs as ProjectDocument[]);
    }

    async function loadActivityDetails(activity: Activity) {
        setSelectedActivity(activity);

        if (activity.status === "PENDING_COMPLETION") {
            try {
                const completion = await getCompletion(projectId, activity.id);
                setPendingCompletion(completion);
            } catch (err) {
                console.error("Failed to load completion", err);
            }
        }

        if (activity.status === "COMPLETED") {
            try {
                const rating = await getRating(projectId, activity.id);
                setActivityRating(rating);
            } catch (err) {
                console.error("Failed to load rating", err);
            }
        }
    }

    const progress = useMemo(() => {
        if (!actualStart || !scheduledEnd) return 0;

        const total = scheduledEnd.getTime() - actualStart.getTime();
        if (total <= 0) return 1;

        const elapsed = now.getTime() - actualStart.getTime();
        const pct = elapsed / total;
        return Math.max(0, Math.min(1, pct));
    }, [actualStart, scheduledEnd]);

    async function handleStartActivity() {
        try {
            if (!myWorkOpenActivity) return;
            await startScheduledActivity(myWorkOpenActivity.id);
            await refreshActivities();
        } catch (err: any) {
            console.error(err);
            alert(err?.message ?? "Failed to start activity.");
        }
    }

    async function fetchPendingCompletions() {
        console.log("🔵 fetchPendingCompletions called, canManageTeam:", canManageTeam);

        if (!canManageTeam) {
            console.log("❌ Not owner, skipping");
            return;
        }

        try {
            setPendingCompletionsLoading(true);
            console.log("📡 Calling getPendingCompletions for project:", projectId);

            const completions = await getPendingCompletions(projectId);

            console.log("✅ Got completions:", completions);
            setPendingCompletions(completions);
        } catch (err: any) {
            console.error("❌ Failed to fetch pending completions", err);
        } finally {
            setPendingCompletionsLoading(false);
        }
    }

    const handleSubmitCompletion = async (endDate: string) => {
        if (!selectedActivity) return;
        try {
            console.log("🔵 Submitting completion for:", selectedActivity.id);

            await submitCompletion(projectId, selectedActivity.id, endDate);

            console.log("✅ Completion submitted, now refreshing...");

            await refreshActivities();

            console.log("🔄 Activities refreshed. Current activities:", activities);

            setShowCompletionDialog(false);
            setSelectedActivity(null);

            alert("Completion request submitted successfully!");
        } catch (err: any) {
            console.error("Failed to submit completion", err);
            throw err;
        }
    };

    const handleApproveCompletion = async () => {
        if (!selectedActivity) return;
        try {
            await reviewCompletion(projectId, selectedActivity.id, "approve");
            await refreshActivities();
            await fetchPendingCompletions(); // ← Add this
            setShowReviewDialog(false);
            setShowRatingDialog(true);
        } catch (err: any) {
            console.error("Failed to approve completion", err);
            throw err;
        }
    };

    const handleDeclineCompletion = async (reason: string) => {
        if (!selectedActivity) return;
        try {
            await reviewCompletion(projectId, selectedActivity.id, "decline", reason);
            await refreshActivities();
            await fetchPendingCompletions(); // ← Add this
            setShowReviewDialog(false);
            setSelectedActivity(null);
        } catch (err: any) {
            console.error("Failed to decline completion", err);
            throw err;
        }
    };

    const handleSubmitRating = async (ratingData: any) => {
        if (!selectedActivity) return;
        try {
            await createRating(projectId, selectedActivity.id, ratingData);
            await refreshActivities();
            setShowRatingDialog(false);
            setSelectedActivity(null);
        } catch (err: any) {
            console.error("Failed to submit rating", err);
            throw err;
        }
    };

    // ---------- INITIAL LOAD ----------
    useEffect(() => {
        if (!projectId) return;

        const token = getToken();
        if (!token) {
            setState("unauthenticated");
            return;
        }

        let cancelled = false;

        const load = async () => {
            try {
                setState("loading");
                setError(null);

                const [proj, mems] = await Promise.all([
                    fetchProjectById(projectId),
                    fetchProjectMembers(projectId),
                ]);

                if (cancelled) return;

                // Optional: archived guard (keeps page usable but detectable)
                if ((proj as any)?.is_active === false) {
                    console.warn("⚠️ Viewing archived project");
                }

                setProject(proj as ProjectWithLocation);
                setMembers(mems);
                setState("ready");

                // --------------------
                // Activities
                // --------------------
                setActivitiesLoading(true);
                setActivitiesError(null);

                try {
                    const schedules = await fetchProjectActivities(projectId);
                    if (!cancelled) {
                        const mapped: Activity[] = schedules.map((s: any) => ({
                            id: String(s.id),
                            project_id: String(s.project_id),
                            activity_id: String(s.activity_id),
                            project_member_id: s.project_member_id ?? undefined,
                            title: s.activity_name,
                            description: s.description ?? undefined,
                            scheduled_date: s.scheduled_start_date
                                ? String(s.scheduled_start_date)
                                : undefined,
                            actual_start_date: s.actual_start_date
                                ? String(s.actual_start_date)
                                : undefined,
                            status: s.status ?? undefined,
                            completed_at: s.actual_end_date
                                ? String(s.actual_end_date)
                                : undefined,
                        }));

                        setActivities(
                            mapped.sort((a, b) =>
                                (a.scheduled_date ?? "").localeCompare(
                                    b.scheduled_date ?? ""
                                )
                            )
                        );
                    }
                } catch (err: any) {
                    if (!cancelled) {
                        console.error("Failed to load activities", err);
                        setActivitiesError(
                            err?.message || "Failed to load activities."
                        );
                    }
                } finally {
                    if (!cancelled) setActivitiesLoading(false);
                }

                // --------------------
                // Documents
                // --------------------
                setDocsLoading(true);
                setDocsError(null);

                try {
                    const docs = await fetchProjectDocuments(projectId);
                    if (!cancelled) {
                        setDocuments(docs as ProjectDocument[]);
                    }
                } catch (err: any) {
                    if (!cancelled) {
                        console.error("Failed to load documents", err);
                        setDocsError(
                            err?.message || "Failed to load project documents."
                        );
                    }
                } finally {
                    if (!cancelled) setDocsLoading(false);
                }

                // --------------------
                // Pending Completions (Owners Only)
                // --------------------
                const roleKey = (proj as any)?.key;
                const isOwner =
                    roleKey === "PROJECT_OWNER" ||
                    roleKey === "PROJECT_CO_OWNER";

                if (isOwner && !cancelled) {
                    try {
                        setPendingCompletionsLoading(true);
                        const completions =
                            await getPendingCompletions(projectId);

                        if (!cancelled) {
                            setPendingCompletions(completions);
                        }
                    } catch (err) {
                        console.error(
                            "❌ Failed to fetch pending completions",
                            err
                        );
                    } finally {
                        if (!cancelled) {
                            setPendingCompletionsLoading(false);
                        }
                    }
                }
            } catch (err: any) {
                if (cancelled) return;
                console.error(err);
                setError(err?.message || "Failed to load project.");
                setState("error");
            }
        };

        load();

        return () => {
            cancelled = true;
        };
    }, [projectId]);


    // ---------- ADD ACTIVITY DIALOG LOGIC ----------
    async function openAddModal() {
        console.log("🔵 openAddModal called!", {
            canManageSchedule,
            canManageTeam
        });

        if (!canManageSchedule) {
            console.log("❌ Blocked by canManageSchedule");
            return;
        }
        if (!canManageTeam) {
            console.log("❌ Blocked by canManageTeam");
            return;
        }

        console.log("✅ Passed all checks, opening modal...");
        setShowAddModal(true);
        // ... rest of function

        if (!canManageSchedule) return;
        if (!canManageTeam) return;

        setShowAddModal(true);
        setDialogStep(1);
        setSearchTerm("");
        setSelectedCatalog([]);
        setCustomNameInput("");
        setScheduledDates({});
        setCatalogError(null);

        if (catalog.length === 0) {
            try {
                setCatalogLoading(true);
                const items = await fetchActivityCatalog();
                const mapped: CatalogActivity[] = items.map((i: ActivityCatalogItem) => ({
                    id: i.id,
                    name: i.name,
                    description: i.description || undefined,
                    isCustom: !!i.is_custom,
                }));
                setCatalog(mapped);
            } catch (err: any) {
                console.error("Failed to load activity catalog", err);
                setCatalogError(err?.message || "Failed to load activity catalog.");
            } finally {
                setCatalogLoading(false);
            }
        }
    }

    function closeAddModal() {
        if (activitySubmitting) return;
        setShowAddModal(false);
    }

    function handleAddFromCatalog(item: CatalogActivity) {
        if (selectedCatalog.find((s) => s.id === item.id)) return;
        setSelectedCatalog((prev) => [...prev, item]);
    }

    function handleRemoveSelected(id: string) {
        setSelectedCatalog((prev) => prev.filter((s) => s.id !== id));
        setScheduledDates((prev) => {
            const copy = { ...prev };
            delete copy[id];
            return copy;
        });
    }

    function handleRemoveScheduledActivity(activity: Activity) {
        if (!canManageSchedule) return;

        const assignedMember = getAssignedMember(activity);

        if (assignedMember) {
            const memberName = assignedMember.full_name || assignedMember.email || "a team member";
            setConfirm({
                open: true,
                kind: "activity",
                title: "Team member assigned",
                message: `${memberName} is currently assigned to "${activity.title}". You can unassign them and then delete the activity, or cancel.`,
                confirmText: "Unassign",
                cancelText: "Cancel",
                danger: false,
                onConfirm: async () => {
                    try {
                        setActivitiesError(null);
                        await unassignActivityMember(projectId, activity.id);
                        await refreshActivities();
                    } catch (err: any) {
                        console.error(err);
                        setActivitiesError(err?.message ?? "Failed to unassign team member.");
                    }
                },
            });
        } else {
            setConfirm({
                open: true,
                kind: "activity",
                title: "Remove scheduled activity?",
                message: `Are you sure you want to remove "${activity.title}" from this project schedule?`,
                confirmText: "Remove",
                cancelText: "Cancel",
                danger: true,
                onConfirm: async () => {
                    try {
                        setActivitiesError(null);
                        await deleteProjectActivity(projectId, activity.id);
                        await refreshActivities();
                    } catch (err: any) {
                        console.error(err);
                        setActivitiesError(err?.message ?? "Failed to remove activity.");
                    }
                },
            });
        }
    }

    function handleAddCustom() {
        const trimmed = customNameInput.trim();
        if (!trimmed) return;

        const id =
            typeof crypto !== "undefined" && "randomUUID" in crypto
                ? crypto.randomUUID()
                : `custom-${Date.now()}`;

        setSelectedCatalog((prev) => [...prev, { id, name: trimmed, isCustom: true }]);
        setCustomNameInput("");
    }

    function goToStep2() {
        if (selectedCatalog.length === 0) return;
        setDialogStep(2);
    }

    function goBackToStep1() {
        setDialogStep(1);
    }

    function handleDateChange(id: string, date: string) {
        setScheduledDates((prev) => ({ ...prev, [id]: date }));
    }

    async function handleSaveScheduledActivities(e: React.FormEvent) {
        e.preventDefault();
        if (!projectId) return;
        if (selectedCatalog.length === 0) return;
        if (!canManageSchedule) return;

        const missing = selectedCatalog.filter((s) => !scheduledDates[s.id]);
        if (missing.length > 0) {
            alert("Please select a scheduled date for each activity.");
            return;
        }

        try {
            setActivitySubmitting(true);

            for (const item of selectedCatalog) {
                const scheduled_start_date = scheduledDates[item.id];

                await createActivity(projectId, {
                    activity_id: item.id,
                    scheduled_start_date,
                    project_member_id: null,
                });
            }

            await refreshActivities();
            closeAddModal();
        } catch (err: any) {
            console.error("Failed to create scheduled activities", err);
            alert(err?.message ?? "Failed to create activities.");
        } finally {
            setActivitySubmitting(false);
        }
    }

    // ---------- PROJECT DETAILS EDITING ----------
    function handleOpenProjectSettings() {
        if (!project) return;
        if (!canManageTeam) return;

        setEditName(project.project_name ?? "");
        setEditDescription(project.description ?? "");

        const currentStatus = (project.status as string | undefined) || "active";
        setEditStatus(currentStatus.toLowerCase());

        setEditAddress1(project.address_line1 ?? "");
        setEditAddress2(project.address_line2 ?? "");
        setEditCity(project.city ?? "");
        setEditState(project.state ?? "");
        setEditPostalCode(project.postal_code ?? "");
        setEditProjectType((project.project_type as ProjectType | null) ?? "");

        const start = (project as any).start_date ?? (project as any).actual_start_date ?? null;
        setEditStartDate(start ? String(start).slice(0, 10) : "");

        const end = (project as any).expected_end_date ?? project.end_date ?? null;
        setEditEndDate(end ? String(end).slice(0, 10) : "");

        setProjectEditError(null);
        setIsEditingProject(true);
    }

    function handleCloseProjectSettings() {
        if (projectSaving) return;
        setIsEditingProject(false);
    }

    async function handleProjectUpdateSubmit(e: React.FormEvent) {
        e.preventDefault();
        if (!project || !projectId) return;
        if (!canManageTeam) return;

        try {
            setProjectSaving(true);
            setProjectEditError(null);

            const trimmedName = editName.trim() || project.project_name;

            const payload: any = {
                name: trimmedName,
                project_name: trimmedName,
                description: editDescription.trim(),
                status: editStatus || project.status,
                address_line1: editAddress1.trim() || null,
                address1: editAddress1.trim() || null,
                address_line2: editAddress2.trim() || null,
                address2: editAddress2.trim() || null,
                city: editCity.trim() || null,
                state: editState.trim() || null,
                postal_code: editPostalCode.trim() || null,
                project_type: editProjectType || null,
                start_date: editStartDate || null,
                end_date: editEndDate || null,
                expected_end_date: editEndDate || null,
            };

            await updateProject(projectId, payload);

            const fresh = await fetchProjectById(projectId);
            setProject(fresh as ProjectWithLocation);

            setIsEditingProject(false);
        } catch (err: any) {
            console.error("Failed to update project", err);
            setProjectEditError(err?.message ?? "Failed to update project details.");
        } finally {
            setProjectSaving(false);
        }
    }

    async function handleArchiveProject() {
        if (!projectId) return;
        if (!canManageTeam) return;

        // Only archive when currently active.
        if (project?.is_active === false) return;

        setConfirm({
            open: true,
            kind: "activity",
            title: "Archive Project?",
            message: `This will archive "${project?.project_name || "this project"}".\nIt will no longer appear in your active projects, but can be restored later.`,
            confirmText: "Archive",
            cancelText: "Cancel",
            danger: false,
            onConfirm: async () => {
                try {
                    setProjectSaving(true);
                    setProjectEditError(null);

                    await archiveProject(projectId);

                    const fresh = await fetchProjectById(projectId);
                    setProject(fresh as ProjectWithLocation);
                    setIsEditingProject(false);
                } catch (err: any) {
                    console.error("Failed to archive project", err);
                    setProjectEditError(err?.message ?? "Failed to archive project.");
                } finally {
                    setProjectSaving(false);
                }
            },
        });
    }

    async function handleRestoreProject() {
        if (!projectId) return;
        if (!canManageTeam) return;

        // Only restore when currently archived.
        if (project?.is_active !== false) return;

        setConfirm({
            open: true,
            kind: "activity",
            title: "Restore Project?",
            message: "This will restore the project and make it active again.",
            confirmText: "Restore",
            cancelText: "Cancel",
            danger: false,
            onConfirm: async () => {
                try {
                    setProjectSaving(true);
                    setProjectEditError(null);

                    await restoreProject(projectId);

                    const fresh = await fetchProjectById(projectId);
                    setProject(fresh as ProjectWithLocation);
                    setIsEditingProject(false);
                } catch (err: any) {
                    console.error("Failed to restore project", err);
                    setProjectEditError(err?.message ?? "Failed to restore project.");
                } finally {
                    setProjectSaving(false);
                }
            },
        });
    }

    // ---------- MEMBERS ----------
    async function handleChangeMemberRole(m: ProjectMemberDetail, roleKey: ProjectRoleKey) {
        // Prevent owner from changing their own role to non-owner unless another owner exists
        if (m.key === "PROJECT_OWNER" && roleKey !== "PROJECT_OWNER") {
            const otherOwners = members.filter(
                (member) => member.key === "PROJECT_OWNER" && member.membership_id !== m.membership_id
            );

            if (otherOwners.length === 0) {
                alert("You must assign another team member as Owner before changing your role.");
                return;
            }
        }

        try {
            setMembersError(null);
            setSavingMemberId(m.membership_id);

            const updated = await updateProjectMemberRole(projectId, m.membership_id, roleKey);

            setMembers((prev) =>
                prev.map((x) =>
                    x.membership_id === m.membership_id ? { ...x, ...updated } : x
                )
            );
        } catch (err: any) {
            console.error(err);
            setMembersError(err?.message ?? "Failed to update member role.");
        } finally {
            setSavingMemberId(null);
        }
    }

    function toggleMembersEdit() {
        if (!canManageTeam) return;
        setIsEditingMembers((prev) => !prev);
        setMembersError(null);
        setInviteLink(null);
    }

    function handleGenerateInvite() {
        if (typeof window === "undefined") return;
        const base = process.env.NEXT_PUBLIC_APP_URL ?? window.location.origin;
        const link = `${base}/register?mode=member&projectId=${encodeURIComponent(projectId)}`;
        setInviteLink(link);
        setInviteCopied(false);
        setShowInviteDialog(true);
    }

    function requestRemoveTeamMember(m: ProjectMemberDetail) {
        const displayName = m.full_name || m.email || getMemberPhone(m) || "this member";

        setConfirm({
            open: true,
            kind: "member",
            title: "Remove team member?",
            message: `This will remove ${displayName} from this project. They will lose access to project data and chat.`,
            confirmText: "Remove",
            cancelText: "Cancel",
            danger: true,
            onConfirm: async () => {
                try {
                    setMembersError(null);
                    setSavingMemberId(m.membership_id);
                    await removeProjectMember(projectId, m.membership_id);
                    await refreshMembers();
                } catch (err: any) {
                    console.error(err);
                    setMembersError(err?.message ?? "Failed to remove team member.");
                } finally {
                    setSavingMemberId(null);
                }
            },
        });
    }

    // ---------- ASSIGN ----------
    function openAssignDialog(tab: AssignTab = "ROLE", activityId?: string) {
        console.log("🔵 openAssignDialog called!", {
            tab,
            activityId,
            canManageTeam
        });
        setAssignTab(tab);
        setSelectedAssignActivityId(activityId ?? activities[0]?.id ?? null);
        setSelectedAssignMemberId(null);
        setAssignSubmitting(false);
        setPendingActivityAssignments({});  // 🆕 Reset pending assignments
        setShowAssignDialog(true);
    }

    function closeAssignDialog() {
        if (assignSubmitting) return;
        setShowAssignDialog(false);
        setPendingActivityAssignments({});  // 🆕 Clear pending assignments
    }

    async function handleAssignActivitiesOnDone() {
        const assignmentEntries = Object.entries(pendingActivityAssignments).filter(
            ([_, memberId]) => memberId !== null
        );

        if (assignmentEntries.length === 0) {
            closeAssignDialog();
            return;
        }

        try {
            setAssignSubmitting(true);

            for (const [activityId, memberId] of assignmentEntries) {
                if (memberId) {
                    await assignActivityToMember(projectId, activityId, {
                        membership_id: memberId,
                    });
                }
            }

            await refreshActivities();
            setPendingActivityAssignments({});
            closeAssignDialog();
        } catch (err: any) {
            console.error(err);
            alert(err?.message ?? "Failed to assign activities.");
        } finally {
            setAssignSubmitting(false);
        }
    }

    async function handleAssignActivityConfirm() {
        try {
            setAssignSubmitting(true);
            if (!selectedAssignActivityId || !selectedAssignMemberId) return;

            await assignActivityToMember(projectId, selectedAssignActivityId, {
                membership_id: selectedAssignMemberId,
            });

            await refreshActivities();
            closeAssignDialog();
        } catch (err: any) {
            console.error(err);
            alert(err?.message ?? "Failed to assign activity.");
        } finally {
            setAssignSubmitting(false);
        }
    }

    // ---------- ACTIVITY INVITE ----------
    function openActivityInvite(activity: Activity) {
        if (typeof window === "undefined") return;
        const base = process.env.NEXT_PUBLIC_APP_URL ?? window.location.origin;

        const link = `${base}/register?mode=contractor&projectId=${encodeURIComponent(
            projectId
        )}&activityId=${encodeURIComponent(activity.id)}`;

        setActivityInviteActivity(activity);
        setActivityInviteLink(link);
        setShowActivityInviteModal(true);
        setActivityInviteCopied(false);

        if (navigator?.clipboard?.writeText) {
            navigator.clipboard
                .writeText(link)
                .then(() => setActivityInviteCopied(true))
                .catch(() => { });
        }
    }

    function closeActivityInviteModal() {
        setShowActivityInviteModal(false);
        setActivityInviteActivity(null);
        setActivityInviteLink(null);
        setActivityInviteCopied(false);
    }

    function handleCopyInvite() {
        if (!inviteLink || typeof navigator === "undefined") return;
        navigator.clipboard
            .writeText(inviteLink)
            .then(() => setInviteCopied(true))
            .catch(() => { });
    }

    // ---------- DOCUMENT HELPERS ----------
    function getFileIcon(doc: ProjectDocument): string {
        const name = doc.file_name.toLowerCase();
        const mime = (doc.mime_type || "").toLowerCase();

        if (mime.startsWith("image/") || name.match(/\.(png|jpg|jpeg|gif|webp)$/)) return "🖼️";
        if (mime.startsWith("video/") || name.match(/\.(mp4|mov|avi|mkv)$/)) return "🎥";
        if (name.match(/\.(pdf)$/)) return "📕";
        if (name.match(/\.(xls|xlsx|csv)$/)) return "📊";
        if (name.match(/\.(doc|docx)$/)) return "📃";
        if (name.match(/\.(ppt|pptx)$/)) return "📈";
        return "📄";
    }

    function handleViewAllDocuments() {
        router.push(`/projects/${projectId}/documents`);
    }

    function requestDeleteDocument(doc: ProjectDocument) {
        if (!canDeleteDocument(doc)) return;

        setConfirm({
            open: true,
            kind: "document",
            title: "Delete document?",
            message: `This will permanently delete "${doc.file_name}" from this project.`,
            confirmText: "Delete",
            cancelText: "Cancel",
            danger: true,
            onConfirm: async () => {
                try {
                    setDocsError(null);
                    await deleteProjectDocument(projectId, doc.id);
                    await refreshDocuments();
                } catch (err: any) {
                    console.error(err);
                    setDocsError(err?.message ?? "Failed to delete document.");
                }
            },
        });
    }

    // ---------- RENDER STATES ----------
    if (!projectId) {
        return (
            <div className="flex min-h-screen items-center justify-center bg-[#FDFBF7] text-[#141B41] dark:bg-[#141B41] dark:text-slate-50 px-4">
                <p className="text-sm text-slate-700 dark:text-slate-300">
                    No project selected.{" "}
                    <button
                        className="underline text-[#177E89] dark:text-[#FFC857]"
                        onClick={() => router.push("/projects")}
                    >
                        Go back to projects.
                    </button>
                </p>
            </div>
        );
    }

    if (state === "unauthenticated") {
        return (
            <div className="flex min-h-screen items-center justify-center bg-[#FDFBF7] text-[#141B41] dark:bg-[#141B41] dark:text-slate-50 px-4">
                <div className="text-center space-y-3">
                    <p className="text-sm text-slate-700 dark:text-slate-200">
                        You need to sign in to view this project.
                    </p>
                    <button
                        className="
              rounded-full px-4 py-2 text-sm font-semibold shadow
              bg-[#177E89] text-white hover:bg-[#145c65] transition-colors
            "
                        onClick={() => router.push("/login")}
                    >
                        Go to login
                    </button>
                </div>
            </div>
        );
    }

    if (state === "loading") {
        return (
            <div className="flex min-h-screen items-center justify-center bg-[#FDFBF7] text-[#141B41] dark:bg-[#141B41] dark:text-slate-50 px-4">
                <p className="text-sm text-slate-700 dark:text-slate-300">
                    Loading project…
                </p>
            </div>
        );
    }

    if (state === "error") {
        return (
            <div className="flex min-h-screen items-center justify-center bg-[#FDFBF7] text-[#141B41] dark:bg-[#141B41] dark:text-slate-50 px-4">
                <div className="text-center space-y-3">
                    <p className="text-sm text-[#FC814A] dark:text-[#FC814A]">
                        {error || "Something went wrong loading this project."}
                    </p>
                    <button
                        className="
              rounded-full px-4 py-2 text-xs
              border bg-white text-[#141B41]
              border border-[#E2D7C8] hover:bg-[#FDFBF7]
              dark:border-[#452103] dark:bg-[#141B41] dark:text-slate-100
              dark:hover:bg-[#141B41]/80
            "
                        onClick={() => window.location.reload()}
                    >
                        Try again
                    </button>
                </div>
            </div>
        );
    }

    return (
        <>
            <ConfirmDialog state={confirm} onClose={() => setConfirm({ open: false })} />

            <div className="flex w-full justify-center px-3 md:px-8 py-4 md:py-6 bg-[#FDFBF7] text-[#141B41] dark:bg-[#141B41] dark:text-slate-50">
                <div className="w-full max-w-5xl flex flex-col gap-4">
                    {/* Header */}
                    <header
                        className="
            flex flex-col gap-3 md:flex-row md:items-center md:justify-between
            border-b border-[#E2D7C8]
            dark:border-[#452103]
            pb-3
          "
                    >
                        <div>
                            <p className="text-[10px] uppercase tracking-[0.25em] text-[#452103]/80 dark:text-[#FFC857]/80 mb-1">
                                PROJECT OVERVIEW
                            </p>
                            <h1 className="text-lg font-semibold">
                                {project?.project_name ?? "Project"}
                            </h1>
                        </div>

                        <div className="flex gap-2 justify-end items-center">
                            {/* Messages icon */}
                            <button
                                type="button"
                                onClick={() => router.push(`/projects/${projectId}/chat`)}
                                className="
                inline-flex items-center justify-center
                h-9 w-9 rounded-full
                border border-[#177E89] bg-white
                text-[#177E89]
                hover:bg-[#177E89] hover:text-white
                shadow-sm
                transition-colors
                dark:border-[#FFC857]
                dark:text-[#FFC857]
                dark:bg-[#141B41]
                dark:hover:bg-[#FFC857]
                dark:hover:text-[#141B41]
              "
                                aria-label="Open project messages"
                                title="Open project messages"
                            >
                                <MessageCircle size={18} />
                            </button>

                            <div className="flex items-center gap-2 rounded-2xl border border-[#E2D7C8] bg-white px-3 py-2 shadow-sm dark:border-[#452103] dark:bg-[#141B41]">
                                <span className="text-xl" aria-hidden="true" title="Local weather">
                                    🌤️
                                </span>
                                <ProjectWeatherBadge
                                    lat={project?.latitude ?? null}
                                    lon={project?.longitude ?? null}
                                />
                            </div>
                        </div>
                    </header>

                    {/* Main */}
                    <main className="flex flex-col gap-4">
                        {/* Top row */}
                        <div className="grid gap-4 md:grid-cols-[1.6fr,1.2fr]">
                            {/* Left column */}
                            <div className="flex flex-col gap-4">
                                {/* Project details */}
                                <section
                                    className="
        rounded-2xl p-4 shadow-sm
        border border-[#E2D7C8] bg-white
        dark:border-[#452103] dark:bg-[#141B41]/95
    "
                                >
                                    <div className="flex items-center justify-between mb-3">
                                        <div className="flex items-center gap-2">
                                            <h2 className="text-sm font-semibold text-[#141B41] dark:text-slate-50">
                                                PROJECT DETAILS
                                            </h2>

                                            {/* Status badge - is_active check */}
                                            {project?.is_active === false ? (
                                                <span className="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium bg-[#FC814A]/10 text-[#FC814A] border border-[#FC814A]/40 dark:bg-[#FC814A]/15 dark:text-[#FFC857] dark:border-[#FFC857]/40">Archived</span>
                                            ) : (
                                                <span className="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium bg-[#177E89]/10 text-[#177E89] border border-[#177E89]/40 dark:bg-[#177E89]/15 dark:text-[#FFC857] dark:border-[#FFC857]/40">
                                                    {(() => {
                                                        const raw = (project?.status ?? "Active").toString();
                                                        return raw.trim().toUpperCase() === "ARCHIVED" ? "Active" : raw;
                                                    })()}
                                                </span>
                                            )}
                                        </div>

                                        {canManageTeam ? (
                                            <button
                                                type="button"
                                                onClick={handleOpenProjectSettings}
                                                className="
                    inline-flex items-center justify-center
                    h-8 w-8 rounded-full
                    bg-[#177E89] text-white hover:bg-[#145c65]
                    dark:bg-[#177E89] dark:text-white
                "
                                                title="Edit project details"
                                            >
                                                <Pencil size={16} />
                                            </button>
                                        ) : null}
                                    </div>

                                    {/* 2 Column Layout - STATUS SECTION REMOVED */}
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        {/* Left Column: Details only (STATUS removed) */}
                                        <div className="space-y-3">
                                            <div>
                                                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                                                    {project?.description || "No Project Details"}
                                                </p>
                                            </div>
                                        </div>

                                        {/* Right Column: Other Info */}
                                        <div className="space-y-1.5 text-xs">
                                            {project?.name && (
                                                <p className="text-slate-600 dark:text-slate-400">
                                                    Your role:{" "}
                                                    <span className="font-medium text-[#141B41] dark:text-slate-100">
                                                        {project.name}
                                                    </span>
                                                </p>
                                            )}

                                            {(() => {
                                                const parts: string[] = [];
                                                if (project?.address_line1) parts.push(project.address_line1);
                                                if (project?.address_line2) parts.push(project.address_line2);

                                                const cityState = [project?.city, project?.state]
                                                    .filter(Boolean)
                                                    .join(", ");
                                                if (cityState) parts.push(cityState);
                                                if (project?.postal_code) parts.push(project.postal_code);

                                                const fullAddress = parts.join(", ");
                                                if (!fullAddress) return null;

                                                return (
                                                    <p className="font-medium">
                                                        ADDRESS:{" "}
                                                        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">{fullAddress}</span>
                                                    </p>
                                                );
                                            })()}

                                            {project?.project_type && (
                                                <p className="font-medium">
                                                    PROJECT TYPE:{" "}
                                                    <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">{project.project_type}</span>
                                                </p>
                                            )}

                                            {displayEndDate && (
                                                <p className="font-medium">
                                                    END DATE:{" "}
                                                    <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                                                        {new Date(displayEndDate).toLocaleDateString()}
                                                    </span>
                                                </p>
                                            )}
                                        </div>
                                    </div>
                                </section>

                                {/* Documents */}
                                <section
                                    className="
                  rounded-2xl p-4 shadow-sm
                  border border-[#E2D7C8] bg-white
                  dark:border-[#452103] dark:bg-[#141B41]/95
                "
                                >
                                    <div className="flex items-center justify-between mb-2">
                                        <div className="flex flex-col">
                                            <h2 className="text-sm font-semibold text-[#141B41] dark:text-slate-50">
                                                PROJECT DOCUMENTS
                                            </h2>
                                            <p className="text-[11px] text-slate-600 dark:text-slate-400">
                                                Upload plans, photos, permits & more.
                                                {canManageTeam ? (
                                                    <>
                                                        {" "}
                                                        Mark up to <span className="font-semibold">8 docs</span> for
                                                        Shadow Bot&apos;s RAG brain.
                                                    </>
                                                ) : null}
                                            </p>
                                        </div>

                                        <button
                                            type="button"
                                            onClick={handleViewAllDocuments}
                                            className="
                        rounded-full px-3 py-1 text-[11px]
                        bg-[#177E89] text-white hover:bg-[#145c65]
                        dark:bg-[#177E89] dark:text-white
                      "
                                        >
                                            View
                                        </button>
                                    </div>

                                    {docsLoading ? (
                                        <p className="text-xs text-slate-600 dark:text-slate-400">
                                            Loading documents…
                                        </p>
                                    ) : docsError ? (
                                        <p className="text-xs text-[#FC814A]">{docsError}</p>
                                    ) : documents.length === 0 ? (
                                        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                                            No documents uploaded yet. Use{" "}
                                            <span className="font-medium">"View"</span> to add drawings,
                                            photos, and files for this project.
                                        </p>
                                    ) : (
                                        <>
                                            <div className="mt-3 grid grid-cols-3 md:grid-cols-4 gap-3">
                                                {documents.slice(0, 8).map((doc) => {
                                                    const canDeleteThisDoc = canDeleteDocument(doc);

                                                    return (
                                                        <div
                                                            key={doc.id}
                                                            className="
                              relative group
                              rounded-xl border border-[#E2D7C8] bg-[#FDFBF7]
                              px-2 py-2 min-h-[90px]
                              dark:border-[#452103] dark:bg-[#141B41]
                            "
                                                        >
                                                            <button
                                                                type="button"
                                                                className="
                                w-full h-full
                                flex flex-col items-center justify-start gap-1
                                hover:opacity-95
                              "
                                                                title={doc.file_name}
                                                                onClick={handleViewAllDocuments}
                                                            >
                                                                <span className="text-2xl mb-1">{getFileIcon(doc)}</span>
                                                                <span className="text-[9px] text-slate-700 dark:text-slate-200 text-center break-words line-clamp-2 w-full leading-tight">
                                                                    {doc.file_name}
                                                                </span>

                                                                {canManageTeam && doc.is_rag_enabled ? (
                                                                    <span
                                                                        className="
                                    inline-flex items-center justify-center
                                    rounded-full px-2 py-0.5 mt-1
                                                                    text-[9px] font-semibold
                                    bg-[#177E89]/10 text-[#177E89]
                                    border border-[#177E89]/40
                                    dark:bg-[#177E89]/20 dark:text-[#FFC857] dark:border-[#FFC857]/40
                                  "
                                                                    >
                                                                        RAG
                                                                    </span>
                                                                ) : null}
                                                            </button>
                                                        </div>
                                                    );
                                                })}
                                            </div>

                                            {documents.length > 8 && (
                                                <p className="mt-2 text-[10px] text-slate-500 dark:text-slate-400">
                                                    +{documents.length - 8} more files…
                                                </p>
                                            )}

                                            {canManageTeam && ragDocsCount > 0 && (
                                                <p className="mt-1 text-[10px] text-slate-600 dark:text-slate-400">
                                                    {ragDocsCount} document{ragDocsCount > 1 ? "s" : ""}{" "}
                                                    currently powering Shadow Bot for this project.
                                                </p>
                                            )}
                                        </>
                                    )}
                                </section>

                                {/* ✅ MY WORK — revamped to pop + centered big coral Start + 3-step check-in flow */}
                                {myAssignedActivities.length > 0 && (
                                    <section
                                        className="
                                        rounded-3xl p-5 shadow-xl
                                        border-2 border-[#FC814A]/35 bg-white
                                        dark:border-2 dark:border-[#FC814A]/40 dark:bg-[#141B41]/95
                                      "
                                    >
                                        <div className="flex items-start justify-between gap-3 mb-4">
                                            <div>
                                                <h2 className="text-sm font-semibold text-[#141B41] dark:text-slate-50">
                                                    MY WORK
                                                </h2>
                                                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                                                    Activities assigned to you. Check in on site → post progress → check out.
                                                </p>
                                            </div>

                                            {/* little "heartbeat" cue if any activity is currently checked in */}
                                            {myAssignedActivities.some((a) => {
                                                const s = getWorkState(a.id);
                                                return s === "CHECKED_IN" || s === "PROGRESS_POSTED";
                                            }) ? (
                                                <span
                                                    className="
                                                  inline-flex items-center gap-2
                                                  rounded-full px-3 py-1
                                                  text-[11px] font-semibold
                                                  bg-emerald-50 text-emerald-700 border border-emerald-200
                                                  dark:bg-emerald-900/20 dark:text-emerald-300 dark:border-emerald-700/40
                                                "
                                                    title="You are currently active on site"
                                                >
                                                    <span className="relative flex h-2 w-2">
                                                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-60" />
                                                        <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                                                    </span>
                                                    Active
                                                </span>
                                            ) : null}
                                        </div>

                                        {activitiesLoading ? (
                                            <p className="text-xs text-slate-600 dark:text-slate-400">
                                                Loading your work…
                                            </p>
                                        ) : myAssignedActivities.length === 0 ? (
                                            <p className="text-sm text-slate-600 dark:text-slate-400">
                                                You don't have any assigned activities yet.
                                            </p>
                                        ) : (
                                            <ul className="space-y-3">
                                                {myAssignedActivities.map((a) => {
                                                    const scheduled = getActivityScheduledStart(a);
                                                    const scheduledLabel = scheduled
                                                        ? scheduled.toLocaleDateString()
                                                        : "No date set";

                                                    const actual = getActivityActualStart(a);
                                                    const hasStarted = Boolean(actual);

                                                    // ✅ Check if pending completion
                                                    const isPending = isPendingCompletion(a);

                                                    const tooEarlyForThis =
                                                        !!scheduled && !isOnOrAfter(now, scheduled) && !hasStarted;

                                                    const canStartThis =
                                                        !!scheduled && isOnOrAfter(now, scheduled) && !hasStarted;

                                                    const wf = getWorkState(a.id);
                                                    const busy = isWorkBusy(a.id);

                                                    // ✅ Only show workflow buttons when NOT pending
                                                    const showDailyCheckIn = hasStarted && wf === "IDLE" && !isPending;
                                                    const showPostProgress = hasStarted && wf === "CHECKED_IN" && !isPending;
                                                    const showCheckout = hasStarted && wf === "PROGRESS_POSTED" && !isPending;

                                                    return (
                                                        <li
                                                            key={a.id}
                                                            className="
                                                                        rounded-2xl border border-[#E2D7C8] bg-white
                                                                        px-4 py-4
                                                                        dark:border-[#452103] dark:bg-[#141B41]
                                                                    "
                                                        >
                                                            <div className="flex items-start justify-between gap-3">
                                                                <div className="min-w-0">
                                                                    <div className="flex items-center gap-2">
                                                                        {/* active dot */}
                                                                        {(() => {
                                                                            const active = wf === "CHECKED_IN" || wf === "PROGRESS_POSTED";
                                                                            return active ? (
                                                                                <span
                                                                                    className="inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500"
                                                                                    title="Active on site"
                                                                                />
                                                                            ) : (
                                                                                <span className="inline-flex h-2.5 w-2.5 rounded-full bg-slate-200 dark:bg-slate-700" />
                                                                            );
                                                                        })()}

                                                                        <p className="font-semibold text-[#141B41] dark:text-slate-50 truncate">
                                                                            {a.title}
                                                                        </p>
                                                                    </div>

                                                                    <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
                                                                        Scheduled: {scheduledLabel}
                                                                    </p>

                                                                    {tooEarlyForThis && scheduled ? (
                                                                        <p className="mt-2 text-[11px] text-slate-600 dark:text-slate-400">
                                                                            Not yet — opens{" "}
                                                                            <span className="font-medium">
                                                                                {scheduled.toLocaleString()}
                                                                            </span>
                                                                            .
                                                                        </p>
                                                                    ) : null}

                                                                    {hasStarted && actual && !isPending ? (
                                                                        <p className="mt-2 text-[11px] text-slate-600 dark:text-slate-400">
                                                                            Started:{" "}
                                                                            <span className="font-medium">
                                                                                {actual.toLocaleString()}
                                                                            </span>
                                                                        </p>
                                                                    ) : null}
                                                                </div>

                                                                {/* Right-side "End Task" and Status */}
                                                                <div className="shrink-0 flex flex-col items-end gap-2">
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => handleEndTask(a)}
                                                                        disabled={isPending}
                                                                        className="
                                                                                rounded-full px-3 py-1 text-[11px] font-semibold
                                                                                border border-[#FC814A] text-[#FC814A] bg-white
                                                                                hover:bg-[#FC814A]/10
                                                                                disabled:opacity-50 disabled:cursor-not-allowed
                                                                                dark:bg-[#141B41] dark:hover:bg-[#FC814A]/10
                                                                            "
                                                                        title={isPending ? "Completion already submitted" : "Complete this activity"}
                                                                    >
                                                                        End Task
                                                                    </button>

                                                                    {a.status && (
                                                                        <span className={`
                                                                            inline-flex rounded-full px-2 py-0.5 border text-[10px] uppercase tracking-wide
                                                                            ${a.status === "PENDING_COMPLETION"
                                                                                ? "border-amber-300 text-amber-700 bg-amber-50 dark:border-amber-700/40 dark:text-amber-300 dark:bg-amber-900/20"
                                                                                : "border-[#E2D7C8] text-slate-600 dark:border-[#452103] dark:text-slate-300"
                                                                            }
                        `}>
                                                                            {a.status === "PENDING_COMPLETION" ? "Pending Completion" : a.status}
                                                                        </span>
                                                                    )}
                                                                </div>
                                                            </div>

                                                            {/* MAIN ACTION AREA */}
                                                            <div className="mt-4">
                                                                {!hasStarted ? (
                                                                    // Show Start button for unstarted activities
                                                                    <>
                                                                        <div className="flex justify-center">
                                                                            <button
                                                                                type="button"
                                                                                disabled={!canStartThis || busy}
                                                                                onClick={async () => {
                                                                                    if (!canStartThis) return;
                                                                                    setMyWorkOpenActivityId(a.id);

                                                                                    setConfirm({
                                                                                        open: true,
                                                                                        kind: "start",
                                                                                        title: "Start activity?",
                                                                                        message:
                                                                                            "This will mark your start time and unlock the daily check-in flow.",
                                                                                        confirmText: "Start",
                                                                                        cancelText: "Cancel",
                                                                                        danger: false,
                                                                                        onConfirm: async () => {
                                                                                            await startScheduledActivity(a.id);
                                                                                            await refreshActivities();
                                                                                        },
                                                                                    });
                                                                                }}
                                                                                className={`
                                    w-full md:w-[420px]
                                    flex items-center justify-center
                                    rounded-2xl px-6 py-4
                                    text-sm font-extrabold tracking-wide
                                    shadow-lg
                                    ${canStartThis
                                                                                        ? "bg-[#FC814A] text-white hover:bg-[#e96f3f]"
                                                                                        : "bg-slate-200 text-slate-500 cursor-not-allowed"}
                                    disabled:opacity-60
                                `}
                                                                                title={
                                                                                    tooEarlyForThis && scheduled
                                                                                        ? `You can start on ${scheduled.toLocaleDateString()}`
                                                                                        : ""
                                                                                }
                                                                            >
                                                                                Start
                                                                            </button>
                                                                        </div>

                                                                        <p className="mt-2 text-center text-[11px] text-slate-600 dark:text-slate-400">
                                                                            Start is only available on/after the scheduled date.
                                                                        </p>
                                                                    </>
                                                                ) : isPending ? (
                                                                    // ✅ SIMPLIFIED: Show completion submitted message
                                                                    <div className="flex flex-col items-center gap-3 py-6">
                                                                        <div className="flex items-center justify-center w-16 h-16 rounded-full bg-gradient-to-br from-amber-100 to-amber-200 dark:from-amber-900/30 dark:to-amber-800/20">
                                                                            <span className="text-3xl">✓</span>
                                                                        </div>
                                                                        <div className="text-center">
                                                                            <p className="text-base font-semibold text-amber-800 dark:text-amber-300 mb-1">
                                                                                Request to Complete Submitted
                                                                            </p>
                                                                            <p className="text-[11px] text-slate-600 dark:text-slate-400 max-w-[380px]">
                                                                                Your completion request is awaiting owner review. You'll be notified once it's been reviewed.
                                                                            </p>
                                                                        </div>
                                                                    </div>
                                                                ) : (
                                                                    // ✅ Show workflow buttons for started activities (not pending)
                                                                    <div className="flex flex-col items-center gap-2">
                                                                        {/* Step 1: Daily Check-in */}
                                                                        <button
                                                                            type="button"
                                                                            disabled={!showDailyCheckIn || busy}
                                                                            onClick={async () => {
                                                                                try {
                                                                                    setMyWorkOpenActivityId(a.id);
                                                                                    await handleDailyCheckIn(a.id);
                                                                                } catch (err: any) {
                                                                                    console.error(err);
                                                                                    alert(err?.message ?? "Daily check-in failed.");
                                                                                }
                                                                            }}
                                                                            className={`
                                w-full md:w-[420px]
                                rounded-2xl px-5 py-3
                                text-[12px] font-bold
                                shadow-sm
                                ${showDailyCheckIn
                                                                                    ? "bg-[#177E89] text-white hover:bg-[#145c65]"
                                                                                    : "bg-slate-200 text-slate-500 cursor-not-allowed"}
                                disabled:opacity-60
                            `}
                                                                            title="Check in when you are on site"
                                                                        >
                                                                            {wf === "IDLE" ? "Daily Check-in (On site)" : "Daily Check-in"}
                                                                        </button>

                                                                        {/* Step 2: Post Progress */}
                                                                        <button
                                                                            type="button"
                                                                            disabled={!showPostProgress || busy}
                                                                            onClick={async () => {
                                                                                try {
                                                                                    setMyWorkOpenActivityId(a.id);
                                                                                    await handlePostProgress(a.id);
                                                                                } catch (err: any) {
                                                                                    console.error(err);
                                                                                    alert(err?.message ?? "Failed to open progress thread.");
                                                                                }
                                                                            }}
                                                                            className={`
                                w-full md:w-[420px]
                                rounded-2xl px-5 py-3
                                text-[12px] font-bold
                                shadow-sm
                                ${showPostProgress
                                                                                    ? "bg-[#FFC857] text-[#141B41] hover:opacity-90"
                                                                                    : "bg-slate-200 text-slate-500 cursor-not-allowed"}
                                disabled:opacity-60
                            `}
                                                                        >
                                                                            Post Progress
                                                                        </button>

                                                                        {/* Step 3: Checkout */}
                                                                        <button
                                                                            type="button"
                                                                            disabled={!showCheckout || busy}
                                                                            onClick={async () => {
                                                                                try {
                                                                                    setMyWorkOpenActivityId(a.id);
                                                                                    await handleCheckout(a.id);
                                                                                } catch (err: any) {
                                                                                    console.error(err);
                                                                                    alert(err?.message ?? "Checkout failed.");
                                                                                }
                                                                            }}
                                                                            className={`
                                w-full md:w-[420px]
                                rounded-2xl px-5 py-3
                                text-[12px] font-bold
                                shadow-sm
                                ${showCheckout
                                                                                    ? "bg-[#FC814A] text-white hover:bg-[#e96f3f]"
                                                                                    : "bg-slate-200 text-slate-500 cursor-not-allowed"}
                                disabled:opacity-60
                            `}
                                                                            title="Check out when you leave the site"
                                                                        >
                                                                            Checkout
                                                                        </button>

                                                                        <p className="text-center text-[10px] text-slate-500 dark:text-slate-400 max-w-[420px]">
                                                                            Check-in makes you visible as active (green dot). Checkout turns it off.
                                                                        </p>
                                                                    </div>
                                                                )}
                                                            </div>

                                                            {/* Optional progress strip */}
                                                            {myWorkOpenActivityId === a.id && actualStart && scheduledEnd && !isPending ? (
                                                                <div className="mt-4 rounded-xl border border-[#E2D7C8] bg-[#FDFBF7] px-3 py-2 text-xs dark:border-[#452103] dark:bg-[#141B41]/60">
                                                                    <div className="flex items-center justify-between gap-2">
                                                                        <p className="font-medium text-slate-700 dark:text-slate-200 truncate">
                                                                            Progress
                                                                        </p>
                                                                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                                                            {Math.round(progress * 100)}%
                                                                        </span>
                                                                    </div>
                                                                    <div className="mt-2 h-2 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                                                                        <div
                                                                            className="h-full bg-[#177E89]"
                                                                            style={{ width: `${Math.round(progress * 100)}%` }}
                                                                        />
                                                                    </div>
                                                                </div>
                                                            ) : null}
                                                        </li>
                                                    );
                                                })}
                                            </ul>
                                        )}
                                    </section>
                                )}
                            </div>

                            {/* ✅ MEMBERS SECTION */}
                            <section
                                className="
                                    rounded-2xl p-4 shadow-sm
                                    border border-[#E2D7C8] bg-white
                                    dark:border-[#452103] dark:bg-[#141B41]/95
                                "
                            >
                                <div className="flex items-center justify-between mb-3">
                                    <h2 className="text-sm font-semibold text-[#141B41] dark:text-slate-50">
                                        TEAM MEMBERS
                                    </h2>

                                    <div className="flex gap-2">
                                        {/* 🆕 Approvals button - only for owners/co-owners */}
                                        {canManageTeam && pendingCompletions.length > 0 && (
                                            <button
                                                type="button"
                                                onClick={() => setShowApprovalsDialog(true)}
                                                className="
                    relative rounded-full px-3 py-1 text-[11px]
                    bg-amber-600 text-white hover:bg-amber-700
                    dark:bg-amber-600 dark:text-white dark:hover:bg-amber-700
                "
                                            >
                                                <span className="inline-flex items-center gap-1.5">
                                                    New Request
                                                    {pendingCompletions.length > 0 && (
                                                        <span className="inline-flex items-center justify-center h-4 w-4 rounded-full bg-white text-amber-600 text-[9px] font-bold">
                                                            {pendingCompletions.length}
                                                        </span>
                                                    )}
                                                </span>
                                            </button>
                                        )}

                                        {isEditingMembers && (
                                            <>
                                                <button
                                                    type="button"
                                                    onClick={() => openAssignDialog("ROLE")}
                                                    disabled={!canChangeRoles}
                                                    className="
                        rounded-full px-3 py-1 text-[11px]
                        bg-[#177E89] text-white hover:bg-[#145c65]
                        disabled:opacity-50 disabled:cursor-not-allowed
                        dark:bg-[#177E89] dark:text-white
                    "
                                                >
                                                    <span className="inline-flex items-center gap-1">
                                                        <UserCog size={14} />
                                                        Assign
                                                    </span>
                                                </button>
                                            </>
                                        )}

                                        {canManageTeam && (
                                            <button
                                                type="button"
                                                onClick={toggleMembersEdit}
                                                className="
                    inline-flex items-center justify-center
                    h-8 w-8 rounded-full
                    bg-[#177E89] text-white hover:bg-[#145c65]
                    dark:bg-[#177E89] dark:text-white
                "
                                                title={isEditingMembers ? "Done editing" : "Edit members"}
                                            >
                                                {isEditingMembers ? "✓" : <Pencil size={16} />}
                                            </button>
                                        )}
                                    </div>
                                </div>

                                {membersError && (
                                    <p className="mb-2 text-[11px] text-[#FC814A] dark:text-[#FC814A]">
                                        {membersError}
                                    </p>
                                )}

                                {sortedMembers.length === 0 ? (
                                    <p className="text-sm text-slate-600 dark:text-slate-400">
                                        No members have been added yet.
                                    </p>
                                ) : (
                                    <ul className="space-y-2">
                                        {sortedMembers.map((m) => {
                                            const company = getMemberCompany(m);
                                            const phone = getMemberPhone(m);

                                            return (
                                                <li
                                                    key={m.user_id}
                                                    className="
                                                        flex items-center justify-between gap-3
                                                        rounded-xl px-3 py-2 text-sm
                                                        border border-[#E2D7C8] bg-white
                                                        dark:border-[#452103] dark:bg-[#141B41]
                                                    "
                                                >
                                                    <div className="min-w-0">
                                                        <p className="font-medium text-[#141B41] dark:text-slate-50 truncate">
                                                            {m.full_name || m.email || phone || "Unknown"}
                                                        </p>

                                                        {company ? (
                                                            <p className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
                                                                {company}
                                                            </p>
                                                        ) : null}

                                                        <p className="text-[11px] text-slate-600 dark:text-slate-400">
                                                            {[m.email, phone].filter(Boolean).join(" • ") ||
                                                                "No contact on file"}
                                                        </p>
                                                    </div>

                                                    <div className="flex items-center gap-2 shrink-0">
                                                        <ProjectRoleBadge roleKey={m.key} />

                                                        {isEditingMembers && (
                                                            <button
                                                                type="button"
                                                                disabled={
                                                                    savingMemberId === m.membership_id ||
                                                                    m.key === "PROJECT_OWNER"
                                                                }
                                                                onClick={() => requestRemoveTeamMember(m)}
                                                                className="
                                                                    inline-flex items-center justify-center
                                                                    h-7 w-7 rounded-full
                                                                    bg-[#DC2626] text-white
                                                                    hover:bg-[#B91C1C]
                                                                    disabled:opacity-50 disabled:cursor-not-allowed
                                                                "
                                                                title="Remove member"
                                                            >
                                                                <UserMinus size={16} />
                                                            </button>
                                                        )}
                                                    </div>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                )}
                            </section>
                        </div>

                        {/* ✅ SCHEDULED ACTIVITIES SECTION */}
                        <section
                            className="
                                rounded-2xl p-4 shadow-sm
                                border border-[#E2D7C8] bg-white
                                dark:border-[#452103] dark:bg-[#141B41]/95
                            "
                        >
                            <div className="flex items-center justify-between mb-3">
                                <h2 className="text-sm font-semibold text-[#141B41] dark:text-slate-50">
                                    SCHEDULED ACTIVITIES
                                </h2>

                                {canManageTeam && (
                                    <button
                                        type="button"
                                        onClick={openAddModal}
                                        className="
                                            inline-flex items-center justify-center
                                            h-8 w-8 rounded-full
                                            bg-[#177E89] text-white hover:bg-[#145c65]
                                            dark:bg-[#177E89] dark:text-white
                                        "
                                        title="Manage activities"
                                    >
                                        <Pencil size={16} />
                                    </button>
                                )}
                            </div>

                            {activitiesLoading ? (
                                <p className="text-xs text-slate-600 dark:text-slate-400">
                                    Loading activities…
                                </p>
                            ) : activitiesError ? (
                                <p className="text-xs text-[#FC814A]">{activitiesError}</p>
                            ) : activities.length === 0 ? (
                                <p className="text-sm text-slate-600 dark:text-slate-400">
                                    No activities scheduled yet. Use the{" "}
                                    <span className="font-medium">pencil button</span> to start
                                    planning this project.
                                </p>
                            ) : (
                                <ul className="divide-y divide-[#E2D7C8] dark:divide-[#452103]">
                                    {activities.map((a) => {
                                        const assignedMember = getAssignedMember(a);
                                        const wf = getWorkState(a.id);
                                        const isActiveOnSite = wf === "CHECKED_IN" || wf === "PROGRESS_POSTED";

                                        return (
                                            <li key={a.id} className="py-3">
                                                {/* Row 1: Indicator + Date on left | Status badge on far right */}
                                                <div className="flex items-center justify-between mb-2">
                                                    <div className="flex items-center gap-2">
                                                        <span
                                                            className={`
                                                                inline-flex h-2.5 w-2.5 rounded-full shrink-0
                                                                ${isActiveOnSite ? "bg-emerald-500" : "bg-slate-200 dark:bg-slate-700"}
                                                            `}
                                                            title={isActiveOnSite ? "Active on site" : "Not active"}
                                                        />
                                                        <div className="text-xs">
                                                            <span className="text-slate-600 dark:text-slate-400">Start: </span>
                                                            <span className="text-[#FC814A] dark:text-[#FC814A] font-semibold">
                                                                {a.scheduled_date
                                                                    ? new Date(a.scheduled_date).toLocaleDateString()
                                                                    : "No date"}
                                                            </span>
                                                        </div>
                                                    </div>

                                                    {/* Status badge on far right */}
                                                    <span
                                                        className={`
                                                            inline-flex items-center
                                                            rounded border px-2 py-0.5
                                                            text-[10px] uppercase tracking-wide font-medium
                                                            ${a.status === "COMPLETED"
                                                                ? "border-emerald-500 bg-emerald-50 text-emerald-700 dark:border-emerald-600 dark:bg-emerald-950 dark:text-emerald-400"
                                                                : a.status === "IN_PROGRESS"
                                                                    ? "border-[#177E89] bg-[#177E89]/10 text-[#177E89] dark:border-[#FFC857] dark:bg-[#FFC857]/10 dark:text-[#FFC857]"
                                                                    : a.status === "PENDING_COMPLETION"
                                                                        ? "border-amber-500 bg-amber-50 text-amber-700 dark:border-amber-600 dark:bg-amber-950 dark:text-amber-400"
                                                                        : "border-slate-300 bg-slate-50 text-slate-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-400"
                                                            }
                                                        `}
                                                    >
                                                        {a.status === "PENDING_COMPLETION"
                                                            ? "Pending"
                                                            : a.status === "IN_PROGRESS"
                                                                ? "In Progress"
                                                                : a.status || "SCHEDULED"}
                                                    </span>
                                                </div>

                                                {/* Row 2: Activity name only */}
                                                <div className="mb-2">
                                                    <p className="text-sm font-semibold text-[#141B41] dark:text-slate-50 truncate">
                                                        {a.title}
                                                    </p>
                                                </div>

                                                {/* Row 3: Avatar (aligned with indicator above) + Button */}
                                                <div className="flex items-center justify-between">
                                                    {assignedMember ? (
                                                        <div
                                                            className={`
                                                                flex items-center justify-center
                                                                h-10 w-10 rounded-full shrink-0
                                                                text-xs font-semibold
                                                                ${assignedMember.key === "PROJECT_OWNER"
                                                                    ? "bg-[#FFC857] text-[#141B41]"
                                                                    : "bg-[#141B41] text-white dark:bg-[#FFC857] dark:text-[#141B41]"
                                                                }
                                                            `}
                                                            title={assignedMember.full_name || assignedMember.email || "Team member"}
                                                        >
                                                            {getMemberInitials(assignedMember)}
                                                        </div>
                                                    ) : (
                                                        <div
                                                            className="
                                                                h-10 w-10 rounded-full shrink-0
                                                                border-2 border-[#141B41]/20
                                                                dark:border-[#177E89]/30
                                                            "
                                                            title="No member assigned"
                                                        />
                                                    )}

                                                    {/* Button on right side */}
                                                    {canManageTeam && (
                                                        assignedMember ? (
                                                            <button
                                                                type="button"
                                                                onClick={async () => {
                                                                    if (a.status === "COMPLETED") return;
                                                                    try {
                                                                        await unassignActivityMember(projectId, a.id);
                                                                        await refreshActivities();
                                                                    } catch (err: any) {
                                                                        console.error(err);
                                                                        setActivitiesError(err?.message ?? "Failed to unassign.");
                                                                    }
                                                                }}
                                                                disabled={a.status === "COMPLETED"}
                                                                className={`
                                                                    inline-flex items-center justify-center
                                                                    rounded-full px-3
                                                                    text-xs font-medium py-1
                                                                    ${a.status === "COMPLETED"
                                                                        ? "bg-slate-300 text-slate-500 cursor-not-allowed dark:bg-slate-700 dark:text-slate-500"
                                                                        : "bg-[#FC814A] text-white hover:bg-[#e96f3f] dark:bg-[#FC814A] dark:text-white dark:hover:bg-[#e96f3f]"
                                                                    }
                                                                `}
                                                                title={a.status === "COMPLETED" ? "Cannot unassign completed activity" : "Unassign member"}
                                                            >
                                                                Unassign
                                                            </button>
                                                        ) : (
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    setSelectedAssignActivityId(a.id);
                                                                    openAssignDialog("ACTIVITY");
                                                                }}
                                                                className="
                                                                    inline-flex items-center justify-center
                                                                    rounded-full px-3
                                                                    text-xs font-medium py-1
                                                                    bg-[#177E89] text-white
                                                                    hover:bg-[#145c65]
                                                                    dark:bg-[#177E89] dark:text-white
                                                                    dark:hover:bg-[#145c65]
                                                                "
                                                            >
                                                                Assign
                                                            </button>
                                                        )
                                                    )}
                                                </div>
                                            </li>
                                        );
                                    })}
                                </ul>
                            )}
                        </section>
                    </main>

                    {/* All existing modals remain unchanged */}
                </div>
            </div>

            {/* 🔹 Add Activities Modal */}
            {/* Add/Remove Activities Modal */}
            {showAddModal && (
                <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 px-4">
                    <div className="w-full max-w-2xl rounded-2xl bg-white p-4 shadow-lg dark:bg-[#141B41] border border-[#E2D7C8] dark:border-[#452103]">
                        <div className="flex items-center justify-between mb-3">
                            <h3 className="text-xs font-semibold text-[#141B41] dark:text-slate-50">
                                Manage Activities
                            </h3>
                            <button
                                type="button"
                                onClick={closeAddModal}
                                className="text-xs text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
                            >
                                ✕
                            </button>
                        </div>

                        {dialogStep === 1 && (
                            <div className="space-y-3">
                                <div className="relative">
                                    <input
                                        type="text"
                                        placeholder="Search activities…"
                                        className="w-full rounded-lg border px-3 py-1.5 text-xs pr-8 border-[#E2D7C8] focus:border-[#177E89] focus:outline-none dark:border-[#452103] dark:bg-[#141B41] dark:text-slate-50"
                                        value={searchTerm}
                                        onChange={(e) => setSearchTerm(e.target.value)}
                                    />
                                    <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-xs text-slate-500 dark:text-slate-400">
                                        🔍
                                    </span>
                                </div>

                                {/* ✅ TWO COLUMNS: Catalog (left) + Selected (right) */}
                                <div className="flex gap-3">
                                    {/* LEFT: Available catalog */}
                                    <div className="flex-1 border border-[#E2D7C8] dark:border-[#452103] rounded-lg h-64 overflow-y-auto bg-white dark:bg-[#141B41]">
                                        {catalogLoading ? (
                                            <p className="px-3 py-2 text-xs text-slate-500 dark:text-slate-400">
                                                Loading activity catalog…
                                            </p>
                                        ) : catalogError ? (
                                            <p className="px-3 py-2 text-xs text-[#FC814A]">
                                                {catalogError}
                                            </p>
                                        ) : (
                                            <ul className="text-xs">
                                                {catalog
                                                    .filter((c) =>
                                                        c.name.toLowerCase().includes(searchTerm.toLowerCase())
                                                    )
                                                    .map((item) => (
                                                        <li
                                                            key={item.id}
                                                            className="flex items-center justify-between px-3 py-1.5 hover:bg-[#EFF5F6] dark:hover:bg-[#1c284f] cursor-pointer"
                                                        >
                                                            <span className="text-xs">{item.name}</span>
                                                            <button
                                                                type="button"
                                                                className="text-lg text-[#177E89] hover:text-[#145c65] dark:text-[#FFC857] dark:hover:text-[#FFC857]/80"
                                                                onClick={() => handleAddFromCatalog(item)}
                                                                title="Add activity"
                                                            >
                                                                +
                                                            </button>
                                                        </li>
                                                    ))}
                                                {catalog.length > 0 &&
                                                    catalog.filter((c) =>
                                                        c.name.toLowerCase().includes(searchTerm.toLowerCase())
                                                    ).length === 0 && (
                                                        <li className="px-3 py-2 text-xs text-slate-500 dark:text-slate-400">
                                                            No activities match your search.
                                                        </li>
                                                    )}
                                                {catalog.length === 0 && !catalogLoading && !catalogError && (
                                                    <li className="px-3 py-2 text-xs text-slate-500 dark:text-slate-400">
                                                        No activities found in catalog.
                                                    </li>
                                                )}
                                            </ul>
                                        )}
                                    </div>

                                    {/* RIGHT: Selected activities */}
                                    <div className="flex-1 border border-[#E2D7C8] dark:border-[#452103] rounded-lg h-64 overflow-y-auto bg-white dark:bg-[#141B41] px-3 py-2">
                                        {selectedCatalog.length === 0 && activities.length === 0 ? (
                                            <p className="text-xs text-slate-500 dark:text-slate-400">
                                                Selected activities will appear here.
                                            </p>
                                        ) : (
                                            <ul className="space-y-1 text-xs">
                                                {selectedCatalog.map((item) => (
                                                    <li
                                                        key={item.id}
                                                        className="flex items-center justify-between"
                                                    >
                                                        <span className="text-xs">
                                                            • {item.name}
                                                            {item.isCustom && " (custom)"}
                                                        </span>
                                                        <button
                                                            type="button"
                                                            className="text-lg text-[#DC2626] hover:text-[#B91C1C]"
                                                            onClick={() => handleRemoveSelected(item.id)}
                                                            title="Remove"
                                                        >
                                                            ×
                                                        </button>
                                                    </li>
                                                ))}
                                                {activities.length > 0 && (
                                                    <>
                                                        {selectedCatalog.length > 0 && (
                                                            <li className="pt-2 mt-2 border-t border-[#E2D7C8] dark:border-[#452103] text-xs font-semibold text-slate-600 dark:text-slate-400">
                                                                Scheduled Activities
                                                            </li>
                                                        )}
                                                        {activities.map((activity) => (
                                                            <li
                                                                key={activity.id}
                                                                className="flex items-center justify-between"
                                                            >
                                                                <span className="text-xs">• {activity.title}</span>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleRemoveScheduledActivity(activity)}
                                                                    className="text-lg text-[#DC2626] hover:text-[#B91C1C]"
                                                                    title="Remove activity"
                                                                >
                                                                    ×
                                                                </button>
                                                            </li>
                                                        ))}
                                                    </>
                                                )}
                                            </ul>
                                        )}
                                    </div>
                                </div>

                                {/* Custom activity input at bottom */}
                                <div className="flex items-center justify-between pt-2">
                                    <div className="flex items-center gap-2">
                                        <input
                                            type="text"
                                            placeholder="Custom activity name"
                                            className="rounded-lg border px-2 py-1 text-xs border-[#E2D7C8] focus:border-[#177E89] focus:outline-none dark:border-[#452103] dark:bg-[#141B41] dark:text-slate-50"
                                            value={customNameInput}
                                            onChange={(e) => setCustomNameInput(e.target.value)}
                                        />
                                        <button
                                            type="button"
                                            onClick={handleAddCustom}
                                            className="rounded-full px-3 py-1 text-xs border border-[#177E89] text-[#177E89] bg-white hover:bg-[#EFF5F6] dark:border-[#FFC857] dark:text-[#FFC857] dark:bg-[#141B41] dark:hover:bg-[#1c284f]"
                                        >
                                            Add
                                        </button>
                                    </div>

                                    {/* Stacked buttons: Next on top, Cancel below */}
                                    <div className="flex flex-col gap-2">
                                        <button
                                            type="button"
                                            onClick={goToStep2}
                                            disabled={selectedCatalog.length === 0}
                                            className="rounded-full px-4 py-1.5 text-xs font-medium bg-[#177E89] text-white hover:bg-[#145c65] disabled:opacity-50 disabled:cursor-not-allowed dark:bg-[#177E89] dark:text-white"
                                        >
                                            Next
                                        </button>
                                        <button
                                            type="button"
                                            onClick={closeAddModal}
                                            className="rounded-full px-4 py-1.5 text-xs border border-[#E2D7C8] text-[#141B41] bg-white hover:bg-[#FDFBF7] dark:border-[#452103] dark:bg-[#141B41] dark:text-slate-100 dark:hover:bg-[#141B41]/80"
                                        >
                                            Cancel
                                        </button>
                                    </div>
                                </div>
                            </div>
                        )}

                        {dialogStep === 2 && (
                            <form className="space-y-3" onSubmit={handleSaveScheduledActivities}>
                                <p className="text-xs text-slate-600 dark:text-slate-300">
                                    Set a scheduled start date for each activity. We'll create the
                                    schedule entries when you hit Save.
                                </p>

                                <div className="border border-[#E2D7C8] dark:border-[#452103] rounded-lg max-h-72 overflow-y-auto bg-white dark:bg-[#141B41]">
                                    <table className="w-full text-xs">
                                        <thead>
                                            <tr className="bg-[#F5F0E6] dark:bg-[#1c284f] text-left">
                                                <th className="px-3 py-2">Activity</th>
                                                <th className="px-3 py-2 w-40">Scheduled date</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {selectedCatalog.map((item) => (
                                                <tr
                                                    key={item.id}
                                                    className="border-t border-[#E2D7C8] dark:border-[#452103]"
                                                >
                                                    <td className="px-3 py-2">
                                                        <div className="text-[11px] text-slate-800 dark:text-slate-100">
                                                            {item.name}
                                                            {item.isCustom && " (custom)"}
                                                        </div>
                                                    </td>
                                                    <td className="px-3 py-2">
                                                        <input
                                                            type="date"
                                                            className="w-full rounded border px-2 py-1 text-[11px] border-[#E2D7C8] focus:border-[#177E89] focus:outline-none dark:border-[#452103] dark:bg-[#141B41] dark:text-slate-50"
                                                            value={scheduledDates[item.id] || ""}
                                                            onChange={(e) =>
                                                                handleDateChange(item.id, e.target.value)
                                                            }
                                                        />
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>

                                <div className="flex justify-between pt-2">
                                    <button
                                        type="button"
                                        onClick={goBackToStep1}
                                        className="rounded-full px-3 py-1 text-[11px] border border-[#E2D7C8] text-[#141B41] bg-white hover:bg-[#FDFBF7] dark:border-[#452103] dark:bg-[#141B41] dark:text-slate-100 dark:hover:bg-[#141B41]/80"
                                    >
                                        ← Back
                                    </button>
                                    <div className="flex gap-2">
                                        <button
                                            type="button"
                                            onClick={closeAddModal}
                                            className="rounded-full px-3 py-1 text-[11px] border border-[#E2D7C8] text-[#141B41] bg-white hover:bg-[#FDFBF7] dark:border-[#452103] dark:bg-[#141B41] dark:text-slate-100 dark:hover:bg-[#141B41]/80"
                                            disabled={activitySubmitting}
                                        >
                                            Cancel
                                        </button>
                                        <button
                                            type="submit"
                                            disabled={activitySubmitting}
                                            className="rounded-full px-3 py-1 text-[11px] font-medium bg-[#177E89] text-white hover:bg-[#145c65] disabled:opacity-50 disabled:cursor-not-allowed dark:bg-[#177E89] dark:text-white"
                                        >
                                            {activitySubmitting ? "Saving…" : "Save"}
                                        </button>
                                    </div>
                                </div>
                            </form>
                        )}
                    </div>
                </div>
            )}

            {/* 🔹 Assign Dialog - 2 Tabs: Activity & Roles */}
            {/* 🆕 Updated Assign Dialog with Team Management (first tab) */}
            {showAssignDialog && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4">
                    <div className="w-full max-w-2xl rounded-2xl bg-white p-6 shadow-xl dark:bg-[#141B41] border border-[#E2D7C8] dark:border-[#452103] max-h-[85vh] overflow-y-auto">
                        <div className="flex items-center justify-between mb-4">
                            <h3 className="text-lg font-semibold text-[#141B41] dark:text-slate-50">
                                Assign
                            </h3>
                            <button
                                type="button"
                                onClick={closeAssignDialog}
                                className="text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
                            >
                                ✕
                            </button>
                        </div>

                        {/* Tab Buttons */}
                        <div className="flex gap-2 mb-6 border-b border-[#E2D7C8] dark:border-[#452103]">
                            <button
                                type="button"
                                onClick={() => setAssignTab("ROLE")}
                                className={`
                        px-4 py-2 text-sm font-medium border-b-2 transition-colors
                        ${assignTab === "ROLE"
                                        ? "border-[#177E89] text-[#177E89] dark:border-[#FFC857] dark:text-[#FFC857]"
                                        : "border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                                    }
                    `}
                            >
                                Team Management
                            </button>
                            <button
                                type="button"
                                onClick={() => setAssignTab("ACTIVITY")}
                                className={`
                        px-4 py-2 text-sm font-medium border-b-2 transition-colors
                        ${assignTab === "ACTIVITY"
                                        ? "border-[#177E89] text-[#177E89] dark:border-[#FFC857] dark:text-[#FFC857]"
                                        : "border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                                    }
                    `}
                            >
                                Activity Assignment
                            </button>
                        </div>

                        {/* TEAM MANAGEMENT TAB - Manage member roles + Invite (Now first tab!) */}
                        {assignTab === "ROLE" && (
                            <>
                                <div className="flex items-center justify-between mb-4">
                                    <p className="text-sm text-slate-600 dark:text-slate-300">
                                        Manage team member roles and invite new members
                                    </p>

                                    <button
                                        type="button"
                                        onClick={handleGenerateInvite}
                                        className="
                                rounded-full px-4 py-2 text-xs font-medium
                                bg-[#177E89] text-white hover:bg-[#145c65]
                                inline-flex items-center gap-1.5
                            "
                                    >
                                        <UserPlus size={14} />
                                        Invite
                                    </button>
                                </div>

                                {!canChangeRoles ? (
                                    <div className="text-center py-8">
                                        <p className="text-sm text-slate-600 dark:text-slate-400">
                                            Only the project owner can change roles.
                                        </p>
                                    </div>
                                ) : (
                                    <div className="space-y-3">
                                        {members.map((m) => {
                                            const isSaving = savingMemberId === m.membership_id;

                                            return (
                                                <div
                                                    key={m.membership_id}
                                                    className="flex items-center justify-between p-4 border border-[#E2D7C8] rounded-xl dark:border-[#452103] bg-white dark:bg-[#141B41]"
                                                >
                                                    <div className="flex-1 min-w-0">
                                                        <p className="font-medium text-sm text-[#141B41] dark:text-slate-50">
                                                            {m.full_name || m.email || "Unknown"}
                                                        </p>
                                                        <p className="text-xs text-slate-500 dark:text-slate-400">
                                                            {m.email}
                                                        </p>
                                                    </div>

                                                    <select
                                                        value={m.key || ""}
                                                        onChange={(e) => handleChangeMemberRole(m, e.target.value as ProjectRoleKey)}
                                                        disabled={isSaving}
                                                        className="rounded-lg border border-[#E2D7C8] px-3 py-2 text-sm dark:border-[#452103] dark:bg-[#141B41] dark:text-slate-50 disabled:opacity-50 min-w-[140px]"
                                                    >
                                                        <option value="PROJECT_OWNER">Owner</option>
                                                        <option value="PROJECT_CO_OWNER">Co-Owner</option>
                                                        <option value="PROJECT_TEAM_MEMBER">Member</option>
                                                    </select>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}

                                {canChangeRoles && (
                                    <p className="mt-4 text-xs text-slate-500 dark:text-slate-400 italic">
                                        Only the project owner can change roles.
                                    </p>
                                )}

                                <div className="flex justify-end mt-6">
                                    <button
                                        type="button"
                                        onClick={closeAssignDialog}
                                        className="rounded-full px-4 py-2 bg-[#177E89] text-white hover:bg-[#145c65] dark:bg-[#177E89] dark:text-white dark:hover:bg-[#145c65]"
                                    >
                                        Done
                                    </button>
                                </div>
                            </>
                        )}

                        {/* ACTIVITY ASSIGNMENT TAB - Assign members to activities */}
                        {assignTab === "ACTIVITY" && (
                            <>
                                <p className="text-sm text-slate-600 dark:text-slate-300 mb-4">
                                    Assign team members to scheduled activities
                                </p>

                                {(() => {
                                    const unassignedActivities = activities.filter(a => !getAssignedMember(a));

                                    if (unassignedActivities.length === 0) {
                                        return (
                                            <div className="text-center py-8">
                                                <p className="text-sm text-slate-600 dark:text-slate-400">
                                                    All scheduled activities are already assigned.
                                                </p>
                                            </div>
                                        );
                                    }

                                    return (
                                        <div className="space-y-3">
                                            {unassignedActivities.map((activity) => (
                                                <div
                                                    key={activity.id}
                                                    className="flex items-center justify-between p-4 border border-[#E2D7C8] rounded-xl dark:border-[#452103] bg-white dark:bg-[#141B41]"
                                                >
                                                    <div className="flex-1 min-w-0">
                                                        <p className="font-medium text-sm text-[#141B41] dark:text-slate-50 mb-1">
                                                            {activity.title}
                                                        </p>
                                                        <p className="text-xs text-slate-600 dark:text-slate-400">
                                                            Scheduled: <span className="text-[#FC814A] dark:text-[#FC814A] font-medium">
                                                                {activity.scheduled_date
                                                                    ? new Date(activity.scheduled_date).toLocaleDateString()
                                                                    : "No date set"}
                                                            </span>
                                                        </p>
                                                    </div>

                                                    <div className="flex items-center gap-3 ml-4">
                                                        <select
                                                            value={pendingActivityAssignments[activity.id] || ""}
                                                            onChange={(e) => {
                                                                const memberId = e.target.value ? Number(e.target.value) : null;
                                                                setPendingActivityAssignments(prev => ({
                                                                    ...prev,
                                                                    [activity.id]: memberId
                                                                }));
                                                            }}
                                                            className="rounded-lg border border-[#E2D7C8] px-3 py-1.5 text-sm dark:border-[#452103] dark:bg-[#141B41] dark:text-slate-50"
                                                        >
                                                            <option value="">Select member...</option>
                                                            {members.map((m) => (
                                                                <option key={m.membership_id} value={m.membership_id}>
                                                                    {m.full_name || m.email}
                                                                </option>
                                                            ))}
                                                        </select>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    );
                                })()}

                                <div className="flex justify-end mt-6">
                                    <button
                                        type="button"
                                        onClick={handleAssignActivitiesOnDone}
                                        disabled={assignSubmitting}
                                        className="
                                rounded-full px-4 py-2
                                bg-[#177E89] text-white hover:bg-[#145c65]
                                disabled:opacity-50 disabled:cursor-not-allowed
                            "
                                    >
                                        {assignSubmitting ? "Assigning..." : "Done"}
                                    </button>
                                </div>
                            </>
                        )}
                    </div>
                </div>
            )}
            {showInviteDialog && inviteLink && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4">
                    <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl dark:bg-[#141B41] border border-[#E2D7C8] dark:border-[#452103]">
                        <div className="flex items-center justify-between mb-4">
                            <h3 className="text-lg font-semibold text-[#141B41] dark:text-slate-50">
                                Team Invite
                            </h3>
                            <button
                                type="button"
                                onClick={() => setShowInviteDialog(false)}
                                className="text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
                            >
                                ✕
                            </button>
                        </div>

                        <p className="text-sm text-slate-600 dark:text-slate-400 mb-4">
                            Share this link or QR code with team members to invite them to the project.
                        </p>

                        {/* QR Code */}
                        <div className="flex justify-center mb-4">
                            <img
                                src={generateQRCode(inviteLink)}
                                alt="Invite QR Code"
                                className="w-48 h-48 border border-[#E2D7C8] dark:border-[#452103] rounded-lg"
                            />
                        </div>

                        {/* Link with Copy Button */}
                        <div className="flex items-center gap-2 p-3 bg-slate-50 dark:bg-[#141B41]/60 rounded-lg mb-4">
                            <p className="text-xs font-mono break-all text-[#141B41] dark:text-slate-200 flex-1">
                                {inviteLink}
                            </p>
                            <button
                                type="button"
                                onClick={handleCopyInvite}
                                className="
                        shrink-0 rounded-full px-3 py-1.5 text-xs font-medium
                        bg-[#177E89] text-white hover:bg-[#145c65]
                    "
                            >
                                {inviteCopied ? "✓ Copied!" : "Copy"}
                            </button>
                        </div>

                        <div className="flex justify-end">
                            <button
                                type="button"
                                onClick={() => setShowInviteDialog(false)}
                                className="rounded-full px-4 py-2 border border-[#E2D7C8] text-[#141B41] hover:bg-slate-50 dark:border-[#452103] dark:text-slate-100 dark:hover:bg-[#141B41]/80"
                            >
                                Close
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* 🆕 Approvals Dialog - Shows pending completions */}
            {showApprovalsDialog && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4">
                    <div className="w-full max-w-3xl rounded-2xl bg-white p-6 shadow-xl dark:bg-[#141B41] border border-[#E2D7C8] dark:border-[#452103] max-h-[85vh] overflow-y-auto">
                        <div className="flex items-center justify-between mb-4">
                            <div>
                                <h3 className="text-lg font-semibold text-[#141B41] dark:text-slate-50">
                                    Pending Approvals
                                </h3>
                                <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1">
                                    Team members waiting for your completion review
                                </p>
                            </div>

                            <button
                                type="button"
                                onClick={() => setShowApprovalsDialog(false)}
                                className="text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
                            >
                                ✕
                            </button>
                        </div>

                        {pendingCompletionsLoading ? (
                            <div className="flex items-center justify-center py-12">
                                <p className="text-sm text-slate-600 dark:text-slate-400">
                                    Loading pending approvals…
                                </p>
                            </div>
                        ) : pendingCompletions.length === 0 ? (
                            <div className="flex flex-col items-center justify-center py-12">
                                <div className="flex items-center justify-center w-16 h-16 rounded-full bg-slate-100 dark:bg-slate-800 mb-4">
                                    <span className="text-3xl">✓</span>
                                </div>
                                <p className="text-sm text-slate-600 dark:text-slate-400">
                                    No pending completion requests at this time.
                                </p>
                            </div>
                        ) : (
                            <div className="space-y-3">
                                {pendingCompletions.map((completion) => {
                                    const activity = activities.find(a => a.id === completion.activity_schedule_id);
                                    const member = getAssignedMember(activity);

                                    return (
                                        <div
                                            key={completion.id}
                                            className="
                                    flex items-start justify-between p-4
                                    border border-amber-300 bg-amber-50 rounded-xl
                                    dark:border-amber-700/40 dark:bg-amber-900/20
                                "
                                        >
                                            <div className="flex-1 min-w-0">
                                                <p className="font-semibold text-[#141B41] dark:text-slate-50 mb-1">
                                                    {activity?.title || "Activity"}
                                                </p>
                                                <div className="space-y-1 text-xs">
                                                    <p className="text-slate-600 dark:text-slate-400">
                                                        <span className="font-medium">Submitted by:</span>{" "}
                                                        {member?.full_name || member?.email || "Team Member"}
                                                    </p>
                                                    <p className="text-slate-600 dark:text-slate-400">
                                                        <span className="font-medium">Completed on:</span>{" "}
                                                        <span className="text-[#FC814A] dark:text-[#FC814A] font-medium">
                                                            {new Date(completion.submitted_actual_end_date).toLocaleDateString()}
                                                        </span>
                                                    </p>
                                                    <p className="text-slate-500 dark:text-slate-400">
                                                        <span className="font-medium">Submitted:</span>{" "}
                                                        {new Date(completion.submitted_at).toLocaleString()}
                                                    </p>
                                                </div>
                                            </div>

                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setSelectedActivity(activity || null);
                                                    setPendingCompletion(completion);
                                                    setShowApprovalsDialog(false);
                                                    setShowReviewDialog(true);
                                                }}
                                                className="
                                        ml-4 shrink-0
                                        rounded-full px-4 py-2 text-xs font-semibold
                                        bg-amber-600 text-white hover:bg-amber-700
                                        dark:bg-amber-600 dark:text-white dark:hover:bg-amber-700
                                    "
                                            >
                                                Review
                                            </button>
                                        </div>
                                    );
                                })}
                            </div>
                        )}

                        <div className="flex justify-end mt-6">
                            <button
                                type="button"
                                onClick={() => setShowApprovalsDialog(false)}
                                className="
                        rounded-full px-4 py-2
                        bg-[#177E89] text-white hover:bg-[#145c65]
                        dark:bg-[#177E89] dark:text-white dark:hover:bg-[#145c65]
                    "
                            >
                                Close
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* 🔹 Activity Invite Modal */}
            {showActivityInviteModal && activityInviteActivity && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4">
                    <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl dark:bg-[#141B41] border border-[#E2D7C8] dark:border-[#452103]">
                        <div className="flex items-center justify-between mb-4">
                            <h3 className="text-lg font-semibold text-[#141B41] dark:text-slate-50">
                                Invite Contractor to "{activityInviteActivity.title}"
                            </h3>
                            <button
                                type="button"
                                onClick={closeActivityInviteModal}
                                className="text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
                            >
                                ✕
                            </button>
                        </div>

                        <p className="text-sm text-slate-600 dark:text-slate-400 mb-4">
                            Share this link with a contractor. They'll be able to register and join this specific activity.
                        </p>

                        <div className="p-3 bg-slate-50 dark:bg-[#141B41]/60 rounded-lg mb-4">
                            <p className="text-xs font-mono break-all text-[#141B41] dark:text-slate-200">{activityInviteLink}</p>
                        </div>

                        <div className="flex gap-2">
                            <button
                                type="button"
                                onClick={closeActivityInviteModal}
                                className="flex-1 rounded-full px-4 py-2 border border-[#E2D7C8] text-[#141B41] hover:bg-slate-50 dark:border-[#452103] dark:text-slate-100 dark:hover:bg-[#141B41]/80"
                            >
                                Close
                            </button>
                            <button
                                type="button"
                                onClick={handleCopyInvite}
                                className="flex-1 rounded-full px-4 py-2 bg-[#177E89] text-white hover:bg-[#145c65]"
                            >
                                {activityInviteCopied ? "✓ Copied!" : "Copy Link"}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* 🔹 Project Settings Modal */}
            {isEditingProject && canManageTeam && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4">
                    <div className="w-full max-w-2xl rounded-2xl bg-white p-6 shadow-xl dark:bg-[#141B41] max-h-[90vh] overflow-y-auto border border-[#E2D7C8] dark:border-[#452103]">
                        <div className="flex items-center justify-between mb-4">
                            <h3 className="text-lg font-semibold text-[#141B41] dark:text-slate-50">
                                Edit Project Settings
                            </h3>
                            <button
                                type="button"
                                onClick={handleCloseProjectSettings}
                                className="text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
                            >
                                ✕
                            </button>
                        </div>

                        {projectEditError && (
                            <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg dark:bg-red-900/20 dark:border-red-700/40">
                                <p className="text-sm text-red-600 dark:text-red-400">{projectEditError}</p>
                            </div>
                        )}

                        <form onSubmit={handleProjectUpdateSubmit} className="space-y-4">
                            <div>
                                <label className="text-xs font-semibold mb-1 block text-[#141B41] dark:text-slate-50">
                                    Project Name
                                </label>
                                <input
                                    type="text"
                                    value={editName}
                                    onChange={(e) => setEditName(e.target.value)}
                                    className="w-full rounded-lg border border-[#E2D7C8] px-3 py-2 text-sm dark:border-[#452103] dark:bg-[#141B41] dark:text-slate-50"
                                />
                            </div>

                            <div>
                                <label className="text-xs font-semibold mb-1 block text-[#141B41] dark:text-slate-50">
                                    Description
                                </label>
                                <textarea
                                    value={editDescription}
                                    onChange={(e) => setEditDescription(e.target.value)}
                                    rows={3}
                                    className="w-full rounded-lg border border-[#E2D7C8] px-3 py-2 text-sm dark:border-[#452103] dark:bg-[#141B41] dark:text-slate-50"
                                />
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="text-xs font-semibold mb-1 block text-[#141B41] dark:text-slate-50">
                                        Address Line 1
                                    </label>
                                    <input
                                        type="text"
                                        value={editAddress1}
                                        onChange={(e) => setEditAddress1(e.target.value)}
                                        className="w-full rounded-lg border border-[#E2D7C8] px-3 py-2 text-sm dark:border-[#452103] dark:bg-[#141B41] dark:text-slate-50"
                                    />
                                </div>

                                <div>
                                    <label className="text-xs font-semibold mb-1 block text-[#141B41] dark:text-slate-50">
                                        Address Line 2
                                    </label>
                                    <input
                                        type="text"
                                        value={editAddress2}
                                        onChange={(e) => setEditAddress2(e.target.value)}
                                        className="w-full rounded-lg border border-[#E2D7C8] px-3 py-2 text-sm dark:border-[#452103] dark:bg-[#141B41] dark:text-slate-50"
                                    />
                                </div>

                                <div>
                                    <label className="text-xs font-semibold mb-1 block text-[#141B41] dark:text-slate-50">
                                        City
                                    </label>
                                    <input
                                        type="text"
                                        value={editCity}
                                        onChange={(e) => setEditCity(e.target.value)}
                                        className="w-full rounded-lg border border-[#E2D7C8] px-3 py-2 text-sm dark:border-[#452103] dark:bg-[#141B41] dark:text-slate-50"
                                    />
                                </div>

                                <div>
                                    <label className="text-xs font-semibold mb-1 block text-[#141B41] dark:text-slate-50">
                                        State
                                    </label>
                                    <input
                                        type="text"
                                        value={editState}
                                        onChange={(e) => setEditState(e.target.value)}
                                        className="w-full rounded-lg border border-[#E2D7C8] px-3 py-2 text-sm dark:border-[#452103] dark:bg-[#141B41] dark:text-slate-50"
                                    />
                                </div>

                                <div>
                                    <label className="text-xs font-semibold mb-1 block text-[#141B41] dark:text-slate-50">
                                        Postal Code
                                    </label>
                                    <input
                                        type="text"
                                        value={editPostalCode}
                                        onChange={(e) => setEditPostalCode(e.target.value)}
                                        className="w-full rounded-lg border border-[#E2D7C8] px-3 py-2 text-sm dark:border-[#452103] dark:bg-[#141B41] dark:text-slate-50"
                                    />
                                </div>

                                {/* 🆕 Target Start Date */}
                                <div>
                                    <label className="text-xs font-semibold mb-1 block text-[#141B41] dark:text-slate-50">
                                        Target Start Date
                                    </label>
                                    <input
                                        type="date"
                                        value={editStartDate}
                                        onChange={(e) => setEditStartDate(e.target.value)}
                                        className="w-full rounded-lg border border-[#E2D7C8] px-3 py-2 text-sm dark:border-[#452103] dark:bg-[#141B41] dark:text-slate-50"
                                    />
                                </div>

                                <div>
                                    <label className="text-xs font-semibold mb-1 block text-[#141B41] dark:text-slate-50">
                                        End Date
                                    </label>
                                    <input
                                        type="date"
                                        value={editEndDate}
                                        onChange={(e) => setEditEndDate(e.target.value)}
                                        className="w-full rounded-lg border border-[#E2D7C8] px-3 py-2 text-sm dark:border-[#452103] dark:bg-[#141B41] dark:text-slate-50"
                                    />
                                </div>
                            </div>

                            {/* Action buttons */}
                            <div className="flex gap-2 mt-6">
                                <button
                                    type="button"
                                    onClick={handleCloseProjectSettings}
                                    disabled={projectSaving}
                                    className="flex-1 rounded-full px-4 py-2 border border-[#E2D7C8] text-[#141B41] hover:bg-slate-50 dark:border-[#452103] dark:text-slate-100 dark:hover:bg-[#141B41]/80 disabled:opacity-50"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={projectSaving}
                                    className="flex-1 rounded-full px-4 py-2 bg-[#177E89] text-white hover:bg-[#145c65] disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    {projectSaving ? "Saving..." : "Save"}
                                </button>
                            </div>
                            {/* Archive/Restore - is_active check */}
                            <div className="pt-4 mt-4 border-t border-[#E2D7C8] dark:border-[#452103]">
                                <div className="flex justify-center">
                                    {project?.is_active === false ? (
                                        <button type="button" onClick={handleRestoreProject} disabled={projectSaving} className="flex-1 max-w-[50%] rounded-full px-4 py-2 bg-emerald-500 text-white hover:bg-emerald-600 disabled:opacity-50 disabled:cursor-not-allowed">
                                            Restore Project
                                        </button>
                                    ) : (
                                        <button type="button" onClick={handleArchiveProject} disabled={projectSaving} className="flex-1 max-w-[50%] rounded-full px-4 py-2 bg-[#FFC857] text-[#141B41] hover:bg-[#E6B84A] disabled:opacity-50 disabled:cursor-not-allowed">
                                            Archive Project
                                        </button>
                                    )}
                                </div>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* 🆕 Completion & Rating Dialogs */}
            <CompletionSubmitDialog
                isOpen={showCompletionDialog}
                onClose={() => {
                    setShowCompletionDialog(false);
                    setSelectedActivity(null);
                }}
                onSubmit={handleSubmitCompletion}
                activityName={selectedActivity?.title || ""}
                scheduledEndDate={completionPrefillDate || selectedActivity?.scheduled_date || null}
            />

            {pendingCompletion && (
                <CompletionReviewDialog
                    isOpen={showReviewDialog}
                    onClose={() => {
                        setShowReviewDialog(false);
                        setSelectedActivity(null);
                        setPendingCompletion(null);
                    }}
                    onApprove={handleApproveCompletion}
                    onDecline={handleDeclineCompletion}
                    completion={{
                        activity_name: selectedActivity?.title || "",
                        member_name: getAssignedMember(selectedActivity!)?.full_name || "Team Member",
                        submitted_actual_end_date: pendingCompletion.submitted_actual_end_date,
                        submitted_at: pendingCompletion.submitted_at,
                    }}
                />
            )}

            <MemberRatingDialog
                isOpen={showRatingDialog}
                onClose={() => {
                    setShowRatingDialog(false);
                    setSelectedActivity(null);
                }}
                onSubmit={handleSubmitRating}
                memberName={getAssignedMember(selectedActivity!)?.full_name || "Team Member"}
                activityName={selectedActivity?.title || ""}
            />
        </>
    );
}