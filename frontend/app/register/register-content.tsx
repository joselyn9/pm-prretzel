"use client";

import { useState, useMemo, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
    registerUser,
    type RegisterPayload,
    LANGUAGE_OPTIONS,
    type LanguageCode,
    fetchProjectById,
    saveToken,
} from "@/app/lib/apiClient";

type JoinMode = "creator" | "member" | "contractor" | null;

type ExtendedRegisterPayload = RegisterPayload & {
    join_mode?: "creator" | "member" | "contractor";
    project_id?: string;
    activity_id?: string;
    avatar_url?: string;
};

export default function RegisterContent() {
    const router = useRouter();
    const searchParams = useSearchParams();

    // --- Invite context from query params ---
    const joinMode: JoinMode = useMemo(() => {
        const modeParam = (searchParams.get("mode") || "").toLowerCase();
        if (modeParam === "member" || modeParam === "contractor") {
            return modeParam;
        }
        return "creator";
    }, [searchParams]);

    const projectId = searchParams.get("projectId") || undefined;
    const activityId =
        joinMode === "contractor"
            ? searchParams.get("activityId") || undefined
            : undefined;

    const isInviteFlow = joinMode === "member" || joinMode === "contractor";

    const [form, setForm] = useState<
        (RegisterPayload & { confirm: string; avatar_url: string })
    >({
        email: "",
        phone_number: "",
        full_name: "",
        company_name: "",
        password: "",
        confirm: "",
        avatar_url: "",
        preferred_language: "en",
    });

    const [isSubmitting, setIsSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Project invite info
    const [projectInfo, setProjectInfo] = useState<any | null>(null);
    const [isLoadingProject, setIsLoadingProject] = useState(false);
    const [projectError, setProjectError] = useState<string | null>(null);

    // Load project details for invite links so we can show name + owner
    useEffect(() => {
        if (!isInviteFlow || !projectId) return;

        let cancelled = false;

        async function loadProject() {
            try {
                setIsLoadingProject(true);
                setProjectError(null);

                const proj = await fetchProjectById(projectId!);
                if (!cancelled) {
                    setProjectInfo(proj);
                }
            } catch (err: any) {
                console.error("Failed to load project for invite:", err);
                if (!cancelled) {
                    setProjectError("Could not load project details.");
                }
            } finally {
                if (!cancelled) {
                    setIsLoadingProject(false);
                }
            }
        }

        loadProject();

        return () => {
            cancelled = true;
        };
    }, [isInviteFlow, projectId]);

    const ownerName = useMemo(() => {
        if (!projectInfo) return null;

        // Adjust these fields to match your Project DTO
        return (
            projectInfo.owner_full_name ??
            projectInfo.ownerName ??
            projectInfo.project_owner_name ??
            projectInfo.created_by_name ??
            null
        );
    }, [projectInfo]);

    function updateField<K extends keyof typeof form>(key: K, value: string) {
        setForm((prev) => ({ ...prev, [key]: value }));
    }

    function validateForm(): string | null {
        if (!form.email && !form.phone_number) {
            return "Please provide either an email or a mobile phone.";
        }

        const password = form.password || "";

        // Length 8–12
        if (password.length < 8 || password.length > 12) {
            return "Password must be 8–12 characters long.";
        }

        // Must contain uppercase, lowercase, number, special
        const upper = /[A-Z]/;
        const lower = /[a-z]/;
        const number = /[0-9]/;
        const special = /[^A-Za-z0-9]/;

        if (!upper.test(password)) {
            return "Password must contain at least one uppercase letter.";
        }
        if (!lower.test(password)) {
            return "Password must contain at least one lowercase letter.";
        }
        if (!number.test(password)) {
            return "Password must contain at least one number.";
        }
        if (!special.test(password)) {
            return "Password must contain at least one special character.";
        }

        if (form.password !== form.confirm) {
            return "Passwords do not match.";
        }

        // Normalize optional fields to strings before trim
        const businessName = (form.company_name ?? "").trim();
        const phone = (form.phone_number ?? "").trim();
        const avatar = (form.avatar_url ?? "").trim();

        if (isInviteFlow) {
            if (!businessName) {
                return "Business name is required for invited users.";
            }
            if (!phone) {
                return "Mobile phone is required for invited users.";
            }
            if (!avatar) {
                return "Profile picture URL is required for invited users.";
            }
        }

        return null;
    }

    async function handleSubmit(e: React.FormEvent) {
        e.preventDefault();
        setError(null);

        const validationError = validateForm();
        if (validationError) {
            setError(validationError);
            return;
        }

        setIsSubmitting(true);

        try {
            const basePayload: RegisterPayload = {
                email: form.email || undefined,
                phone_number: form.phone_number || undefined,
                full_name: form.full_name || undefined,
                company_name: form.company_name || undefined,
                password: form.password,
                preferred_language: (form.preferred_language as LanguageCode) || "en",
            };

            const payload: ExtendedRegisterPayload = {
                ...basePayload,
                join_mode: joinMode || undefined,
                ...(projectId ? { project_id: projectId } : {}),
                ...(activityId ? { activity_id: activityId } : {}),
                avatar_url: form.avatar_url || undefined,
            };

            const result = await registerUser(payload);

            if (typeof window !== "undefined" && result?.access_token) {
                saveToken(result.access_token);
            }

            if (projectId) {
                router.push(`/projects/${projectId}`);
            } else {
                router.push("/settings");
            }
        } catch (err: any) {
            console.error(err);
            setError(err?.message ?? "Failed to create account.");
        } finally {
            setIsSubmitting(false);
        }
    }

    const headerTitle = useMemo(() => {
        if (joinMode === "member") return "Join project";
        if (joinMode === "contractor") return "Join as contractor";
        return "Create account";
    }, [joinMode]);

    const headerSubtitle = useMemo(() => {
        if (joinMode === "member") {
            return "You’ve been invited to join a project on Project Pretzel. Finish setting up your account.";
        }
        if (joinMode === "contractor") {
            return "You’ve been invited to work on a specific activity. Add your business details so the PM can coordinate work.";
        }
        return "Set up your login so you can manage projects and AI assistants.";
    }, [joinMode]);

    const inviteBadgeText = useMemo(() => {
        if (!isInviteFlow || !projectId) return null;
        if (joinMode === "contractor") {
            return `Invite link • Contractor • Project ${projectId.slice(0, 8)}…`;
        }
        return `Invite link • Team member • Project ${projectId.slice(0, 8)}…`;
    }, [isInviteFlow, joinMode, projectId]);

    return (
        <div
            className="
                min-h-screen flex items-center justify-center px-4
                bg-[#FDFBF7] text-[#141B41]
                dark:bg-[#141B41] dark:text-slate-50
            "
        >
            <div
                className="
                    w-full max-w-md rounded-3xl p-6 shadow-xl
                    border border-[#E2D7C8] bg-white
                    dark:border-[#452103] dark:bg-[#141B41]/95
                "
            >
                <div className="mb-4 text-center">
                    <p
                        className="
                            text-[10px] uppercase tracking-[0.25em]
                            text-[#452103]
                            dark:text-[#FFC857]
                        "
                    >
                        Project Pretzel
                    </p>

                    <h1 className="text-lg font-semibold mt-1">{headerTitle}</h1>

                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                        {headerSubtitle}
                    </p>

                    {inviteBadgeText && (
                        <div className="mt-3 inline-flex items-center rounded-full border border-[#177E89]/40 bg-[#177E89]/5 px-3 py-1 text-[10px] text-[#177E89] dark:border-[#FFC857]/40 dark:bg-[#141B41] dark:text-[#FFC857]">
                            {inviteBadgeText}
                        </div>
                    )}
                </div>

                {/* Project invite highlight card */}
                {isInviteFlow && (
                    <div
                        className="
                            mb-5 rounded-2xl border border-[#177E89]/50 bg-[#177E89]/5
                            px-4 py-3 text-left
                            dark:border-[#FFC857]/60 dark:bg-[#141B41]
                        "
                    >
                        <p
                            className="
                                text-[10px] uppercase tracking-[0.18em]
                                text-[#177E89] dark:text-[#FFC857]
                            "
                        >
                            Project invitation
                        </p>

                        <p className="mt-1 text-sm font-semibold text-[#141B41] dark:text-slate-50">
                            {projectInfo?.name ??
                                (projectId
                                    ? `Project ${projectId.slice(0, 8)}…`
                                    : "Project")}
                        </p>

                        {ownerName && (
                            <p className="text-xs text-slate-700 dark:text-slate-300 mt-1">
                                Invited by{" "}
                                <span className="font-semibold">{ownerName}</span>
                            </p>
                        )}

                        {!ownerName && !isLoadingProject && (
                            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                                You’ve been invited to join this project as a team
                                member.
                            </p>
                        )}

                        {isLoadingProject && (
                            <p className="text-xs text-slate-500 dark:text-slate-500 mt-1">
                                Loading project details…
                            </p>
                        )}

                        {projectError && (
                            <p className="text-xs text-[#FC814A] dark:text-[#FC814A] mt-1">
                                {projectError}
                            </p>
                        )}
                    </div>
                )}

                {/* Google sign-up stub (hook up later) */}
                <div className="mb-4">
                    <button
                        type="button"
                        className="
                            w-full rounded-xl text-sm font-medium py-2 mb-2
                            border border-[#E2D7C8] bg-white text-[#141B41]
                            hover:bg-[#FDFBF7]
                            dark:border-slate-700 dark:bg-[#141B41] dark:text-slate-50 dark:hover:bg-[#141B41]/80
                        "
                        onClick={() => alert("Google sign-up coming soon")}
                    >
                        Continue with Google
                    </button>
                    <div className="flex items-center gap-2">
                        <div className="h-px flex-1 bg-[#E2D7C8] dark:bg-slate-700" />
                        <span className="text-[10px] uppercase tracking-[0.18em] text-slate-400">
                            or email
                        </span>
                        <div className="h-px flex-1 bg-[#E2D7C8] dark:bg-slate-700" />
                    </div>
                </div>

                <form onSubmit={handleSubmit} className="space-y-3">
                    {/* Full Name */}
                    <div className="space-y-1">
                        <label className="text-xs text-[#141B41] dark:text-slate-300">
                            Full name
                        </label>
                        <input
                            type="text"
                            className="
                                w-full rounded-xl px-3 py-2 text-sm
                                bg-white border border-[#E2D7C8] text-[#141B41]
                                placeholder:text-slate-400
                                focus:outline-none focus:ring-2 focus:ring-[#177E89]
                                dark:bg-[#141B41] dark:border-slate-700 dark:text-slate-50
                                dark:placeholder:text-slate-500 dark:focus:ring-[#FFC857]
                            "
                            value={form.full_name}
                            onChange={(e) => updateField("full_name", e.target.value)}
                            placeholder="Jane Doe"
                        />
                    </div>

                    {/* Business Name / Company */}
                    <div className="space-y-1">
                        <label className="text-xs text-[#141B41] dark:text-slate-300 flex items-center justify-between">
                            <span>Business name</span>
                            {isInviteFlow && (
                                <span className="text-[10px] text-[#FC814A]">
                                    Required for invites
                                </span>
                            )}
                        </label>
                        <input
                            type="text"
                            className="
                                w-full rounded-xl px-3 py-2 text-sm
                                bg-white border border-[#E2D7C8] text-[#141B41]
                                placeholder:text-slate-400
                                focus:outline-none focus:ring-2 focus:ring-[#177E89]
                                dark:bg-[#141B41] dark:border-slate-700 dark:text-slate-50
                                dark:placeholder:text-slate-500 dark:focus:ring-[#FFC857]
                            "
                            value={form.company_name}
                            onChange={(e) =>
                                updateField("company_name", e.target.value)
                            }
                            placeholder="Harleywood Carpentry LLC"
                        />
                    </div>

                    {/* Email */}
                    <div className="space-y-1">
                        <label className="text-xs text-[#141B41] dark:text-slate-300">
                            Email
                        </label>
                        <input
                            type="email"
                            className="
                                w-full rounded-xl px-3 py-2 text-sm
                                bg-white border border-[#E2D7C8] text-[#141B41]
                                placeholder:text-slate-400
                                focus:outline-none focus:ring-2 focus:ring-[#177E89]
                                dark:bg-[#141B41] dark:border-slate-700 dark:text-slate-50
                                dark:placeholder:text-slate-500 dark:focus:ring-[#FFC857]
                            "
                            placeholder="you@example.com"
                            value={form.email}
                            onChange={(e) => updateField("email", e.target.value)}
                        />
                        <p className="text-[10px] text-slate-500 dark:text-slate-500">
                            You can use either email or mobile to sign in.
                        </p>
                    </div>

                    {/* Mobile Phone */}
                    <div className="space-y-1">
                        <label className="text-xs text-[#141B41] dark:text-slate-300 flex items-center justify-between">
                            <span>Mobile phone</span>
                            {isInviteFlow && (
                                <span className="text-[10px] text-[#FC814A]">
                                    Required for invites
                                </span>
                            )}
                        </label>
                        <input
                            type="tel"
                            className="
                                w-full rounded-xl px-3 py-2 text-sm
                                bg-white border border-[#E2D7C8] text-[#141B41]
                                placeholder:text-slate-400
                                focus:outline-none focus:ring-2 focus:ring-[#177E89]
                                dark:bg-[#141B41] dark:border-slate-700 dark:text-slate-50
                                dark:placeholder:text-slate-500 dark:focus:ring-[#FFC857]
                            "
                            value={form.phone_number}
                            onChange={(e) =>
                                updateField("phone_number", e.target.value)
                            }
                            placeholder="(555) 555-5555"
                        />
                    </div>

                    {/* Profile Picture URL */}
                    <div className="space-y-1">
                        <label className="text-xs text-[#141B41] dark:text-slate-300 flex items-center justify-between">
                            <span>Profile picture URL</span>
                            {isInviteFlow && (
                                <span className="text-[10px] text-[#FC814A]">
                                    Required for invites
                                </span>
                            )}
                        </label>
                        <input
                            type="url"
                            className="
                                w-full rounded-xl px-3 py-2 text-sm
                                bg-white border border-[#E2D7C8] text-[#141B41]
                                placeholder:text-slate-400
                                focus:outline-none focus:ring-2 focus:ring-[#177E89]
                                dark:bg-[#141B41] dark:border-slate-700 dark:text-slate-50
                                dark:placeholder:text-slate-500 dark:focus:ring-[#FFC857]
                            "
                            value={form.avatar_url}
                            onChange={(e) =>
                                updateField("avatar_url", e.target.value)
                            }
                            placeholder="https://..."
                        />
                        <p className="text-[10px] text-slate-500 dark:text-slate-500">
                            We’ll use this for your avatar in project timelines and
                            activity views.
                        </p>
                    </div>

                    {/* Preferred Language */}
                    <div className="space-y-1">
                        <label className="text-xs text-[#141B41] dark:text-slate-300 flex items-center justify-between">
                            <span>Preferred language</span>
                            <span className="text-[10px] text-slate-500">
                                Used for UI + chat translations
                            </span>
                        </label>
                        <select
                            className="
                                w-full rounded-xl px-3 py-2 text-sm
                                bg-white border border-[#E2D7C8] text-[#141B41]
                                focus:outline-none focus:ring-2 focus:ring-[#177E89]
                                dark:bg-[#141B41] dark:border-slate-700 dark:text-slate-50
                                dark:focus:ring-[#FFC857]
                            "
                            value={form.preferred_language}
                            onChange={(e) =>
                                updateField("preferred_language", e.target.value)
                            }
                        >
                            {LANGUAGE_OPTIONS.map((lang) => (
                                <option key={lang.code} value={lang.code}>
                                    {lang.label}
                                </option>
                            ))}
                        </select>
                    </div>

                    {/* Password */}
                    <div className="space-y-1">
                        <label className="text-xs text-[#141B41] dark:text-slate-300">
                            Password
                        </label>
                        <input
                            type="password"
                            className="
                                w-full rounded-xl px-3 py-2 text-sm
                                bg-white border border-[#E2D7C8] text-[#141B41]
                                placeholder:text-slate-400
                                focus:outline-none focus:ring-2 focus:ring-[#177E89]
                                dark:bg-[#141B41] dark:border-slate-700 dark:text-slate-50
                                dark:placeholder:text-slate-500 dark:focus:ring-[#FFC857]
                            "
                            value={form.password}
                            onChange={(e) =>
                                updateField("password", e.target.value)
                            }
                            placeholder="8–12 chars, 1 capital, 1 number, 1 special"
                        />
                    </div>

                    {/* Confirm */}
                    <div className="space-y-1">
                        <label className="text-xs text-[#141B41] dark:text-slate-300">
                            Confirm password
                        </label>
                        <input
                            type="password"
                            className="
                                w-full rounded-xl px-3 py-2 text-sm
                                bg-white border border-[#E2D7C8] text-[#141B41]
                                placeholder:text-slate-400
                                focus:outline-none focus:ring-2 focus:ring-[#177E89]
                                dark:bg-[#141B41] dark:border-slate-700 dark:text-slate-50
                                dark:placeholder:text-slate-500 dark:focus:ring-[#FFC857]
                            "
                            value={form.confirm}
                            onChange={(e) =>
                                updateField("confirm", e.target.value)
                            }
                        />
                    </div>

                    {error && (
                        <p className="text-xs text-[#FC814A] dark:text-[#FC814A]">
                            {error}
                        </p>
                    )}

                    <button
                        type="submit"
                        disabled={isSubmitting}
                        className="
                            w-full rounded-xl text-sm font-semibold py-2 mt-1 shadow
                            bg-[#FFC857] text-[#141B41] hover:bg-[#FC814A]
                            disabled:opacity-60 disabled:cursor-not-allowed
                        "
                    >
                        {isSubmitting ? "Creating account…" : "Continue"}
                    </button>
                </form>

                <div className="mt-4 text-center">
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                        Already have an account?{" "}
                        <button
                            type="button"
                            onClick={() => router.push("/login")}
                            className="
                                text-[#177E89] hover:text-[#FC814A]
                                dark:text-[#FFC857] dark:hover:text-[#FC814A]
                                underline underline-offset-2
                            "
                        >
                            Sign in
                        </button>
                    </p>
                </div>
            </div>
        </div>
    );
}