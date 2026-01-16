// app/dashboard/page.tsx
"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { gsap } from "gsap";
import { Bell, Clock } from "lucide-react";
import { ProjectWeatherBadge } from "@/components/project-weather-badge";
import {
    fetchMyProjects,
    getToken,
    getPendingCompletions,
    type ProjectSummary,
    type ActivityCompletion,
} from "@/app/lib/apiClient";
import { API_BASE_URL } from "@/app/lib/config";
import { projectShutdown } from "next/dist/build/swc/generated-native";


type Role =
    | "ProjectManager"
    | "SiteSupervisor"
    | "CrewMember"
    | "TradePartner"
    | "Vendor";

type Permissions = {
    canCreateProject: boolean;
    canJoinProject: boolean;
    canViewAllProjects: boolean;
};

type CurrentUser = {
    name: string;
    role: Role;
    permissions: Permissions;
};

// Extend ProjectSummary with date fields we'll wire from backend
type ProjectWithDates = ProjectSummary & {
    start_date?: string | null;
    end_date?: string | null;
    completion_date?: string | null;
    scheduled_date?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    is_owner?: boolean;

    project_type?: string | null;
    type?: string | null;
};

type MeResponse = {
    id: string;
    full_name?: string | null;
    name?: string | null;
    email?: string | null;
    avatar_url?: string | null;
};

export type TeamActivityItem = {
    id: string;
    member_initials: string | null;
    member_name: string | null;
    message: string;
    project_name: string;
    status: string;
    minutes_ago: number;
    accent_color: string; // "#177E89"
};


interface PendingCompletionWithDetails extends ActivityCompletion {
    project_id?: string;
    activity_name?: string;
    member_name?: string;
    project_name?: string;
}

// 🔧 TEMP: hard-coded user until wired to real auth / API for roles/permissions
const mockCurrentUser: CurrentUser = {
    name: "User",
    role: "ProjectManager",
    permissions: {
        canCreateProject: true,
        canJoinProject: true,
        canViewAllProjects: true,
    },
};

function statusToColor(status: unknown) {
    const key = String(status ?? "").toUpperCase();

    switch (key) {
        case "PLANNED":
            return "#452103"; // Dark Walnut
        case "SCHEDULED":
            return "#141B41"; // Space Indigo
        case "IN_PROGRESS":
            return "#177E89"; // Teal
        case "COMPLETED":
            return "#FFC857"; // Golden Pollen
        case "BLOCKED":
            return "#FC814A"; // Coral Glow
        case "CANCELLED":
            return "#EF4444"; // Red
        default:
            return "#64748B"; // Slate fallback
    }
}


// Helper for status chip styling
// Helper for status chip styling - SMART VERSION
function getStatusChip(
    status?: string,
    completionPct?: number | null,
    daysRemaining?: number | null
) {
    const s = status?.toLowerCase() ?? "";

    // DELAYED - Check for blocking issues first
    if (s.includes("paused") || s.includes("hold") || s.includes("blocked") ||
        s.includes("delayed") || s.includes("permit") || s.includes("issue")) {
        return {
            label: "Delayed",
            className:
                "bg-orange-100 text-orange-700 border border-orange-300 dark:bg-orange-300/15 dark:text-orange-200 dark:border-orange-400/50",
        };
    }

    // Calculate status based on metrics if we have the data
    if (completionPct !== null && completionPct !== undefined &&
        daysRemaining !== null && daysRemaining !== undefined) {

        // PAST DUE - No days remaining and not 100% complete
        if (daysRemaining <= 0 && completionPct < 100) {
            return {
                label: "Past Due",
                className:
                    "bg-red-100 text-red-900 border border-red-300 dark:bg-red-300/15 dark:text-red-200 dark:border-red-400/50",
            };
        }

        // BEHIND - Under 50% progress with over 50% time remaining
        // Calculate time used percentage
        // We need total days for this calculation, but we can infer from remaining
        // If days remaining > 0, we can check if progress is lagging
        if (completionPct < 50 && daysRemaining > 0) {
            // If progress is significantly behind where it should be
            // This is a simplified check - you might want to calculate based on total project duration
            return {
                label: "Behind",
                className:
                    "bg-yellow-100 text-yellow-700 border border-yellow-300 dark:bg-yellow-300/15 dark:text-yellow-200 dark:border-yellow-400/50",
            };
        }
    }

    // Check for "at risk" in status string
    if (s.includes("risk")) {
        return {
            label: "At Risk",
            className:
                "bg-[#FC814A]/10 text-[#FC814A] border border-[#FC814A]/40 dark:bg-[#FC814A]/15 dark:text-[#FFC857] dark:border-[#FFC857]/40",
        };
    }

    // DEFAULT - On Track
    return {
        label: "On Track",
        className:
            "bg-emerald-100 text-emerald-700 border border-emerald-300 dark:bg-emerald-300/15 dark:text-emerald-200 dark:border-emerald-400/50",
    };
}

// ---------- DATE + METRIC HELPERS ----------

function parseISODate(value?: string | null): Date | null {
    if (!value) return null;
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
}

function formatYMD(date: Date): string {
    return date.toISOString().slice(0, 10);
}

function daysBetween(start: Date, end: Date): number {
    const diffMs = end.getTime() - start.getTime();
    return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}

