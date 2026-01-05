// app/projects/new/page.tsx
"use client";

import { getToken } from "@/app/lib/apiClient";
import { useState } from "react";
import { useRouter } from "next/navigation";

type ProjectType =
    | "NewBuild"
    | "MajorRenovation"
    | "MinorRenovation"
    | "CommercialFitOut";

type ZoningPrecheck = {
    status: "pending" | "completed" | "error";
    zoning_code?: string;
    jurisdiction?: string;
    likely_permits?: string[];
    note?: string;
};

type ProjectIntake = {
    address: {
        line1: string;
        line2?: string;
        city: string;
        state: string;
        postal_code: string;
    };
    zoning_precheck?: ZoningPrecheck;
    project_type: ProjectType;
    project_name_suggested: string;
    project_name_final: string;
    intake_method: "UploadDocuments" | "ManualTimeline";
    timeline_docs_uploaded?: boolean;
    restraints_docs_uploaded?: boolean;
    notes?: string;
    // 🔹 new: captured in Step 2 after zoning precheck
    end_date?: string | null; // YYYY-MM-DD
};

type Step = 1 | 2 | 3;

export default function NewProjectPage() {
    const router = useRouter();

    const [step, setStep] = useState<Step>(1);

    const [addressLine1, setAddressLine1] = useState("");
    const [addressLine2, setAddressLine2] = useState("");
    const [city, setCity] = useState("");
    const [state, setState] = useState("");
    const [postalCode, setPostalCode] = useState("");

    const [projectName, setProjectName] = useState("");
    const [projectType, setProjectType] = useState<ProjectType>("NewBuild");

    // 🔹 new: target end date for the project
    const [projectEndDate, setProjectEndDate] = useState("");

    const [intakeMethod, setIntakeMethod] = useState<
        "UploadDocuments" | "ManualTimeline"
    >("UploadDocuments");

    const [isSubmitting, setIsSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Zoning pre-check state
    const [zoningLoading, setZoningLoading] = useState(false);
    const [zoningError, setZoningError] = useState<string | null>(null);
    const [zoningPrecheck, setZoningPrecheck] = useState<ZoningPrecheck>({
        status: "pending",
    });

    const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL;
    if (!API_BASE_URL) throw new Error("NEXT_PUBLIC_API_BASE_URL not set!");

    // Build the single intake JSON document
    const buildIntakeDocument = (): ProjectIntake => {
        const suggestedName =
            addressLine1.trim() !== "" ? addressLine1.trim() : "New Project";

        const zoningBlock: ZoningPrecheck =
            zoningPrecheck.status === "completed"
                ? zoningPrecheck
                : { status: "pending" };

        return {
            address: {
                line1: addressLine1.trim(),
                line2: addressLine2.trim() || undefined,
                city: city.trim(),
                state: state.trim(),
                postal_code: postalCode.trim(),
            },
            zoning_precheck: zoningBlock,
            project_type: projectType,
            project_name_suggested: suggestedName,
            project_name_final: projectName.trim() || suggestedName,
            intake_method: intakeMethod,
            timeline_docs_uploaded: false,
            restraints_docs_uploaded: false,
            notes: undefined,
            // 🔹 pass through to backend + RAG intake
            end_date: projectEndDate || null,
        };
    };

    const canGoNextFromStep1 = (): boolean => {
        return (
            addressLine1.trim().length > 0 &&
            city.trim().length > 0 &&
            state.trim().length > 0 &&
            postalCode.trim().length > 0
        );
    };

    const handleNextFromStep1 = () => {
        if (!canGoNextFromStep1()) return;

        if (!projectName.trim() && addressLine1.trim()) {
            setProjectName(addressLine1.trim());
        }

        setStep(2);
    };

    // Call backend zoning endpoint
    const handleZoningPrecheck = async () => {
        if (!canGoNextFromStep1()) return;

        setZoningLoading(true);
        setZoningError(null);

        try {
            const res = await fetch(`${API_BASE_URL}/api/zoning/lookup`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    address_line1: addressLine1.trim(),
                    address_line2: addressLine2.trim() || null,
                    city: city.trim(),
                    state: state.trim(),
                    postal_code: postalCode.trim(),
                }),
            });

            if (!res.ok) {
                const text = await res.text();
                console.error("[Zoning] lookup error:", text);
                setZoningPrecheck({ status: "error" });
                setZoningError("Unable to fetch zoning info. You can still continue.");
                return;
            }

            const data = await res.json();

            setZoningPrecheck({
                status: "completed",
                zoning_code: data.zoning_code,
                jurisdiction: data.jurisdiction,
                likely_permits: data.likely_permits,
                note: data.note,
            });
        } catch (err: any) {
            console.error(err);
            setZoningPrecheck({ status: "error" });
            setZoningError("Something went wrong fetching zoning info.");
        } finally {
            setZoningLoading(false);
        }
    };

    const handleSubmit = async () => {
        setError(null);
        setIsSubmitting(true);

        try {
            const intakeDoc = buildIntakeDocument();

            // Get JWT from localStorage
            const token = getToken();
            if (!token) {
                throw new Error("Not authenticated – please sign in again.");
            }

            // 1) Create the project itself
            const createRes = await fetch(`${API_BASE_URL}/api/projects`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({
                    // Let backend infer name/description if needed, but we pass the richer structure
                    project_name_final: intakeDoc.project_name_final,
                    address: intakeDoc.address,
                    project_type: intakeDoc.project_type,
                    end_date: intakeDoc.end_date, // YYYY-MM-DD or null
                }),
            });

            if (!createRes.ok) {
                const text = await createRes.text();
                console.error("[NewProject] create project error:", text);
                throw new Error("Failed to create project");
            }

            const project = await createRes.json();
            const projectId = project.id as string;

            // 2) Send the intake JSON doc for RAG
            const intakeRes = await fetch(
                `${API_BASE_URL}/api/projects/${projectId}/intake`,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        Authorization: `Bearer ${token}`,
                    },
                    body: JSON.stringify(intakeDoc),
                }
            );

            if (!intakeRes.ok) {
                const text = await intakeRes.text();
                console.error("[NewProject] intake save error:", text);
                throw new Error("Failed to save project intake document");
            }

            // 3) Navigate to the AI-powered review screen
            router.push(`/projects/${projectId}/review`);
        } catch (err: any) {
            console.error(err);
            setError(err?.message ?? "Something went wrong creating the project.");
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div className="flex w-full justify-center px-3 md:px-8 py-6 md:py-8 bg-[#FDFBF7] dark:bg-[#141B41]">
            <div className="w-full max-w-3xl rounded-3xl border border-[#E2D7C8] dark:border-[#452103] bg-white dark:bg-[#141B41]/95 shadow-xl p-6 md:p-8">
                {/* Header */}
                <div className="flex items-start justify-between gap-4 mb-4">
                    <div>
                        <p className="text-[11px] uppercase tracking-[0.22em] text-[#452103]/90 dark:text-[#FFC857]/80 mb-1">
                            New project
                        </p>
                        <h1 className="text-lg font-semibold text-[#141B41] dark:text-slate-50">
                            Let&apos;s set up your job
                        </h1>
                        <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                            We&apos;ll start with the address, then confirm the project name,
                            type, and target end date.
                        </p>
                    </div>

                    <div className="flex flex-col items-end gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                        <span>Step {step} of 3</span>
                        <div className="flex gap-1">
                            {[1, 2, 3].map((s) => (
                                <div
                                    key={s}
                                    className={`h-1.5 w-6 rounded-full ${s <= step
                                        ? "bg-[#177E89]"
                                        : "bg-slate-200 dark:bg-slate-700"
                                        }`}
                                />
                            ))}
                        </div>
                    </div>
                </div>

                {error && (
                    <div className="mb-4 text-xs rounded-2xl px-3 py-2 border border-[#FC814A]/60 bg-[#FC814A]/5 text-[#B04121] dark:border-[#FC814A] dark:bg-[#FC814A]/10 dark:text-[#FFC857]">
                        {error}
                    </div>
                )}

                {/* STEP 1 – Address + Zoning Pre-Check */}
                {step === 1 && (
                    <div className="space-y-4">
                        <h2 className="text-sm font-semibold text-[#141B41] dark:text-slate-50">
                            Where is this project located?
                        </h2>
                        <p className="text-xs text-slate-600 dark:text-slate-400">
                            We&apos;ll use the address to pull weather, zoning, and permit
                            hints for this job.
                        </p>

                        <div className="space-y-3 mt-2">
                            <div>
                                <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                                    Address line 1
                                </label>
                                <input
                                    value={addressLine1}
                                    onChange={(e) => setAddressLine1(e.target.value)}
                                    placeholder="123 Main St"
                                    className="
                                        w-full rounded-2xl border px-3 py-2 text-xs
                                        border-[#E2D7C8] bg-white text-[#141B41]
                                        focus:outline-none focus:ring-2 focus:ring-[#177E89]/40
                                        dark:border-[#452103] dark:bg-[#141B41] dark:text-slate-100
                                    "
                                />
                            </div>

                            <div>
                                <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                                    Address line 2 (optional)
                                </label>
                                <input
                                    value={addressLine2}
                                    onChange={(e) => setAddressLine2(e.target.value)}
                                    placeholder="Apt, Suite, Building"
                                    className="
                                        w-full rounded-2xl border px-3 py-2 text-xs
                                        border-[#E2D7C8] bg-white text-[#141B41]
                                        focus:outline-none focus:ring-2 focus:ring-[#177E89]/40
                                        dark:border-[#452103] dark:bg-[#141B41] dark:text-slate-100
                                    "
                                />
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                <div>
                                    <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                                        City
                                    </label>
                                    <input
                                        value={city}
                                        onChange={(e) => setCity(e.target.value)}
                                        placeholder="Woodstock"
                                        className="
                                            w-full rounded-2xl border px-3 py-2 text-xs
                                            border-[#E2D7C8] bg-white text-[#141B41]
                                            focus:outline-none focus:ring-2 focus:ring-[#177E89]/40
                                            dark:border-[#452103] dark:bg-[#141B41] dark:text-slate-100
                                        "
                                    />
                                </div>
                                <div>
                                    <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                                        State
                                    </label>
                                    <input
                                        value={state}
                                        onChange={(e) => setState(e.target.value)}
                                        placeholder="GA"
                                        className="
                                            w-full rounded-2xl border px-3 py-2 text-xs
                                            border-[#E2D7C8] bg-white text-[#141B41]
                                            focus:outline-none focus:ring-2 focus:ring-[#177E89]/40
                                            dark:border-[#452103] dark:bg-[#141B41] dark:text-slate-100
                                        "
                                    />
                                </div>
                                <div>
                                    <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                                        ZIP
                                    </label>
                                    <input
                                        value={postalCode}
                                        onChange={(e) => setPostalCode(e.target.value)}
                                        placeholder="30188"
                                        className="
                                            w-full rounded-2xl border px-3 py-2 text-xs
                                            border-[#E2D7C8] bg-white text-[#141B41]
                                            focus:outline-none focus:ring-2 focus:ring-[#177E89]/40
                                            dark:border-[#452103] dark:bg-[#141B41] dark:text-slate-100
                                        "
                                    />
                                </div>
                            </div>
                        </div>

                        {/* Zoning Pre-Check UI */}
                        <div className="mt-2 space-y-2">
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    disabled={!canGoNextFromStep1() || zoningLoading}
                                    onClick={handleZoningPrecheck}
                                    className={`
                                        text-xs px-3 py-1.5 rounded-2xl border
                                        ${zoningLoading
                                            ? "border-slate-300 text-slate-400 bg-slate-100 cursor-wait"
                                            : canGoNextFromStep1()
                                                ? "border-[#177E89] text-[#177E89] hover:bg-[#177E89] hover:text-white"
                                                : "border-slate-300 text-slate-400 bg-slate-100 cursor-not-allowed"
                                        }
                                        dark:bg-[#141B41] dark:border-[#452103] dark:text-slate-200
                                    `}
                                >
                                    {zoningLoading
                                        ? "Checking zoning…"
                                        : "Run zoning & permit pre-check"}
                                </button>

                                {zoningPrecheck.status === "completed" && (
                                    <span className="text-[11px] text-[#177E89] dark:text-[#FFC857]">
                                        Zoning info loaded
                                    </span>
                                )}
                            </div>

                            {zoningError && (
                                <p className="text-[11px] text-[#FC814A] dark:text-[#FC814A]">
                                    {zoningError}
                                </p>
                            )}

                            {zoningPrecheck.status === "completed" && (
                                <div
                                    className="
                                        mt-1 rounded-2xl border px-3 py-2 text-[11px]
                                        border-[#E2D7C8] bg-[#FDFBF7]
                                        dark:border-[#452103] dark:bg-[#141B41]
                                    "
                                >
                                    <p className="font-semibold text-[#141B41] dark:text-slate-50 mb-1">
                                        Zoning & permits check
                                    </p>
                                    <p className="text-slate-700 dark:text-slate-300">
                                        Based on{" "}
                                        <span className="font-medium">
                                            {addressLine1}, {city}, {state} {postalCode}
                                        </span>
                                        , this property appears to be zoned{" "}
                                        <span className="font-semibold">
                                            {zoningPrecheck.zoning_code}
                                        </span>{" "}
                                        in{" "}
                                        <span className="font-medium">
                                            {zoningPrecheck.jurisdiction}
                                        </span>
                                        .
                                    </p>
                                    {zoningPrecheck.likely_permits && (
                                        <p className="mt-1 text-slate-700 dark:text-slate-300">
                                            Common permits needed may include:{" "}
                                            <span className="font-medium">
                                                {zoningPrecheck.likely_permits.join(", ")}
                                            </span>
                                            .
                                        </p>
                                    )}
                                    {zoningPrecheck.note && (
                                        <p className="mt-1 text-slate-600 dark:text-slate-400">
                                            {zoningPrecheck.note}
                                        </p>
                                    )}
                                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                                        Does this sound correct? Always verify with the local
                                        jurisdiction before starting work.
                                    </p>
                                </div>
                            )}
                        </div>

                        <div className="mt-4 flex justify-end gap-2">
                            <button
                                disabled={!canGoNextFromStep1()}
                                onClick={handleNextFromStep1}
                                className={`px-4 py-2 rounded-2xl text-xs font-semibold ${canGoNextFromStep1()
                                    ? "bg-[#177E89] text-white hover:bg-[#145E66]"
                                    : "bg-slate-300 text-slate-500 cursor-not-allowed"
                                    }`}
                            >
                                Next: Name, Type & End Date
                            </button>
                        </div>
                    </div>
                )}

                {/* STEP 2 – Name, Type, End Date */}
                {step === 2 && (
                    <div className="space-y-4">
                        <h2 className="text-sm font-semibold text-[#141B41] dark:text-slate-50">
                            Name your project & select type
                        </h2>
                        <p className="text-xs text-slate-600 dark:text-slate-400">
                            We auto-filled the name based on the address—you can tweak it for
                            how your team talks about this job and set a target end date.
                        </p>

                        <div className="space-y-3 mt-2">
                            <div>
                                <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                                    Project name
                                </label>
                                <input
                                    value={projectName}
                                    onChange={(e) => setProjectName(e.target.value)}
                                    placeholder={addressLine1 || "e.g. 123 Main St – New Build"}
                                    className="
                                        w-full rounded-2xl border px-3 py-2 text-xs
                                        border-[#E2D7C8] bg-white text-[#141B41]
                                        focus:outline-none focus:ring-2 focus:ring-[#177E89]/40
                                        dark:border-[#452103] dark:bg-[#141B41] dark:text-slate-100
                                    "
                                />
                                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                                    Suggested:{" "}
                                    <span className="font-medium">
                                        {addressLine1 || "New Project"}
                                    </span>
                                </p>
                            </div>

                            <div>
                                <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                                    Project type
                                </label>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
                                    <ProjectTypeOption
                                        label="New Build"
                                        value="NewBuild"
                                        description="Ground-up construction of a new structure."
                                        selected={projectType === "NewBuild"}
                                        onSelect={setProjectType}
                                    />
                                    <ProjectTypeOption
                                        label="Major Renovation"
                                        value="MajorRenovation"
                                        description="Structural changes, additions, or gut remodel."
                                        selected={projectType === "MajorRenovation"}
                                        onSelect={setProjectType}
                                    />
                                    <ProjectTypeOption
                                        label="Minor Renovation"
                                        value="MinorRenovation"
                                        description="Cosmetic updates, non-structural interior work."
                                        selected={projectType === "MinorRenovation"}
                                        onSelect={setProjectType}
                                    />
                                    <ProjectTypeOption
                                        label="Commercial Interior Fit-Out"
                                        value="CommercialFitOut"
                                        description="Interior build-out of commercial space."
                                        selected={projectType === "CommercialFitOut"}
                                        onSelect={setProjectType}
                                    />
                                </div>
                            </div>

                            <div className="mt-2">
                                <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                                    Target project end date (optional)
                                </label>
                                <input
                                    type="date"
                                    value={projectEndDate}
                                    onChange={(e) => setProjectEndDate(e.target.value)}
                                    className="
                                        w-full rounded-2xl border px-3 py-2 text-xs
                                        border-[#E2D7C8] bg-white text-[#141B41]
                                        focus:outline-none focus:ring-2 focus:ring-[#177E89]/40
                                        dark:border-[#452103] dark:bg-[#141B41] dark:text-slate-100
                                    "
                                />
                                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                                    This helps your AI assistant reason about schedule risk and
                                    weather windows over the life of the project.
                                </p>
                            </div>
                        </div>

                        <div className="mt-4 flex justify-between gap-2">
                            <button
                                onClick={() => setStep(1)}
                                className="
                                    px-3 py-2 rounded-2xl text-xs
                                    border border-[#E2D7C8] bg-white text-[#141B41]
                                    hover:bg-[#FDFBF7]
                                    dark:border-[#452103] dark:bg-[#141B41] dark:text-slate-100
                                "
                            >
                                ← Back
                            </button>

                            <button
                                onClick={() => setStep(3)}
                                className="
                                    px-4 py-2 rounded-2xl text-xs font-semibold
                                    bg-[#177E89] text-white hover:bg-[#145E66]
                                "
                            >
                                Next: How do you want to start?
                            </button>
                        </div>
                    </div>
                )}

                {/* STEP 3 – Intake method */}
                {step === 3 && (
                    <div className="space-y-4">
                        <h2 className="text-sm font-semibold text-[#141B41] dark:text-slate-50">
                            How do you want to add project details?
                        </h2>
                        <p className="text-xs text-slate-600 dark:text-slate-400">
                            You can upload documents for AI analysis or manually build your
                            timeline. Either way, everything you provide becomes one project
                            intel file for your AI assistant.
                        </p>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs mt-2">
                            <button
                                type="button"
                                onClick={() => setIntakeMethod("UploadDocuments")}
                                className={`text-left rounded-2xl border px-3 py-3 ${intakeMethod === "UploadDocuments"
                                    ? "border-[#177E89] bg-[#177E89]/5"
                                    : "border-[#E2D7C8] bg-white dark:border-[#452103] dark:bg-[#141B41]"
                                    }`}
                            >
                                <p className="font-semibold text-[#141B41] dark:text-slate-50 mb-1">
                                    Upload documents for AI analysis
                                </p>
                                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                                    Share proposals, schedules, or scope docs. The AI will break
                                    them into tasks, milestones, and risks.
                                </p>
                            </button>

                            <button
                                type="button"
                                onClick={() => setIntakeMethod("ManualTimeline")}
                                className={`text-left rounded-2xl border px-3 py-3 ${intakeMethod === "ManualTimeline"
                                    ? "border-[#177E89] bg-[#177E89]/5"
                                    : "border-[#E2D7C8] bg-white dark:border-[#452103] dark:bg-[#141B41]"
                                    }`}
                            >
                                <p className="font-semibold text-[#141B41] dark:text-slate-50 mb-1">
                                    Manually build timeline now
                                </p>
                                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                                    Start from a clean slate and enter your activities by hand.
                                    You can still upload documents later.
                                </p>
                            </button>
                        </div>

                        <div className="mt-4 flex justify-between gap-2">
                            <button
                                onClick={() => setStep(2)}
                                className="
                                    px-3 py-2 rounded-2xl text-xs
                                    border border-[#E2D7C8] bg-white text-[#141B41]
                                    hover:bg-[#FDFBF7]
                                    dark:border-[#452103] dark:bg-[#141B41] dark:text-slate-100
                                "
                            >
                                ← Back
                            </button>

                            <button
                                onClick={handleSubmit}
                                disabled={isSubmitting}
                                className="
                                    px-4 py-2 rounded-2xl text-xs font-semibold
                                    bg-[#FFC857] text-[#141B41] hover:bg-[#FC814A]
                                    disabled:opacity-60 disabled:cursor-not-allowed
                                "
                            >
                                {isSubmitting ? "Creating project…" : "Create project"}
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}

type ProjectTypeOptionProps = {
    label: string;
    value: ProjectType;
    description: string;
    selected: boolean;
    onSelect: (t: ProjectType) => void;
};

function ProjectTypeOption({
    label,
    value,
    description,
    selected,
    onSelect,
}: ProjectTypeOptionProps) {
    return (
        <button
            type="button"
            onClick={() => onSelect(value)}
            className={`
                text-left rounded-2xl border px-3 py-2
                ${selected
                    ? "border-[#177E89] bg-[#177E89]/5"
                    : "border-[#E2D7C8] bg-white dark:border-[#452103] dark:bg-[#141B41]"
                }
            `}
        >
            <p className="font-semibold text-[#141B41] dark:text-slate-50 mb-0.5">
                {label}
            </p>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
                {description}
            </p>
        </button>
    );
}
