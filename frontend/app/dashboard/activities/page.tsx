// app/dashboard/activities/page.tsx
"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getToken } from "@/app/lib/apiClient";

type DashboardActivity = {
    id: string;
    project_id: string;
    project_name: string;
    activity_id: string;
    activity_name: string;
    scheduled_date: string; // ISO
    start_time: string | null;
    end_time: string | null;
    status: string;
};

const STATUS_COLORS: Record<string, string> = {
    planned: "#FFC857",
    in_progress: "#177E89",
    completed: "#2E7D32",
    canceled: "#9E9E9E",
};

function formatDate(iso: string) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString();
}

function formatTime(t: string | null) {
    if (!t) return "";
    // assume "HH:MM:SS" or "HH:MM"
    return t.slice(0, 5);
}

export default function ActivitiesDashboardPage() {
    const router = useRouter();
    const [activities, setActivities] = useState<DashboardActivity[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        const token = getToken();
        if (!token) {
            router.push("/login");
            return;
        }

        let cancelled = false;

        async function loadActivities() {
            try {
                setLoading(true);
                setError(null);

                const apiBase =
                    process.env.NEXT_PUBLIC_API_BASE_URL ?? "";

                const res = await fetch(
                    `${apiBase}/dashboard/activities/today`,
                    {
                        headers: {
                            Authorization: `Bearer ${token}`,
                        },
                    }
                );

                if (!res.ok) {
                    const txt = await res.text();
                    console.error(
                        "[Dashboard/Activities] backend error:",
                        res.status,
                        txt
                    );
                    throw new Error("Failed to load activities");
                }

                const data: DashboardActivity[] = await res.json();
                if (cancelled) return;

                setActivities(data);
            } catch (err: any) {
                if (cancelled) return;
                console.error("[Dashboard/Activities] error", err);
                setError("Could not load today’s activities.");
            } finally {
                if (!cancelled) setLoading(false);
            }
        }

        loadActivities();

        return () => {
            cancelled = true;
        };
    }, [router]);

    return (
        <div className="flex w-full justify-center px-3 md:px-8 py-6 md:py-8">
            <div
                className="
                    w-full max-w-6xl rounded-3xl p-6 md:p-8 shadow-xl
                    border-2 border-[#E2D7C8] bg-white/95
                    dark:border-2 dark:border-[#452103] dark:bg-[#141B41]/95
                "
            >
                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 mb-4">
                    <div>
                        <p className="text-[11px] uppercase tracking-[0.22em] text-[#452103] dark:text-[#FFC857]/90 mb-1">
                            Dashboard · Activities
                        </p>
                        <h1 className="text-lg md:text-xl font-semibold text-[#141B41] dark:text-slate-50">
                            Today&apos;s scheduled work
                        </h1>
                        <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1">
                            Live view of activities scheduled for your projects
                            today. Use this to see where crews and trades are
                            meant to be.
                        </p>
                    </div>

                    <button
                        type="button"
                        onClick={() => router.push("/dashboard")}
                        className="
                            self-start md:self-auto text-[11px] px-3 py-1.5 rounded-2xl
                            border-2 border-[#E2D7C8] bg-white text-[#141B41]
                            hover:bg-[#177E89]/10 hover:border-[#177E89]/60
                            dark:border-2 dark:border-slate-700 dark:bg-[#141B41] dark:text-slate-100
                            dark:hover:bg-[#177E89]/25 dark:hover:border-[#177E89]/70
                            transition-colors
                        "
                    >
                        ← Back to main dashboard
                    </button>
                </div>

                {error && (
                    <p className="mb-3 text-[11px] text-[#FC814A] dark:text-[#FC814A]">
                        {error}
                    </p>
                )}

                {loading ? (
                    <p className="text-[11px] text-slate-600 dark:text-slate-400">
                        Loading today&apos;s activities…
                    </p>
                ) : activities.length === 0 ? (
                    <div
                        className="
                            mt-2 rounded-2xl border-2 border-[#E2D7C8] bg-white px-4 py-4
                            dark:border-2 dark:border-[#452103] dark:bg-[#141B41]
                        "
                    >
                        <p className="text-xs font-medium text-[#141B41] dark:text-slate-100 mb-1">
                            No activities scheduled for today.
                        </p>
                        <p className="text-[11px] text-slate-600 dark:text-slate-400">
                            Once you start scheduling work on your projects,
                            those tasks will appear here automatically.
                        </p>
                    </div>
                ) : (
                    <div
                        className="
                            mt-2 rounded-2xl border-2 border-[#E2D7C8] bg-white
                            dark:border-2 dark:border-[#452103] dark:bg-[#141B41]
                            overflow-hidden
                        "
                    >
                        <div className="overflow-x-auto">
                            <table className="min-w-full text-xs">
                                <thead className="bg-[#FDFBF7] dark:bg-slate-800">
                                    <tr className="text-[11px] text-slate-600 dark:text-slate-300">
                                        <th className="px-4 py-2 text-left">
                                            Project
                                        </th>
                                        <th className="px-4 py-2 text-left">
                                            Activity
                                        </th>
                                        <th className="px-4 py-2 text-left">
                                            Status
                                        </th>
                                        <th className="px-4 py-2 text-left">
                                            Date
                                        </th>
                                        <th className="px-4 py-2 text-left">
                                            Time
                                        </th>
                                        <th className="px-4 py-2 text-right">
                                            Open
                                        </th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {activities.map((a) => {
                                        const statusKey =
                                            a.status?.toLowerCase() ?? "planned";
                                        const color =
                                            STATUS_COLORS[statusKey] ??
                                            "#177E89";

                                        return (
                                            <tr
                                                key={a.id}
                                                className="border-t border-[#E2D7C8]/70 dark:border-slate-700"
                                            >
                                                <td className="px-4 py-2 align-top">
                                                    <div className="flex items-center gap-2">
                                                        <span
                                                            className="h-2 w-2 rounded-full"
                                                            style={{
                                                                backgroundColor:
                                                                    color,
                                                            }}
                                                        />
                                                        <div>
                                                            <p className="text-xs text-[#141B41] dark:text-slate-100">
                                                                {a.project_name}
                                                            </p>
                                                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                                                #{a.project_id.slice(
                                                                    0,
                                                                    8
                                                                )}
                                                            </p>
                                                        </div>
                                                    </div>
                                                </td>
                                                <td className="px-4 py-2 align-top">
                                                    <p className="text-xs text-[#141B41] dark:text-slate-100">
                                                        {a.activity_name}
                                                    </p>
                                                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                                        #{a.activity_id.slice(
                                                            0,
                                                            8
                                                        )}
                                                    </p>
                                                </td>
                                                <td className="px-4 py-2 align-top">
                                                    <span
                                                        className="
                                                            inline-flex items-center px-2 py-0.5 rounded-full text-[10px]
                                                            border
                                                        "
                                                        style={{
                                                            borderColor: color,
                                                            color,
                                                        }}
                                                    >
                                                        {a.status}
                                                    </span>
                                                </td>
                                                <td className="px-4 py-2 align-top">
                                                    <span className="text-[11px] text-slate-700 dark:text-slate-200">
                                                        {formatDate(
                                                            a.scheduled_date
                                                        )}
                                                    </span>
                                                </td>
                                                <td className="px-4 py-2 align-top">
                                                    <span className="text-[11px] text-slate-700 dark:text-slate-200">
                                                        {formatTime(
                                                            a.start_time
                                                        )}
                                                        {a.end_time
                                                            ? ` – ${formatTime(
                                                                a.end_time
                                                            )}`
                                                            : ""}
                                                    </span>
                                                </td>
                                                <td className="px-4 py-2 align-top text-right">
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            router.push(
                                                                `/projects/${a.project_id}`
                                                            )
                                                        }
                                                        className="
                                                            text-[11px] px-3 py-1 rounded-2xl
                                                            border-2 border-[#E2D7C8] bg-white text-[#141B41]
                                                            hover:bg-[#177E89]/10 hover:border-[#177E89]/60
                                                            dark:border-2 dark:border-slate-700 dark:bg-[#141B41] dark:text-slate-100
                                                            dark:hover:bg-[#177E89]/25 dark:hover:border-[#177E89]/70
                                                            transition-colors
                                                        "
                                                    >
                                                        View project
                                                    </button>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