// JS version of your on_time_score() formula
function onTimeScore(start: Date, end: Date, completion: Date): number {
    const rawDaysLate = daysBetween(end, completion);
    const daysLate = Math.max(rawDaysLate, 0);

    const scheduledDuration = daysBetween(start, end);
    if (scheduledDuration <= 0) return 100.0;

    const overrunPercent = daysLate / scheduledDuration;
    const score = 100 - overrunPercent * 100;

    return Math.max(score, 0);
}

function clamp01(n: number) {
    return Math.max(0, Math.min(1, n));
}

function daysRemaining(start: Date | null, end: Date | null, now = new Date()): number | null {
    if (!start || !end) return null;
    const remaining = daysBetween(now, end);
    return Math.max(remaining, 0);
}

// Fills UP as time runs OUT.
// 0% at project start, 100% at/after end date.
function timelineFillPct(start: Date | null, end: Date | null, now = new Date()): number | null {
    if (!start || !end) return null;

    const totalDays = Math.max(daysBetween(start, end), 1);
    const remainingDays = Math.max(daysBetween(now, end), 0);

    const usedPct = (1 - remainingDays / totalDays) * 100;
    return Math.round(clamp01(usedPct / 100) * 100);
}

// Completion % from backend field: "project-completion-pct"
function getCompletionPct(p: ProjectWithDates): number | null {
    const raw = (p as any).completion_percentage;
    if (raw === null || raw === undefined) return null;
    const n = typeof raw === "number" ? raw : Number(raw);
    if (Number.isNaN(n)) return null;
    return Math.max(0, Math.min(100, Math.round(n))); // Clamp to 0-100
}

// Calendar helpers
function getDaysInMonth(year: number, monthIndex: number): number {
    return new Date(year, monthIndex + 1, 0).getDate();
}

function normalizeHex(color?: string | null, fallback = "#141B41") {
    if (!color) return fallback;
    const c = color.trim();
    if (c.startsWith("#")) return c;
    // if API returns "177E89" -> "#177E89"
    if (/^[0-9a-fA-F]{6}$/.test(c)) return `#${c}`;
    return fallback;
}

function hexToRgba(hex: string, alpha: number) {
    const h = hex.replace("#", "");
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}


const PROJECT_COLORS = ["#177E89", "#FFC857", "#FC814A", "#141B41", "#452103"];

