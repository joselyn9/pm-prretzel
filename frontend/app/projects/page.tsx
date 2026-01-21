"use client";

import { useEffect, useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import {
    fetchMyProjects,
    getCurrentUser,
    archiveProject,
    restoreProject,
    type ProjectSummary,
} from "@/app/lib/apiClient";
import { ProjectWeatherBadge } from "@/components/project-weather-badge";
import { ProjectRoleBadge } from "@/components/project-role-badge";
import OnboardingDialog from "@/components/onboarding-dialog";

const shell3D =
    "relative overflow-hidden rounded-[28px] border border-[#E2D7C8] dark:border-[#452103] " +
    "bg-white/90 dark:bg-[#141B41]/90 shadow-[0_18px_55px_rgba(20,27,65,0.18)] dark:shadow-[0_18px_55px_rgba(0,0,0,0.55)]";

const shellGlow =
    "before:absolute before:inset-0 before:pointer-events-none " +
    "before:bg-[radial-gradient(900px_circle_at_20%_10%,rgba(255,200,87,0.18),transparent_55%),radial-gradient(700px_circle_at_90%_30%,rgba(23,126,137,0.14),transparent_55%)] " +
    "after:absolute after:inset-0 after:pointer-events-none after:bg-[linear-gradient(180deg,rgba(255,255,255,0.55),transparent_40%)] dark:after:bg-[linear-gradient(180deg,rgba(255,255,255,0.08),transparent_35%)]";

const card3D =
    "rounded-2xl border border-[#E2D7C8] dark:border-[#452103] bg-white dark:bg-[#141B41] " +
    "shadow-[0_10px_25px_rgba(20,27,65,0.10)] dark:shadow-[0_10px_25px_rgba(0,0,0,0.45)] " +
    "transition-transform duration-200 ease-out hover:-translate-y-[2px] hover:shadow-[0_16px_35px_rgba(20,27,65,0.14)]";

const pressable =
    "active:translate-y-[1px] active:shadow-[0_8px_18px_rgba(20,27,65,0.10)]";

const pill =
    "inline-flex items-center gap-2 rounded-full px-3 py-1 text-[11px] " +
    "border border-[#E2D7C8] bg-white/70 backdrop-blur dark:border-[#452103] dark:bg-[#141B41]/60 " +
    "shadow-[inset_0_1px_0_rgba(255,255,255,0.6)]";

type StatusChip = {
    label: string;
    className: string;
};

function getStatusChip(status?: string | null): StatusChip {
    const key = (status ?? "ON_TRACK").toUpperCase();

    switch (key) {
        case "BEHIND":
            return {
                label: "Behind",
                className:
                    "bg-yellow-100 text-yellow-700 border border-yellow-300 dark:bg-yellow-300/15 dark:text-yellow-200 dark:border-yellow-400/50",
            };
        case "DELAYED":
            return {
                label: "Delayed",
                className:
                    "bg-orange-100 text-orange-700 border border-orange-300 dark:bg-orange-300/15 dark:text-orange-200 dark:border-orange-400/50",
            };
        case "PAST_DUE":
        case "PAST DUE":
        case "PAST_DUE ":
        case "Past_Due":
            return {
                label: "Past Due",
                className:
                    "bg-red-100 text-red-900 border border-red-300 dark:bg-red-300/15 dark:text-red-200 dark:border-red-400/50",
            };
        case "ON_TRACK":
        default:
            return {
                label: "On Track",
                className:
                    "bg-emerald-100 text-emerald-700 border border-emerald-300 dark:bg-emerald-300/15 dark:text-emerald-200 dark:border-emerald-400/50",
            };
    }
}

type ActivitySummaryUi = {
    id: string;
    title: string;
    member_name?: string | null;
    member_on_site?: boolean;
};

function toBool(v: any): boolean | null {
    if (v === true || v === false) return v;

    if (typeof v === "string") {
        const s = v.trim().toLowerCase();
        if (s === "true") return true;
        if (s === "false") return false;
        if (s === "1") return true;
        if (s === "0") return false;
    }

    if (typeof v === "number") {
        if (v === 1) return true;
        if (v === 0) return false;
    }

    return null;
}

// FIXED: Simplified and corrected isArchived function
function isArchived(p: any): boolean {
    // Check both is_active and isActive fields (backend might use either)
    const rawIsActive = p?.is_active ?? p?.isActive;

    // Convert to boolean
    const isActive = toBool(rawIsActive);

    // If we have a clear boolean value for is_active
    if (isActive === true) return false;  // Active project = NOT archived
    if (isActive === false) return true;  // Inactive project = IS archived

    // Fallback: check if status field explicitly says "ARCHIVED"
    const status = String(p?.status ?? "").trim().toUpperCase();
    if (status === "ARCHIVED") return true;

    // Default: assume active (not archived)
    return false;
}

function normalizeArchivedAt(v: any): string | null {
    if (!v) return null;
    if (v === "null" || v === "None") return null;
    return String(v);
}

function getProjectId(p: any): string {
    return String(p?.project_id ?? p?.id ?? "");
}

function CircularProgress({ value }: { value: number }) {
    const size = 52;
    const radius = (size - 8) / 2;
    const circumference = 2 * Math.PI * radius;
    const clamped = Math.max(0, Math.min(100, value || 0));
    const offset = circumference - (clamped / 100) * circumference;

    return (
        <div
            className="relative flex items-center justify-center text-[#177E89]"
            style={{ width: size, height: size }}
        >
            <svg width={size} height={size}>
                <circle
                    stroke="rgba(148,163,184,0.35)"
                    fill="transparent"
                    strokeWidth={6}
                    r={radius}
                    cx={size / 2}
                    cy={size / 2}
                />
                <circle
                    stroke="currentColor"
                    fill="transparent"
                    strokeWidth={6}
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={offset}
                    r={radius}
                    cx={size / 2}
                    cy={size / 2}
                    style={{ transition: "stroke-dashoffset 0.35s ease-out" }}
                />
            </svg>
            <span className="absolute text-[11px] font-semibold text-slate-700 dark:text-slate-100">
                {Math.round(clamped)}%
            </span>
        </div>
    );
}

export default function ProjectsPage() {
    const router = useRouter();

    const [projects, setProjects] = useState<ProjectSummary[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [search, setSearch] = useState("");
    const [user, setUser] = useState<any | null>(null);

    const [showArchived, setShowArchived] = useState(false);

    useEffect(() => {
        async function loadUser() {
            try {
                const currentUser = await getCurrentUser();
                setUser(currentUser);
            } catch (err) {
                console.error("Failed to load user:", err);
            }
        }
        loadUser();
    }, []);

    useEffect(() => {
        let isMounted = true;

        async function load() {
            setLoading(true);
            setError(null);
            try {
                const data = await fetchMyProjects({ include_archived: true });
                if (!isMounted) return;
                setProjects(data);
            } catch (err: any) {
                if (!isMounted) return;

                if (String(err.message).includes("401")) {
                    setError("You're not signed in. Redirecting to login…");
                    setTimeout(() => router.push("/login"), 800);
                } else {
                    setError(err.message ?? "Failed to load projects.");
                }
            } finally {
                if (isMounted) setLoading(false);
            }
        }

        load();
        return () => {
            isMounted = false;
        };
    }, [router]);

    const archivedProjects = useMemo(() => {
        return projects.filter((p: any) => isArchived(p));
    }, [projects]);

    const activeProjects = useMemo(() => {
        return projects.filter((p: any) => !isArchived(p));
    }, [projects]);

    const filteredActiveProjects = useMemo(() => {
        const term = search.toLowerCase();
        if (!term) return activeProjects;
        return activeProjects.filter((p: any) => {
            return (
                String(p.project_name ?? "").toLowerCase().includes(term) ||
                String(p.description ?? "").toLowerCase().includes(term)
            );
        });
    }, [activeProjects, search]);

    const filteredArchivedProjects = useMemo(() => {
        const term = search.toLowerCase();
        if (!term) return archivedProjects;
        return archivedProjects.filter((p: any) => {
            return (
                String(p.project_name ?? "").toLowerCase().includes(term) ||
                String(p.description ?? "").toLowerCase().includes(term)
            );
        });
    }, [archivedProjects, search]);

    const showOnboarding = !loading && projects.length === 0 && !error;

    const handleCreateProject = () => {
        router.push("/projects/new");
    };

    // FIXED: Ensure consistent field updates for both is_active and isActive
    async function handleArchive(projectId: string) {
        try {
            await archiveProject(projectId);

            // optimistic UI update (match id or project_id)
            setProjects((prev) =>
                prev.map((p: any) => {
                    const pid = getProjectId(p);
                    return pid === projectId
                        ? {
                            ...p,
                            is_active: false,
                            isActive: false,
                            archived_at: new Date().toISOString()
                        }
                        : p;
                })
            );
        } catch (err: any) {
            console.error(err);
            setError(err?.message || "Failed to archive project.");
        }
    }

    // FIXED: Update both is_active and isActive fields when restoring
    async function handleRestore(projectId: string) {
        try {
            await restoreProject(projectId);
            setProjects((prev) =>
                prev.map((p: any) => {
                    const pid = getProjectId(p);
                    return pid === projectId
                        ? {
                            ...p,
                            is_active: true,
                            isActive: true,
                            archived_at: null
                        }
                        : p;
                })
            );
        } catch (err: any) {
            console.error(err);
            setError(err?.message || "Failed to restore project.");
        }
    }

    return (
        <>
            <div className="flex w-full justify-center px-3 md:px-8 py-6 md:py-8">
                <div className={`${shell3D} ${shellGlow} w-full max-w-6xl flex flex-col gap-4 p-5 sm:p-6`}>


                    <header
                        className="
                            flex flex-col md:flex-row md:items-center md:justify-between gap-3
                            relative z-10
                        "
                    >
                        <div>
                            <h2 className="text-lg font-semibold text-[#141B41] dark:text-slate-50">
                                Projects
                            </h2>
                            <p className="text-xs text-slate-600 dark:text-slate-400">
                                See the projects you&apos;re part of and what phase they&apos;re in.
                            </p>
                        </div>

                        <div className="flex items-center gap-2">
                            <button
                                onClick={handleCreateProject}
                                className={`
                                            ${pressable}
                                            px-4 py-2 rounded-full text-sm font-semibold
                                            bg-[#FC814A] hover:bg-[#FC814A]/90
                                            text-white transition-colors
                                            `}

                            >
                                New Project
                            </button>
                        </div>
                    </header>

                    {error && (
                        <div
                            className={`${card3D} px-4 py-3 text-xs border-red-300 dark:border-red-500/50 bg-red-50 dark:bg-red-900/20 text-red-900 dark:text-red-200`}
                        >

                            {error}
                        </div>
                    )}

                    {loading ? (
                        <div className="flex items-center justify-center py-12">
                            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#177E89]" />
                        </div>
                    ) : (
                        <section>
                            <div className="mb-4">
                                <input
                                    type="text"
                                    placeholder="Search projects..."
                                    value={search}
                                    onChange={(e) => setSearch(e.target.value)}
                                    className={`
                                        w-full px-4 py-2 rounded-full text-sm
                                        border border-[#E2D7C8] bg-white/80 backdrop-blur
                                        text-slate-700 placeholder-slate-400
                                        dark:border-[#452103] dark:bg-[#141B41]/70 dark:text-slate-100
                                        focus:outline-none focus:ring-2 focus:ring-[#FC814A]/50
                                        `}

                                />
                            </div>

                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                                {filteredActiveProjects.map((p: any) => {
                                    const pid = getProjectId(p);
                                    const completionRaw = p.completion_percentage ?? 0;
                                    const completion =
                                        typeof completionRaw === "number"
                                            ? completionRaw
                                            : parseFloat(String(completionRaw)) || 0;

                                    const chip = getStatusChip(p.status);

                                    const todaysActivitiesRaw = p.todays_activities ?? [];
                                    const todaysActivities: ActivitySummaryUi[] =
                                        Array.isArray(todaysActivitiesRaw)
                                            ? todaysActivitiesRaw.map((a: any) => ({
                                                id: String(a.id ?? ""),
                                                title: String(a.title ?? ""),
                                                member_name: a.member_name ?? null,
                                                member_on_site: a.member_on_site ?? false,
                                            }))
                                            : [];

                                    return (
                                        <div
                                            key={pid}
                                            onClick={() => router.push(`/projects/${pid}`)}
                                            className={`
                                                ${card3D} ${pressable}
                                                relative overflow-hidden
                                                px-4 py-4 cursor-pointer flex gap-3 text-xs
                                                hover:border-[#FC814A]/60 hover:bg-[#FDFBF7]
                                                dark:hover:bg-[#141B41]/80
                                                `}

                                        >
                                            <div className="relative flex-1 min-w-0 flex flex-col justify-between">
                                                <div>
                                                    <div className="flex items-center gap-2 mb-1">
                                                        <p className="text-sm font-semibold text-[#141B41] dark:text-slate-50 truncate">
                                                            {p.project_name}
                                                        </p>
                                                        <span className={`text-[10px] px-2 py-1 rounded-full whitespace-nowrap ${chip.className}`}>
                                                            {chip.label}
                                                        </span>
                                                    </div>

                                                    {p.description && (
                                                        <p className="text-[11px] text-slate-600 dark:text-slate-400 line-clamp-1 mb-2">
                                                            {p.description}
                                                        </p>
                                                    )}

                                                    {p.address_line1 && (
                                                        <p className="text-[11px] text-slate-500 dark:text-slate-500 mb-2">
                                                            {[p.address_line1, p.city, p.state, p.postal_code]
                                                                .filter(Boolean)
                                                                .join(", ")}
                                                        </p>
                                                    )}
                                                </div>

                                                <div className="mt-2">
                                                    {todaysActivities.length === 0 ? (
                                                        <p className="text-[11px] text-slate-400 dark:text-slate-500 italic">
                                                            No work scheduled today.
                                                        </p>
                                                    ) : (
                                                        <ul className="space-y-1 text-[11px]">
                                                            {todaysActivities.slice(0, 2).map((a) => (
                                                                <li key={a.id} className="flex items-center gap-1.5">
                                                                    <div
                                                                        className={`h-2 w-2 rounded-full ${a.member_on_site ? "bg-emerald-500" : "bg-red-500"
                                                                            }`}
                                                                    />
                                                                    <span className="truncate">
                                                                        {a.title}
                                                                        {a.member_name ? ` – ${a.member_name}` : ""}
                                                                        <span className="ml-1 text-[11px] text-slate-400 dark:text-slate-500">
                                                                            {a.member_on_site ? "(On site)" : "(Off site)"}
                                                                        </span>
                                                                    </span>
                                                                </li>
                                                            ))}
                                                            {todaysActivities.length > 2 && (
                                                                <li className="text-[11px] text-slate-400 dark:text-slate-500">
                                                                    + {todaysActivities.length - 2} more…
                                                                </li>
                                                            )}
                                                        </ul>
                                                    )}
                                                </div>
                                            </div>

                                            <div className="flex flex-col items-center justify-center gap-1 shrink-0">
                                                <CircularProgress value={completion} />
                                                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                                    Progress
                                                </span>
                                            </div>
                                        </div>
                                    );
                                })}

                                {filteredActiveProjects.length === 0 && !loading && (
                                    <div
                                        className={`
                                                ${card3D}
                                                col-span-full text-center px-4 py-6 text-xs
                                                text-slate-600 dark:text-slate-400
                                                `}

                                    >
                                        <p className="font-medium text-[#141B41] dark:text-slate-200 mb-1">
                                            {search ? "No matching projects." : "No projects yet."}
                                        </p>
                                        <p>{search ? "Try a different search term." : "Start by creating your first project."}</p>
                                    </div>
                                )}

                                {/* ARCHIVED SECTION */}
                                <div className="mt-6 pt-4 col-span-full border-t border-[#E2D7C8]/70 dark:border-[#452103]/70">
                                    <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                                        <input
                                            type="checkbox"
                                            checked={showArchived}
                                            onChange={(e) => setShowArchived(e.target.checked)}
                                            className="h-4 w-4 accent-[#FC814A]"
                                        />
                                        Show archived projects
                                    </label>

                                    {showArchived && (
                                        <div className="mt-3 flex flex-col gap-3">
                                            <div className="flex items-center justify-between">
                                                <h3 className="text-sm font-semibold text-[#141B41] dark:text-slate-50">
                                                    Archived Projects
                                                </h3>
                                                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                                    {filteredArchivedProjects.length}
                                                </span>
                                            </div>

                                            {filteredArchivedProjects.length === 0 ? (
                                                <div
                                                    className="
                          text-center rounded-2xl px-4 py-4 text-xs
                          border bg-white
                          border-[#E2D7C8] text-slate-600
                          dark:border-[#452103] dark:bg-[#141B41] dark:text-slate-400
                        "
                                                >
                                                    No archived projects.
                                                </div>
                                            ) : (
                                                filteredArchivedProjects.map((p: any) => {
                                                    const pid = getProjectId(p);
                                                    const archivedAt = normalizeArchivedAt(p.archived_at);

                                                    return (
                                                        <div
                                                            key={pid}
                                                            onClick={() => router.push(`/projects/${pid}`)}
                                                            className={`
                                                            ${card3D} ${pressable}
                                                            relative overflow-hidden
                                                            px-4 py-3 cursor-pointer flex items-center justify-between gap-3 text-xs
                                                            hover:border-[#FC814A]/60 hover:bg-[#FDFBF7]
                                                            dark:hover:bg-[#141B41]/80
                                                            `}
                                                        >
                                                            <div className="pointer-events-none absolute inset-0 bg-[#FC814A]/10 dark:bg-[#FC814A]/12" />

                                                            <div className="relative min-w-0">
                                                                <div className="flex items-center gap-2">
                                                                    <p className="text-sm font-semibold text-[#141B41] dark:text-slate-50 truncate">
                                                                        {p.project_name}
                                                                    </p>
                                                                    <span
                                                                        className="
                                    text-[10px] px-2 py-1 rounded-full whitespace-nowrap
                                    border border-[#FC814A]/30
                                    bg-[#FC814A]/10 text-[#FC814A]
                                    dark:border-[#FC814A]/30 dark:bg-[#FC814A]/10 dark:text-[#FFC857]
                                  "
                                                                    >
                                                                        Archived
                                                                    </span>
                                                                </div>

                                                                {archivedAt && (
                                                                    <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                                                                        Archived {new Date(archivedAt).toLocaleDateString()}
                                                                    </p>
                                                                )}
                                                            </div>

                                                            <button
                                                                type="button"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    handleRestore(pid);
                                                                }}
                                                                className="
                                relative text-[10px] px-2 py-1 rounded-full border
                                border-emerald-300 text-emerald-700 bg-emerald-50
                                hover:bg-emerald-100
                                dark:border-emerald-400/50 dark:text-emerald-200 dark:bg-emerald-300/15 dark:hover:bg-emerald-300/25
                                whitespace-nowrap
                              "
                                                                title="Restore project"
                                                            >
                                                                Restore
                                                            </button>
                                                        </div>
                                                    );
                                                })
                                            )}
                                        </div>
                                    )}
                                </div>
                            </div>
                        </section>
                    )}
                </div>
            </div>

            {showOnboarding && (
                <OnboardingDialog userName={user?.full_name} onCreateProject={handleCreateProject} />
            )}
        </>
    );
}