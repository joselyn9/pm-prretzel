// frontend/app/components/daily-progress.tsx
"use client";

import { useState, useEffect } from "react";
import { CheckCircle2, Circle, Clock } from "lucide-react";

interface DailyProgressProps {
    projectId: string;
    scheduleId: string;
    actualStartDate: string | null;
    isTeamMember: boolean; // Only team members can update
}

interface ProgressStage {
    key: "on_site" | "post_progress" | "done";
    label: string;
    icon: typeof Circle;
    completed: boolean;
    completedAt: string | null;
}

interface DailyProgressData {
    id: string;
    activity_schedule_id: string;
    progress_date: string;
    on_site_at: string | null;
    posted_progress_at: string | null;
    done_at: string | null;
}

export default function DailyProgress({
    projectId,
    scheduleId,
    actualStartDate,
    isTeamMember,
}: DailyProgressProps) {
    const [progress, setProgress] = useState<DailyProgressData | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Check if activity has started
    const hasStarted = actualStartDate !== null;

    // Fetch today's progress
    const fetchProgress = async () => {
        try {
            const token = localStorage.getItem('pretzel_access_token');
            const res = await fetch(
                `/api/projects/${projectId}/activity-schedules/${scheduleId}/daily-progress`,
                {
                    headers: {
                        Authorization: `Bearer ${token}`,
                    },
                }
            );

            if (res.ok) {
                const data = await res.json();
                setProgress(data);
            } else if (res.status === 404) {
                // No progress today yet
                setProgress(null);
            }
        } catch (err) {
            console.error("Failed to fetch progress:", err);
        }
    };

    useEffect(() => {
        if (hasStarted) {
            fetchProgress();
        }
    }, [scheduleId, hasStarted]);

    // Update a progress stage
    const updateStage = async (stage: "on_site" | "post_progress" | "done") => {
        setLoading(true);
        setError(null);

        try {
            const token = localStorage.getItem('pretzel_access_token');
            const res = await fetch(
                `/api/projects/${projectId}/activity-schedules/${scheduleId}/daily-progress`,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        Authorization: `Bearer ${token}`,
                    },
                    body: JSON.stringify({ stage }),
                }
            );

            if (res.ok) {
                const data = await res.json();
                setProgress(data);
            } else {
                const errorData = await res.json().catch(() => null);
                setError(errorData?.detail || "Failed to update progress");
            }
        } catch (err) {
            setError("Failed to update progress");
            console.error(err);
        } finally {
            setLoading(false);
        }
    };

    // Build progress stages
    const stages: ProgressStage[] = [
        {
            key: "on_site",
            label: "On Site",
            icon: Circle,
            completed: !!progress?.on_site_at,
            completedAt: progress?.on_site_at || null,
        },
        {
            key: "post_progress",
            label: "Post Progress",
            icon: Circle,
            completed: !!progress?.posted_progress_at,
            completedAt: progress?.posted_progress_at || null,
        },
        {
            key: "done",
            label: "Done",
            icon: Circle,
            completed: !!progress?.done_at,
            completedAt: progress?.done_at || null,
        },
    ];

    // Determine which stage can be activated next
    const getNextStage = (): "on_site" | "post_progress" | "done" | null => {
        if (!progress?.on_site_at) return "on_site";
        if (!progress?.posted_progress_at) return "post_progress";
        if (!progress?.done_at) return "done";
        return null; // All done
    };

    const nextStage = getNextStage();

    if (!hasStarted) {
        return (
            <div className="rounded-lg border border-gray-200 bg-gray-50 p-6">
                <h3 className="text-lg font-semibold text-gray-900 mb-2">
                    Daily Progress
                </h3>
                <p className="text-sm text-gray-600">
                    Progress tracking will be available once you start this activity.
                </p>
            </div>
        );
    }

    if (!isTeamMember) {
        // Show read-only view for non-team members
        return (
            <div className="rounded-lg border border-gray-200 bg-white p-6">
                <h3 className="text-lg font-semibold text-gray-900 mb-4">
                    Today's Progress
                </h3>
                <div className="space-y-4">
                    {stages.map((stage) => (
                        <div key={stage.key} className="flex items-center gap-3">
                            {stage.completed ? (
                                <CheckCircle2 className="w-5 h-5 text-green-600" />
                            ) : (
                                <Circle className="w-5 h-5 text-gray-300" />
                            )}
                            <span
                                className={`text-sm ${stage.completed
                                    ? "text-gray-900 font-medium"
                                    : "text-gray-400"
                                    }`}
                            >
                                {stage.label}
                            </span>
                            {stage.completedAt && (
                                <span className="text-xs text-gray-500 ml-auto">
                                    {new Date(stage.completedAt).toLocaleTimeString([], {
                                        hour: "2-digit",
                                        minute: "2-digit",
                                    })}
                                </span>
                            )}
                        </div>
                    ))}
                </div>
            </div>
        );
    }

    return (
        <div className="rounded-lg border border-gray-200 bg-white p-6">
            <h3 className="text-lg font-semibold text-gray-900 mb-2">
                Daily Progress
            </h3>
            <p className="text-sm text-gray-600 mb-6">
                Track your progress for today. Complete each stage in order.
            </p>

            {error && (
                <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-md">
                    <p className="text-sm text-red-800">{error}</p>
                </div>
            )}

            {/* Progress Line */}
            <div className="relative mb-8">
                <div className="absolute top-3 left-0 right-0 h-0.5 bg-gray-200" />
                <div
                    className="absolute top-3 left-0 h-0.5 bg-blue-600 transition-all duration-500"
                    style={{
                        width: `${stages.filter((s) => s.completed).length * (100 / stages.length)
                            }%`,
                    }}
                />
                <div className="relative flex justify-between">
                    {stages.map((stage) => (
                        <div key={stage.key} className="flex flex-col items-center">
                            <div
                                className={`w-6 h-6 rounded-full border-2 flex items-center justify-center transition-colors ${stage.completed
                                    ? "bg-blue-600 border-blue-600"
                                    : "bg-white border-gray-300"
                                    }`}
                            >
                                {stage.completed && (
                                    <CheckCircle2 className="w-4 h-4 text-white" />
                                )}
                            </div>
                            <span className="text-xs text-gray-600 mt-2 whitespace-nowrap">
                                {stage.label}
                            </span>
                        </div>
                    ))}
                </div>
            </div>

            {/* Action Buttons */}
            <div className="flex gap-3">
                {stages.map((stage) => {
                    const isNext = stage.key === nextStage;
                    const isCompleted = stage.completed;
                    const isDisabled = !isNext && !isCompleted;

                    return (
                        <button
                            key={stage.key}
                            onClick={() => !isCompleted && isNext && updateStage(stage.key)}
                            disabled={loading || isDisabled || isCompleted}
                            className={`flex-1 px-4 py-3 rounded-lg font-medium text-sm transition-colors ${isCompleted
                                ? "bg-green-50 text-green-700 border border-green-200 cursor-default"
                                : isNext
                                    ? "bg-blue-600 text-white hover:bg-blue-700 active:bg-blue-800"
                                    : "bg-gray-100 text-gray-400 cursor-not-allowed"
                                }`}
                        >
                            {loading && isNext ? (
                                <div className="flex items-center justify-center gap-2">
                                    <Clock className="w-4 h-4 animate-spin" />
                                    <span>Updating...</span>
                                </div>
                            ) : isCompleted ? (
                                <div className="flex items-center justify-center gap-2">
                                    <CheckCircle2 className="w-4 h-4" />
                                    <span>{stage.label}</span>
                                </div>
                            ) : (
                                stage.label
                            )}
                        </button>
                    );
                })}
            </div>

            {nextStage === null && (
                <div className="mt-4 p-3 bg-green-50 border border-green-200 rounded-md">
                    <p className="text-sm text-green-800 font-medium text-center">
                        ✓ All progress stages completed for today!
                    </p>
                </div>
            )}

            {nextStage === "post_progress" && (
                <div className="mt-4 p-3 bg-blue-50 border border-blue-200 rounded-md">
                    <p className="text-xs text-blue-800">
                        <strong>Note:</strong> "Post Progress" requires you to add an update in
                        the project messages thread showing what you accomplished today.
                    </p>
                </div>
            )}
        </div>
    );
}