export default function DashboardPage() {
    const baseUser = mockCurrentUser;
    const { permissions } = baseUser;
    const isPM = baseUser.role === "ProjectManager";
    const router = useRouter();
    const apiBase = API_BASE_URL;

    const [userName, setUserName] = useState<string>(baseUser.name);
    const [projects, setProjects] = useState<ProjectWithDates[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [teamActivity, setTeamActivity] = useState<TeamActivityItem[]>([]);
    const [currentMonth, setCurrentMonth] = useState<Date>(new Date());

    // 🆕 NEW: Pending completions state
    const [pendingCompletions, setPendingCompletions] = useState<PendingCompletionWithDetails[]>([]);
    const [loadingCompletions, setLoadingCompletions] = useState(false);

    // ---------------- GSAP refs ----------------
    const mainCardRefs = useRef<HTMLDivElement[]>([]);
    const projectCardRefs = useRef<HTMLDivElement[]>([]);
    const rightRailRef = useRef<HTMLElement | null>(null);

    const addMainCardRef = (el: HTMLDivElement | null) => {
        if (!el) return;
        if (!mainCardRefs.current.includes(el)) mainCardRefs.current.push(el);
    };

    const addProjectCardRef = (el: HTMLDivElement | null) => {
        if (!el) return;
        if (!projectCardRefs.current.includes(el)) projectCardRefs.current.push(el);
    };

    const getProjectKey = (p: ProjectWithDates, fallback: string | number) =>
        ((p as any).project_id ?? (p as any).id ?? fallback) as string | number;

    // Load current user for greeting (wire to real auth)
    useEffect(() => {
        let cancelled = false;

        async function loadUser() {
            try {
                const apiBase = API_BASE_URL;
                const token = getToken();
                if (!token) return;

                const res = await fetch(`${apiBase}/api/auth/me`, {
                    headers: { Authorization: `Bearer ${token}` },
                });

                if (!res.ok) return;

                const data: MeResponse = await res.json();
                if (cancelled) return;

                const raw =
                    data.full_name || data.name || data.email || baseUser.name;
                const first = raw.split(" ")[0] || raw;
                setUserName(first);
            } catch {
                // keep mock user name if this fails
            }
        }

        loadUser();
        return () => {
            cancelled = true;
        };
    }, [baseUser.name]);

    // 🔌 Load real projects for the current user
    useEffect(() => {
        const token = getToken();
        if (!token) {
            router.push("/login");
            return;
        }

        let cancelled = false;

        async function load() {
            try {
                setLoading(true);
                setError(null);
                const data = await fetchMyProjects();
                if (cancelled) return;
                setProjects(data as ProjectWithDates[]);
            } catch (err: any) {
                console.error("[Dashboard] failed to load projects", err);
                if (cancelled) return;
                setError("Failed to load your projects.");
            } finally {
                if (!cancelled) setLoading(false);
            }
        }

        load();

        return () => {
            cancelled = true;
        };
    }, [router]);

    // 🆕 NEW: Load pending completions for owned projects
    useEffect(() => {
        if (projects.length === 0) return;

        // Filter to only owned projects
        const ownedProjects = projects.filter((p) => p.is_owner === true);

        if (ownedProjects.length === 0) return;

        let cancelled = false;

        async function loadPendingCompletions() {
            try {
                setLoadingCompletions(true);
                const allPending: PendingCompletionWithDetails[] = [];

                for (const project of ownedProjects) {
                    try {
                        const projectId = (project as any).project_id ?? (project as any).id;
                        if (!projectId) continue;

                        const pending = await getPendingCompletions(String(projectId));

                        // Add project context to each completion
                        const withContext = pending.map((p) => ({
                            ...p,
                            project_name: project.project_name,
                        }));

                        allPending.push(...withContext);
                    } catch (err) {
                        // Silently fail for individual projects
                        console.error(
                            `Failed to load completions for project ${(project as any).project_id}`,
                            err
                        );
                    }
                }

                if (cancelled) return;
                setPendingCompletions(allPending);
            } catch (err) {
                console.error("Failed to load pending completions", err);
            } finally {
                if (!cancelled) setLoadingCompletions(false);
            }
        }

        loadPendingCompletions();

        return () => {
            cancelled = true;
        };
    }, [projects]);

    // 🧵 Team activity
    useEffect(() => {
        const token = getToken();
        if (!token) return;

        let cancelled = false;

        async function loadActivity() {
            try {
                const apiBase = API_BASE_URL;
                const res = await fetch(`${apiBase}/api/activity/recent`, {
                    headers: { Authorization: `Bearer ${token}` },
                });
                if (!res.ok) {
                    const text = await res.text();
                    console.error("[Dashboard] /api/activity/recent failed", res.status, text);
                    return;
                }

                const data = await res.json();
                if (cancelled) return;

                setTeamActivity(data as TeamActivityItem[]);
            } catch (err) {
                console.error("[Dashboard] failed to load team activity", err);
            }
        }

        loadActivity();

        return () => {
            cancelled = true;
        };
    }, []);

    // Map project_id -> color (stable)
    const projectColorMap = useMemo(() => {
        const map = new Map<string | number, string>();
        projects.forEach((p, idx) => {
            const key = getProjectKey(p, idx);
            map.set(key, PROJECT_COLORS[idx % PROJECT_COLORS.length]);
        });
        return map;
    }, [projects]);

    // On-time completion scores per project
    const onTimeChartData = projects
        .map((p, idx) => {
            const start = parseISODate(p.start_date ?? null);
            const end = parseISODate(p.end_date ?? null);
            const completion =
                parseISODate(p.completion_date ?? null) ??
                parseISODate(p.end_date ?? null);

            if (!start || !end || !completion) return null;

            const score = onTimeScore(start, end, completion);
            const key = getProjectKey(p, idx);

            return {
                key,
                name: p.project_name ?? `Project ${idx + 1}`,
                score: Number(score.toFixed(2)),
            };
        })
        .filter(Boolean) as { key: string | number; name: string; score: number }[];

    const onTimeAverage =
        onTimeChartData.length > 0
            ? Number(
                (
                    onTimeChartData.reduce((sum, p) => sum + p.score, 0) /
                    onTimeChartData.length
                ).toFixed(2)
            )
            : null;

    // Circular graph should always display; default to 100 when no data
    const effectiveOnTime = onTimeAverage ?? 100;
    const onTimeAngle = (effectiveOnTime / 100) * 360;

    // Active projects
    const activeProjects = projects.filter((p) => {
        const status = (p.status ?? "").toString().toLowerCase();
        if (!status) return true;
        return !status.includes("archived");
    });

    // Calendar monthly view
    const year = currentMonth.getFullYear();
    const monthIndex = currentMonth.getMonth();
    const daysInMonth = getDaysInMonth(year, monthIndex);
    const firstOfMonth = new Date(year, monthIndex, 1);
    const startWeekday = firstOfMonth.getDay(); // 0=Sun
    const todayStr = formatYMD(new Date());

    const calendarDays: {
        date: Date;
        ymd: string;
        projects: ProjectWithDates[];
    }[] = [];

    for (let d = 1; d <= daysInMonth; d++) {
        const date = new Date(year, monthIndex, d);
        const ymd = formatYMD(date);

        const projectsForDay = projects.filter((p) => {
            const scheduled =
                parseISODate(p.scheduled_date ?? null) ??
                parseISODate((p as any).actual_start_date ?? p.start_date ?? null);

            const end = parseISODate((p as any).actual_end_date ?? p.end_date ?? null);

            if (!scheduled || !end) return false;

            const dayYmd = ymd;
            const schedYmd = formatYMD(scheduled);
            const endYmd = formatYMD(end);

            return dayYmd >= schedYmd && dayYmd <= endYmd;
        });

        calendarDays.push({ date, ymd, projects: projectsForDay });
    }

    const blanksBefore = Array.from({ length: startWeekday }, (_, i) => i);

    // Today's activity
    type ActivityType = "Scheduled" | "Start" | "End" | "Completion";
    type ActivityItem = {
        key: string;
        projectKey: string | number;
        projectName: string;
        type: ActivityType;
        dateLabel: string;
    };

    const todayActivities: ActivityItem[] = [];

    projects.forEach((p, idx) => {
        const pKey = getProjectKey(p, idx);
        const name = p.project_name ?? `Project ${idx + 1}`;

        const scheduled = parseISODate(p.scheduled_date ?? null);
        const start = parseISODate(p.start_date ?? null);
        const end = parseISODate(p.end_date ?? null);
        const completion = parseISODate(p.completion_date ?? null);

        if (scheduled && formatYMD(scheduled) === todayStr) {
            todayActivities.push({
                key: `${pKey}-scheduled`,
                projectKey: pKey,
                projectName: name,
                type: "Scheduled",
                dateLabel: scheduled.toLocaleDateString(),
            });
        }
        if (start && formatYMD(start) === todayStr) {
            todayActivities.push({
                key: `${pKey}-start`,
                projectKey: pKey,
                projectName: name,
                type: "Start",
                dateLabel: start.toLocaleDateString(),
            });
        }
        if (end && formatYMD(end) === todayStr) {
            todayActivities.push({
                key: `${pKey}-end`,
                projectKey: pKey,
                projectName: name,
                type: "End",
                dateLabel: end.toLocaleDateString(),
            });
        }
        if (completion && formatYMD(completion) === todayStr) {
            todayActivities.push({
                key: `${pKey}-completion`,
                projectKey: pKey,
                projectName: name,
                type: "Completion",
                dateLabel: completion.toLocaleDateString(),
            });
        }
    });

    const activityOrder: ActivityType[] = ["Scheduled", "Start", "End", "Completion"];
    todayActivities.sort((a, b) => {
        const tDiff =
            activityOrder.indexOf(a.type) - activityOrder.indexOf(b.type);
        if (tDiff !== 0) return tDiff;
        return a.projectName.localeCompare(b.projectName);
    });

    // -------- GSAP: animate cards in (and subtle hover) --------
    useEffect(() => {
        if (loading) return;

        const ctx = gsap.context(() => {
            const main = mainCardRefs.current.filter(Boolean);
            const rail = rightRailRef.current ? [rightRailRef.current] : [];

            gsap.fromTo(
                [...main, ...rail],
                { opacity: 0, y: 10, scale: 0.985 },
                {
                    opacity: 1,
                    y: 0,
                    scale: 1,
                    duration: 0.55,
                    ease: "power2.out",
                    stagger: 0.08,
                }
            );

            const pcs = projectCardRefs.current.filter(Boolean);
            if (pcs.length) {
                gsap.fromTo(
                    pcs,
                    { opacity: 0, y: 8 },
                    {
                        opacity: 1,
                        y: 0,
                        duration: 0.45,
                        ease: "power2.out",
                        stagger: 0.05,
                        delay: 0.12,
                    }
                );
            }
        });

        return () => ctx.revert();
    }, [loading]);

    const handleCardHover = (el: HTMLDivElement | null, entering: boolean) => {
        if (!el) return;
        gsap.to(el, {
            y: entering ? -2 : 0,
            scale: entering ? 1.01 : 1,
            duration: 0.18,
            ease: "power2.out",
        });
    };

    // ---------- RENDER ----------
    return (
        <div className="flex w-full justify-center px-0 sm:px-3 md:px-8 py-4 md:py-8">
            <div className="w-full max-w-6xl grid md:grid-cols-[2fr,1.5fr] gap-6">
                {/* MAIN PANEL */}
                <section
                    className="
                        rounded-2xl sm:rounded-3xl p-3 sm:p-6 shadow-xl flex flex-col gap-4 sm:gap-6
                        border sm:border-2 border-[#E2D7C8] bg-white/95
                        dark:border dark:sm:border-2 dark:border-[#452103] dark:bg-[#141B41]/95
                    "
                >
                    {/* Header row */}
                    <div className="flex items-start justify-between gap-4">
                        <div>
                            <p className="text-[11px] uppercase tracking-[0.22em] text-[#452103] dark:text-[#FFC857]/90 mb-1">
                                Welcome back, {userName}
                            </p>
                            <h2 className="text-lg font-semibold text-[#141B41] dark:text-slate-50">
                                {isPM
                                    ? "Project Manager Dashboard"
                                    : "Your Project Dashboard"}
                            </h2>
                            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                                High-level performance, schedule, and today&apos;s
                                activity across your projects.
                            </p>
                            {error && (
                                <p className="mt-2 text-[11px] text-[#FC814A] dark:text-[#FC814A]">
                                    {error}
                                </p>
                            )}
                        </div>

                        {/* Weather (pollen color) */}
                        <div className="flex flex-col items-end gap-2 text-[#FFC857]">
                            <ProjectWeatherBadge
                                lat={projects[0]?.latitude ?? null}
                                lon={projects[0]?.longitude ?? null}
                            />
                        </div>
                    </div>

                    {/* 🆕 NEW: Pending Completions Widget */}
                    {pendingCompletions.length > 0 && (
                        <div
                            ref={addMainCardRef}
                            className="
                                rounded-2xl p-4 border-2 border-[#FFC857] bg-[#FFF6F0]
                                dark:border-2 dark:border-[#FFC857]/60 dark:bg-[#452103]/30
                                flex flex-col gap-3
                            "
                        >
                            <div className="flex items-center justify-between">
                                <div className="flex items-center gap-3">
                                    <div className="w-10 h-10 rounded-full bg-[#FFC857]/20 dark:bg-[#FFC857]/10 flex items-center justify-center">
                                        <Bell className="w-5 h-5 text-[#FC814A] dark:text-[#FFC857]" />
                                    </div>
                                    <div>
                                        <h3 className="text-xs font-semibold text-[#141B41] dark:text-slate-100">
                                            Pending Reviews
                                        </h3>
                                        <p className="text-[11px] text-slate-600 dark:text-slate-400">
                                            Team members waiting for activity approval
                                        </p>
                                    </div>
                                </div>
                                <div className="px-3 py-1.5 rounded-full bg-[#FC814A]/20 dark:bg-[#FFC857]/20">
                                    <span className="text-sm font-semibold text-[#FC814A] dark:text-[#FFC857]">
                                        {pendingCompletions.length}
                                    </span>
                                </div>
                            </div>

                            {loadingCompletions ? (
                                <div className="text-center py-4">
                                    <p className="text-[11px] text-slate-600 dark:text-slate-400">
                                        Loading pending reviews...
                                    </p>
                                </div>
                            ) : (
                                <div className="space-y-2">
                                    {pendingCompletions.map((completion) => (
                                        <div
                                            key={completion.id}
                                            className="
                                                flex items-center justify-between p-3 rounded-xl
                                                border-2 border-[#E2D7C8] bg-white
                                                hover:bg-[#FDFBF7]
                                                dark:border-2 dark:border-[#452103] dark:bg-[#141B41]
                                                dark:hover:bg-[#1c284f]
                                                transition-colors cursor-pointer
                                            "
                                            onClick={() => {
                                                router.push(`/projects/${completion.project_id}`);
                                            }}
                                        >
                                            <div className="flex-1">
                                                <div className="flex items-center gap-2 mb-1">
                                                    <h4 className="text-xs font-semibold text-[#141B41] dark:text-slate-100">
                                                        {completion.member_name || "Team Member"}
                                                    </h4>
                                                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#FFC857]/20 text-[#FC814A] dark:bg-[#FFC857]/10 dark:text-[#FFC857] font-medium">
                                                        Pending
                                                    </span>
                                                </div>
                                                <p className="text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                                                    {completion.activity_name || "Activity"}
                                                </p>
                                                {completion.project_name && (
                                                    <p className="text-[10px] text-slate-500 dark:text-slate-500">
                                                        📁 {completion.project_name}
                                                    </p>
                                                )}
                                                <div className="flex items-center gap-1 mt-1.5 text-[10px] text-slate-500 dark:text-slate-400">
                                                    <Clock className="w-3 h-3" />
                                                    <span>
                                                        Submitted{" "}
                                                        {new Date(completion.submitted_at).toLocaleDateString(
                                                            "en-US",
                                                            {
                                                                month: "short",
                                                                day: "numeric",
                                                                hour: "numeric",
                                                                minute: "2-digit",
                                                            }
                                                        )}
                                                    </span>
                                                </div>
                                            </div>
                                            <button
                                                className="
                                                    px-3 py-1.5 rounded-lg text-[11px] font-medium
                                                    bg-[#177E89] text-white
                                                    hover:bg-[#145c65]
                                                    dark:bg-[#177E89] dark:text-white
                                                    transition-colors
                                                "
                                            >
                                                Review →
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}

                    {/* CARD 1: Reports (On-time donut + calendar) */}
                    <div
                        ref={addMainCardRef}
                        className="
                            rounded-2xl p-3 sm:p-4 border sm:border-2 border-[#E2D7C8] bg-white
                            dark:border dark:sm:border-2 dark:border-[#452103] dark:bg-[#141B41]
                            flex flex-col gap-4
                        "
                    >
                        <div>
                            <h3 className="text-xs font-semibold text-[#141B41] dark:text-slate-100">
                                Project performance & schedule
                            </h3>
                            <p className="text-[11px] text-slate-600 dark:text-slate-400">
                                On-time completion rate and monthly project calendar.
                            </p>
                        </div>

                        {/* aligned headers */}
                        <div className="grid gap-4 md:grid-cols-2 items-start">
                            <div className="flex items-center justify-between">
                                <p className="text-[11px] font-medium text-slate-700 dark:text-slate-200">
                                    On-time completion rate
                                </p>
                            </div>

                            <div className="flex items-center justify-between">
                                <p className="text-[11px] font-medium text-slate-700 dark:text-slate-200">
                                    Monthly project calendar
                                </p>

                                <div className="flex items-center gap-2 text-[11px]">
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setCurrentMonth((prev) => {
                                                const d = new Date(prev);
                                                d.setMonth(d.getMonth() - 1);
                                                return d;
                                            })
                                        }
                                        className="
                                            h-6 w-6 flex items-center justify-center rounded-full
                                            border-2 border-[#E2D7C8] bg-white text-slate-600
                                            hover:bg-[#FDFBF7]
                                            dark:border-2 dark:border-slate-600 dark:bg-[#141B41] dark:text-slate-100
                                            dark:hover:bg-slate-800
                                        "
                                    >
                                        ‹
                                    </button>
                                    <span className="text-[11px] text-slate-700 dark:text-slate-200">
                                        {currentMonth.toLocaleDateString(undefined, {
                                            month: "long",
                                            year: "numeric",
                                        })}
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setCurrentMonth((prev) => {
                                                const d = new Date(prev);
                                                d.setMonth(d.getMonth() + 1);
                                                return d;
                                            })
                                        }
                                        className="
                                            h-6 w-6 flex items-center justify-center rounded-full
                                            border-2 border-[#E2D7C8] bg-white text-slate-600
                                            hover:bg-[#FDFBF7]
                                            dark:border-2 dark:border-slate-600 dark:bg-[#141B41] dark:text-slate-100
                                            dark:hover:bg-slate-800
                                        "
                                    >
                                        ›
                                    </button>
                                </div>
                            </div>

                            {/* LEFT: donut */}
                            <div className="flex flex-col items-center justify-center gap-2 py-2">
                                <div
                                    className="relative h-40 w-40 md:h-48 md:w-48 rounded-full shadow-md"
                                    style={{
                                        background: `conic-gradient(#177E89 0deg, #177E89 ${onTimeAngle}deg, #E2D7C8 ${onTimeAngle}deg, #E2D7C8 360deg)`,
                                    }}
                                >
                                    <div className="absolute inset-3 rounded-full bg-white dark:bg-[#141B41] flex items-center justify-center">
                                        <span className="text-xl md:text-2xl font-semibold text-[#FC814A]">
                                            {effectiveOnTime.toFixed(0)}%
                                        </span>
                                    </div>
                                </div>

                                {onTimeAverage !== null && (
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center">
                                        Based on {onTimeChartData.length} project
                                        {onTimeChartData.length > 1 ? "s" : ""}.
                                    </p>
                                )}
                            </div>

                            {/* RIGHT: calendar - Remove border on mobile for more space */}
                            <div className="flex flex-col gap-2 md:rounded-2xl md:border-2 md:border-[#E2D7C8] md:bg-white md:p-3 md:dark:border-[#452103] md:dark:bg-[#141B41]">
                                <div className="grid grid-cols-7 gap-1 text-[10px] text-slate-500 dark:text-slate-400">
                                    <div>Sun</div>
                                    <div>Mon</div>
                                    <div>Tue</div>
                                    <div>Wed</div>
                                    <div>Thu</div>
                                    <div>Fri</div>
                                    <div>Sat</div>
                                </div>

                                <div className="grid grid-cols-7 gap-1 text-[10px]">
                                    {blanksBefore.map((i) => (
                                        <div key={`blank-${i}`} />
                                    ))}

                                    {calendarDays.map((day) => {
                                        const isToday = day.ymd === todayStr;

                                        return (
                                            <div
                                                key={day.ymd}
                                                className={`
        min-h-[60px] rounded-md border-2 p-1 flex flex-col
        ${isToday
                                                        ? "border-[#FC814A] bg-[#FFF6F0]"
                                                        : "border-[#E2D7C8] bg-white dark:border-slate-700 dark:bg-[#141B41]"
                                                    }
      `}
                                            >
                                                <span className="text-[10px] font-semibold text-slate-700 dark:text-slate-100">
                                                    {day.date.getDate()}
                                                </span>

                                                {/* Dots only (no top bars) */}
                                                <div className="mt-1 flex flex-wrap items-center gap-1">
                                                    {day.projects.slice(0, 6).map((p, idx) => {
                                                        const k = getProjectKey(p, `${day.ymd}-${idx}`);
                                                        const color = projectColorMap.get(k) ?? "#141B41";
                                                        const name = p.project_name ?? `Project ${idx + 1}`;

                                                        return (
                                                            <span
                                                                key={`dot-${day.ymd}-${k}`}
                                                                className={`h-2.5 w-2.5 rounded-full border border-white/70 dark:border-[#141B41]/60 ${isToday ? "ring-2 ring-[#FC814A]/40" : ""
                                                                    }`}
                                                                style={{ backgroundColor: color }}
                                                                title={name}
                                                            />
                                                        );
                                                    })}

                                                    {day.projects.length > 6 && (
                                                        <span className="text-[9px] text-slate-500 dark:text-slate-400 ml-1">
                                                            +{day.projects.length - 6}
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })}

                                </div>

                                {projects.length > 0 && (
                                    <div className="mt-2 flex flex-wrap gap-2 text-[9px]">
                                        {projects.slice(0, 6).map((p, idx) => {
                                            const key = getProjectKey(p, idx);
                                            const color = projectColorMap.get(key) ?? "#141B41";
                                            return (
                                                <span
                                                    key={`legend-${key}`}
                                                    className="inline-flex items-center gap-1 rounded-full px-2 py-1 bg-[#FDFBF7] border-2 border-[#E2D7C8] dark:bg-[#141B41] dark:border-slate-700"
                                                >
                                                    <span
                                                        className="h-2 w-2 rounded-full"
                                                        style={{ backgroundColor: color }}
                                                    />
                                                    <span className="max-w-[120px] truncate text-slate-700 dark:text-slate-100">
                                                        {p.project_name}
                                                    </span>
                                                </span>
                                            );
                                        })}
                                        {projects.length > 6 && (
                                            <span className="text-[9px] text-slate-500 dark:text-slate-400">
                                                +{projects.length - 6} more
                                            </span>
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* CARD 2: Active projects */}
                    <div
                        ref={addMainCardRef}
                        className="
        rounded-2xl p-4 border-2 border-[#E2D7C8] bg-white
        dark:border-2 dark:border-[#452103] dark:bg-[#141B41]
        flex flex-col gap-3
    "
                    >
                        <div className="flex items-center justify-between">
                            <h3 className="text-xs font-semibold text-[#141B41] dark:text-slate-100">
                                Active projects
                            </h3>
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                {activeProjects.length} in progress
                            </span>
                        </div>

                        {loading && (
                            <p className="text-[11px] text-slate-600 dark:text-slate-400">
                                Loading your projects…
                            </p>
                        )}

                        {!loading && activeProjects.length === 0 && (
                            <div
                                className="
                text-xs rounded-2xl px-4 py-3
                border-2 border-[#E2D7C8] bg-white
                dark:border-2 dark:border-[#452103] dark:bg-[#141B41]
                text-slate-600 dark:text-slate-300
            "
                            >
                                <p className="font-medium text-[#141B41] dark:text-slate-100 mb-1">
                                    No active projects yet.
                                </p>
                                <p>
                                    {permissions.canCreateProject
                                        ? "Create your first project to get started."
                                        : "Ask your Project Manager to invite you to a project."}
                                </p>
                            </div>
                        )}

                        {!loading && activeProjects.length > 0 && (
                            <div className="grid gap-3 md:grid-cols-2">
                                {activeProjects.map((p, index) => {
                                    const start = parseISODate((p as any).actual_start_date ?? p.start_date ?? null);
                                    const end = parseISODate((p as any).actual_end_date ?? p.end_date ?? null);
                                    const completionPct = getCompletionPct(p);
                                    const remaining = daysRemaining(start, end);
                                    const chip = getStatusChip(p.status ?? "On Track", completionPct, remaining);
                                    const key = getProjectKey(p, index);

                                    const startLabel = start ? start.toLocaleDateString() : "—";
                                    const endLabel = end ? end.toLocaleDateString() : "—";

                                    const typeLabel =
                                        p.project_type ?? p.type ?? (p as any).projectType ?? "General";

                                    const timePct = timelineFillPct(start, end);

                                    const accent = projectColorMap.get(key) ?? "#177E89";

                                    return (
                                        <div
                                            key={key}
                                            ref={addProjectCardRef}
                                            className="
                            rounded-2xl p-4 flex flex-col gap-3 cursor-pointer
                            border-2 border-[#E2D7C8] bg-white
                            dark:border-2 dark:border-[#452103] dark:bg-[#141B41]
                            transition-colors
                        "
                                            onClick={() =>
                                                router.push(`/projects/${(p as any).project_id}`)
                                            }
                                            onMouseEnter={(e) => handleCardHover(e.currentTarget, true)}
                                            onMouseLeave={(e) => handleCardHover(e.currentTarget, false)}
                                        >
                                            {/* Header row: title + status */}
                                            <div className="flex items-start justify-between gap-3">
                                                <div className="min-w-0">
                                                    <p className="text-xs text-slate-700 dark:text-slate-100 truncate">
                                                        {p.project_name}
                                                    </p>

                                                    <p className="text-xs text-[#177E89] dark:text-[#FFC857] mt-0.5">
                                                        {p.name ? `Your role: ${p.name}` : "Member"}
                                                    </p>

                                                    {/* Type under role */}
                                                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                                        Type:{" "}
                                                        <span className="text-slate-700 dark:text-slate-200">
                                                            {typeLabel}
                                                        </span>
                                                    </p>
                                                </div>

                                                <div className="flex flex-col items-end gap-2 shrink-0">
                                                    <span className={`text-[10px] px-2 py-1 rounded-full border ${chip.className}`}>
                                                        {chip.label}
                                                    </span>
                                                </div>
                                            </div>

                                            {/* Start + End dates */}
                                            <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                                                <span>
                                                    Start:{" "}
                                                    <span className="text-slate-700 dark:text-slate-200">
                                                        {startLabel}
                                                    </span>
                                                </span>

                                                <span>
                                                    End:{" "}
                                                    <span className="text-slate-700 dark:text-slate-200">
                                                        {endLabel}
                                                    </span>
                                                </span>
                                            </div>

                                            {/* BAR 1: Timeline */}
                                            <div
                                                className="
                                w-full rounded-full border-2 border-[#E2D7C8] bg-[#FDFBF7] overflow-hidden
                                dark:border-slate-700 dark:bg-slate-800/40
                            "
                                                aria-label="Timeline percent (days remaining)"
                                            >
                                                <div
                                                    className="h-2 rounded-full"
                                                    style={{
                                                        width: `${timePct ?? 0}%`,
                                                        backgroundColor: accent,
                                                        opacity: timePct === null ? 0.35 : 0.95,
                                                    }}
                                                />
                                            </div>

                                            {/* Days remaining */}
                                            <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                                                <span>
                                                    {remaining === null ? "Days remaining: —" : `Days remaining: ${remaining}`}
                                                </span>
                                            </div>

                                            {/* BAR 2: Project completion */}
                                            <div className="flex flex-col gap-1">
                                                <div
                                                    className="
                                    w-full rounded-full border-2 border-[#E2D7C8] bg-[#FDFBF7] overflow-hidden
                                    dark:border-slate-700 dark:bg-slate-800/40
                                "
                                                    aria-label="Project completion percent"
                                                >
                                                    <div
                                                        className="h-2 rounded-full"
                                                        style={{
                                                            width: `${completionPct ?? 0}%`,
                                                            backgroundColor: "#FC814A",
                                                            opacity: completionPct === null ? 0.25 : 0.95,
                                                        }}
                                                    />
                                                </div>

                                                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                                                    <span>
                                                        Progress:{" "}
                                                        {completionPct === null ? "—" : `${completionPct}%`}
                                                    </span>
                                                    <span className="text-[10px]">
                                                        {completionPct === null ? "Completion % unavailable" : "Project completion"}
                                                    </span>
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                    {/* CARD 3: Today's activity */}
                    <div
                        ref={addMainCardRef}
                        className="
                            rounded-2xl p-3 sm:p-4 border sm:border-2 border-[#E2D7C8] bg-white
                            dark:border dark:sm:border-2 dark:border-[#452103] dark:bg-[#141B41]
                            flex flex-col gap-3
                        "
                    >
                        <div className="flex items-center justify-between">
                            <h3 className="text-xs font-semibold text-[#141B41] dark:text-slate-100">
                                Today&apos;s activity
                            </h3>
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                Scheduled, start, end & completion milestones
                            </span>
                        </div>

                        {loading ? (
                            <p className="text-[11px] text-slate-600 dark:text-slate-400">
                                Checking today&apos;s milestones…
                            </p>
                        ) : todayActivities.length === 0 ? (
                            <p className="text-[11px] text-slate-600 dark:text-slate-400">
                                No milestones scheduled for today.
                            </p>
                        ) : (
                            <div className="space-y-2 text-xs">
                                {todayActivities.map((a) => {
                                    const color = projectColorMap.get(a.projectKey) ?? "#177E89";
                                    return (
                                        <div
                                            key={a.key}
                                            className="
                                                flex items-center justify-between gap-3 rounded-xl px-3 py-2
                                                border-2 border-[#E2D7C8] bg-white
                                                dark:border-2 dark:border-slate-700 dark:bg-[#141B41]
                                            "
                                        >
                                            <div className="flex items-center gap-2">
                                                <span
                                                    className="h-2.5 w-2.5 rounded-full"
                                                    style={{ backgroundColor: color }}
                                                />
                                                <div>
                                                    <p className="text-[#141B41] dark:text-slate-100 font-medium">
                                                        {a.projectName}
                                                    </p>
                                                    <p className="text-[11px] text-slate-600 dark:text-slate-400">
                                                        {a.type} milestone
                                                    </p>
                                                </div>
                                            </div>
                                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                                {a.dateLabel}
                                            </span>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>

                    {/* Bottom actions */}
                    <div className="mt-1 flex flex-wrap gap-2 text-xs">
                        {permissions.canViewAllProjects && (
                            <button
                                type="button"
                                onClick={() => router.push("/projects")}
                                className="
                                    px-3 py-1.5 rounded-2xl
                                    border-2 border-[#E2D7C8] bg-white text-[#141B41]
                                    hover:bg-[#177E89]/10 hover:border-[#177E89]/60
                                    dark:border-2 dark:border-slate-700 dark:bg-[#141B41] dark:text-slate-100
                                    dark:hover:bg-[#177E89]/25 dark:hover:border-[#177E89]/70
                                    transition-colors
                                "
                            >
                                View all projects
                            </button>
                        )}

                        {permissions.canCreateProject && (
                            <button
                                className="
                                    px-3 py-1.5 rounded-2xl
                                    border-2 border-[#E2D7C8] bg-white text-[#141B41]
                                    hover:bg-[#177E89]/10 hover:border-[#177E89]/60
                                    dark:border-2 dark:border-slate-700 dark:bg-[#141B41] dark:text-slate-100
                                    dark:hover:bg-[#177E89]/25 dark:hover:border-[#177E89]/70
                                    transition-colors
                                "
                            >
                                Review Requests
                            </button>
                        )}

                        {!permissions.canCreateProject && permissions.canJoinProject && (
                            <button
                                className="
                                    px-3 py-1.5 rounded-2xl font-semibold
                                    border-2 border-[#177E89] text-[#177E89]
                                    hover:bg-[#177E89] hover:text-white
                                    dark:border-2 dark:border-[#FFC857] dark:text-[#FFC857]
                                    dark:hover:bg-[#FFC857] dark:hover:text-[#141B41]
                                    transition-colors
                                "
                            >
                                + Join project
                            </button>
                        )}
                    </div>
                </section>

                {/* RIGHT RAIL */}
                <section
                    ref={(el) => {
                        rightRailRef.current = el;
                    }}
                    className="
                        rounded-3xl p-5 flex flex-col gap-4 shadow-xl
                        border-2 border-[#E2D7C8] bg-white/95
                        dark:border-2 dark:border-[#452103] dark:bg-[#141B41]/95
                    "
                >
                    <h3 className="text-xs font-semibold text-[#141B41] dark:text-slate-100">
                        {isPM ? "Team activity" : "Recent activity"}
                    </h3>

                    <div className="space-y-3 text-xs">
                        {teamActivity.length === 0 ? (
                            <p className="text-[11px] text-slate-600 dark:text-slate-400">
                                No recent updates yet.
                            </p>
                        ) : (
                            teamActivity.map((item) => {
                                const accent =
                                    item.accent_color && item.accent_color.startsWith("#")
                                        ? item.accent_color
                                        : statusToColor(item.status);

                                const bg = hexToRgba(accent, 0.35);
                                const initials = item.member_initials ?? "—";
                                const name = item.member_name ?? "Unassigned";

                                return (
                                    <div key={item.id} className="flex gap-3 items-start">
                                        {/* Avatar */}


                                        <div
                                            className="h-7 w-7 rounded-full flex items-center justify-center text-[10px] font-medium border"
                                            style={{
                                                backgroundColor: bg,
                                                color: accent,
                                                borderColor: hexToRgba(accent, 0.35),
                                            }}
                                        >
                                            <span>{item.member_initials ?? "—"}</span>
                                        </div>



                                        {/* Message */}
                                        <div className="flex-1">
                                            <p className="text-[#141B41] dark:text-slate-100 leading-snug">
                                                {item.message}
                                            </p>
                                            <p className="text-[11px] text-slate-600 dark:text-slate-400">
                                                {item.minutes_ago}m ago • {item.project_name}
                                            </p>
                                        </div>
                                    </div>
                                );
                            })
                        )}
                    </div>
                </section>
            </div>
        </div>
    );
}