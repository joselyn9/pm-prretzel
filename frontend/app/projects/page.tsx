"use client";

import { useEffect, useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import { fetchMyProjects, getCurrentUser, type ProjectSummary } from "@/app/lib/apiClient";
import { ProjectWeatherBadge } from "@/components/project-weather-badge";
import { ProjectRoleBadge } from "@/components/project-role-badge";
import OnboardingDialog from "@/components/onboarding-dialog";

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

    // Load user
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

    // Load projects
    useEffect(() => {
        let isMounted = true;

        async function load() {
            setLoading(true);
            setError(null);
            try {
                const data = await fetchMyProjects();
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

    const filteredProjects = useMemo(() => {
        const term = search.toLowerCase();
        if (!term) return projects;
        return projects.filter((p) => {
            return (
                p.project_name.toLowerCase().includes(term) ||
                (p.description ?? "").toLowerCase().includes(term)
            );
        });
    }, [projects, search]);

    // Show onboarding if user has NO projects (blocks everything until they create one)
    const showOnboarding = !loading && projects.length === 0 && !error;

    const handleCreateProject = () => {
        router.push("/projects/new");
    };

    return (
        <>
            <div className="flex w-full justify-center px-3 md:px-8 py-6 md:py-8">
                <div className="w-full max-w-6xl flex flex-col gap-4">
                    {/* Header */}
                    <header className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                        <div>
                            <h2 className="text-lg font-semibold text-[#141B41] dark:text-slate-50">
                                Projects
                            </h2>
                            <p className="text-xs text-slate-600 dark:text-slate-400">
                                See the projects you're part of and what phase they're in.
                            </p>
                        </div>

                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={() => router.push("/projects/new")}
                                className="
                                    text-xs font-semibold px-4 py-2 rounded-xl shadow
                                    bg-[#FFC857] text-[#141B41] hover:bg-[#FC814A]
                                    dark:bg-[#FFC857] dark:text-[#141B41] dark:hover:bg-[#FC814A]
                                    transition-colors
                                "
                            >
                                Create New Project
                            </button>
                        </div>
                    </header>

                    {/* Search bar */}
                    <div className="flex items-center gap-2">
                        <input
                            type="text"
                            placeholder="Search projects…"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            className="
                                flex-1 px-3 py-2 text-sm rounded-xl
                                bg-white border border-[#E2D7C8] text-[#141B41] placeholder:text-slate-400
                                focus:outline-none focus:ring-2 focus:ring-[#177E89]
                                dark:bg-[#141B41] dark:border-slate-700 dark:text-slate-50
                            "
                        />
                    </div>

                    {/* Loading / Error / Projects */}
                    {loading ? (
                        <div className="text-center py-8">
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                                Loading projects…
                            </p>
                        </div>
                    ) : error ? (
                        <div
                            className="
                                text-center rounded-2xl px-4 py-6 text-xs
                                border bg-white
                                border-red-300 text-red-700
                                dark:border-red-400/50 dark:bg-red-300/15 dark:text-red-200
                            "
                        >
                            <p className="font-medium mb-1">Error</p>
                            <p>{error}</p>
                        </div>
                    ) : (
                        <section className="flex flex-col gap-3">
                            {filteredProjects.map((p) => {
                                const chip = getStatusChip(p.status);
                                const todaysActivities: ActivitySummaryUi[] =
                                    (p.todays_activities as ActivitySummaryUi[]) ?? [];
                                const hasUnread = p.has_unread_messages ?? false;
                                const completion = p.completion_percentage ?? 0;

                                return (
                                    <div
                                        key={p.project_id}
                                        onClick={() =>
                                            router.push(`/projects/${p.project_id}`)
                                        }
                                        className="
                                            px-4 py-3 rounded-2xl cursor-pointer flex items-stretch justify-between gap-3 text-xs
                                            border bg-white shadow-sm
                                            border-[#E2D7C8] hover:border-[#177E89]/50 hover:bg-[#FDFBF7]
                                            transition-colors
                                            dark:border-[#452103] dark:bg-[#141B41] dark:hover:bg-[#141B41]/80
                                        "
                                    >
                                        {/* Left side: name, weather, today's activities */}
                                        <div className="flex flex-1 flex-col gap-2 min-w-0">
                                            {/* Top row: name + role + weather + status + messages */}
                                            <div className="flex items-start gap-2">
                                                <div className="flex flex-col flex-1 min-w-0">
                                                    {/* Project name row with role badge and weather */}
                                                    <div className="flex items-center gap-2 min-w-0 flex-wrap">
                                                        <h3 className="text-sm font-semibold text-[#141B41] dark:text-slate-50 truncate">
                                                            {p.project_name}
                                                        </h3>
                                                        <div className="shrink-0">
                                                            <ProjectRoleBadge roleKey={p.key} />
                                                        </div>
                                                        <div className="shrink-0">
                                                            <ProjectWeatherBadge
                                                                lat={(p as any).latitude ?? 34.1015}
                                                                lon={(p as any).longitude ?? -84.5194}
                                                            />
                                                        </div>
                                                    </div>

                                                    {/* Address */}
                                                    {(() => {
                                                        const parts: string[] = [];

                                                        if (p.address_line1) parts.push(p.address_line1);
                                                        if (p.address_line2) parts.push(p.address_line2);

                                                        const cityState = [p.city, p.state].filter(Boolean).join(", ");
                                                        if (cityState) parts.push(cityState);

                                                        if (p.postal_code) parts.push(p.postal_code);

                                                        const fullAddress = parts.join(", ");

                                                        if (!fullAddress) return null;

                                                        return (
                                                            <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                                                                {fullAddress}
                                                            </p>
                                                        );
                                                    })()}
                                                </div>

                                                {/* Status chip and unread indicator */}
                                                <div className="flex items-start gap-2 shrink-0">
                                                    <span
                                                        className={`text-[10px] px-2 py-1 rounded-full whitespace-nowrap ${chip.className}`}
                                                    >
                                                        {chip.label}
                                                    </span>

                                                    {hasUnread && (
                                                        <span className="relative flex h-6 w-6 items-center justify-center rounded-full bg-[#FFC857]/20 text-[12px]">
                                                            💬
                                                            <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-[#EF4444] ring-1 ring-white" />
                                                        </span>
                                                    )}
                                                </div>
                                            </div>

                                            {/* Today's Activities */}
                                            <div className="mt-1">
                                                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                                                    Today&apos;s Activities
                                                </p>

                                                {todaysActivities.length === 0 ? (
                                                    <p className="mt-0.5 text-[12px] text-slate-600 dark:text-slate-400">
                                                        No work scheduled today.
                                                    </p>
                                                ) : (
                                                    <ul className="mt-0.5 space-y-0.5">
                                                        {todaysActivities.slice(0, 2).map((a) => (
                                                            <li
                                                                key={a.id}
                                                                className="flex items-center gap-2 text-[12px] text-slate-700 dark:text-slate-200"
                                                            >
                                                                <span
                                                                    className={`h-2 w-2 rounded-full ${a.member_on_site
                                                                        ? "bg-emerald-500"
                                                                        : "bg-red-500"
                                                                        }`}
                                                                />
                                                                <span className="truncate">
                                                                    {a.title}
                                                                    {a.member_name
                                                                        ? ` – ${a.member_name}`
                                                                        : ""}
                                                                    <span className="ml-1 text-[11px] text-slate-400 dark:text-slate-500">
                                                                        {a.member_on_site
                                                                            ? "(On site)"
                                                                            : "(Off site)"}
                                                                    </span>
                                                                </span>
                                                            </li>
                                                        ))}
                                                        {todaysActivities.length > 2 && (
                                                            <li className="text-[11px] text-slate-400 dark:text-slate-500">
                                                                +{" "}
                                                                {todaysActivities.length -
                                                                    2}{" "}
                                                                more…
                                                            </li>
                                                        )}
                                                    </ul>
                                                )}
                                            </div>
                                        </div>

                                        {/* Right side: circular progress */}
                                        <div className="flex flex-col items-center justify-center gap-1 shrink-0">
                                            <CircularProgress value={completion} />
                                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                                Progress
                                            </span>
                                        </div>
                                    </div>
                                );
                            })}

                            {filteredProjects.length === 0 && !loading && (
                                <div
                                    className="
                                        col-span-full text-center rounded-2xl px-4 py-6 text-xs
                                        border bg-white
                                        border-[#E2D7C8] text-slate-600
                                        dark:border-[#452103] dark:bg-[#141B41] dark:text-slate-400
                                    "
                                >
                                    <p className="font-medium text-[#141B41] dark:text-slate-200 mb-1">
                                        {search ? "No matching projects." : "No projects yet."}
                                    </p>
                                    <p>{search ? "Try a different search term." : "Start by creating your first project."}</p>
                                </div>
                            )}
                        </section>
                    )}
                </div>
            </div>

            {/* Onboarding Dialog - ALWAYS shows for users with 0 projects */}
            {showOnboarding && (
                <OnboardingDialog
                    userName={user?.full_name}
                    onCreateProject={handleCreateProject}
                />
            )}
        </>
    );
}