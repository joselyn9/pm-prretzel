// app/projects/[id]/review/page.tsx
"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";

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
    end_date?: string | null; // YYYY-MM-DD
};

type ProjectIntakeDoc = {
    project_id: string;
    document_id: string;
    title: string;
    content: ProjectIntake;
    created_at: string;
};

type LoadState = "loading" | "error" | "ready";

export default function ProjectIntakeReviewPage() {
    const params = useParams<{ id: string }>();
    const router = useRouter();
    const projectId = (params?.id as string) || "";

    const [doc, setDoc] = useState<ProjectIntakeDoc | null>(null);
    const [state, setState] = useState<LoadState>("loading");
    const [error, setError] = useState<string | null>(null);

    // AI summary (review)
    const [aiLoading, setAiLoading] = useState(false);
    const [aiSummary, setAiSummary] = useState<string | null>(null);

    // AI edit state
    const [aiEditPrompt, setAiEditPrompt] = useState("");
    const [aiEditLoading, setAiEditLoading] = useState(false);
    const [aiEditError, setAiEditError] = useState<string | null>(null);

    const baseUrl =
        process.env.NEXT_PUBLIC_BACKEND_BASE_URL || "http://127.0.0.1:8000";

    useEffect(() => {
        if (!projectId) return;

        let cancelled = false;

        async function load() {
            try {
                setState("loading");
                setError(null);

                const res = await fetch(
                    `${baseUrl}/api/projects/${projectId}/intake`,
                    {
                        method: "GET",
                    }
                );

                if (!res.ok) {
                    const text = await res.text();
                    console.error("[IntakeReview] load error:", text);
                    throw new Error("Failed to load project intake");
                }

                const data = (await res.json()) as ProjectIntakeDoc;
                if (cancelled) return;

                setDoc(data);
                setState("ready");
            } catch (err: any) {
                if (cancelled) return;
                console.error(err);
                setError(err?.message ?? "Failed to load project intake.");
                setState("error");
            }
        }

        load();

        return () => {
            cancelled = true;
        };
    }, [projectId, baseUrl]);

    const handleApprove = () => {
        if (!projectId) return;
        router.push(`/projects/${projectId}`);
    };

    const handleAskAI = async () => {
        if (!doc) return;
        setAiLoading(true);
        setAiSummary(null);

        try {
            const message = `
You are a construction project setup assistant.

Given the following project intake JSON, do three things:
1) Summarize the project in 5–8 bullet points.
2) Call out any obvious missing details (like unclear scope, missing permits, timeline risks).
3) Suggest 3–5 concrete next steps for the project creator.

Project intake JSON:
${JSON.stringify(doc.content, null, 2)}
      `.trim();

            const res = await fetch(`${baseUrl}/chat`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    message,
                    history: [],
                }),
            });

            if (!res.ok) {
                const text = await res.text();
                console.error("[IntakeReview] AI error:", text);
                throw new Error("AI review failed");
            }

            const data = await res.json();
            setAiSummary(data.reply ?? "No response from AI.");
        } catch (err: any) {
            console.error(err);
            setAiSummary(
                err?.message ?? "Something went wrong asking AI to review this project."
            );
        } finally {
            setAiLoading(false);
        }
    };

    const handleAiEdit = async () => {
        if (!doc || !aiEditPrompt.trim()) return;

        setAiEditLoading(true);
        setAiEditError(null);

        try {
            const message = `
You are a JSON editor for a construction project intake document.

You are given:
- The current project intake JSON
- A user request describing desired changes

Your job:
1) Produce a MINIMAL JSON PATCH OBJECT to apply on top of the existing JSON.
2) Do NOT return the whole document, only the fields that should change.
3) Keep the existing schema:
   - address (with line1, line2?, city, state, postal_code)
   - zoning_precheck (status, zoning_code, jurisdiction, likely_permits, note)
   - project_type ("NewBuild" | "MajorRenovation" | "MinorRenovation" | "CommercialFitOut")
   - project_name_suggested
   - project_name_final
   - intake_method ("UploadDocuments" | "ManualTimeline")
   - timeline_docs_uploaded (boolean)
   - restraints_docs_uploaded (boolean)
   - notes (string)
4) IMPORTANT: Respond with ONLY raw JSON (an object literal) and NO explanation, NO markdown, NO code fences.

Current intake JSON:
${JSON.stringify(doc.content, null, 2)}

User request:
${aiEditPrompt.trim()}
      `.trim();

            const res = await fetch(`${baseUrl}/chat`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    message,
                    history: [],
                }),
            });

            if (!res.ok) {
                const text = await res.text();
                console.error("[IntakeReview] AI edit error:", text);
                throw new Error("AI edit failed");
            }

            const data = await res.json();
            let patchText = (data.reply ?? "").trim();

            // Try to strip code fences if the model ignores instructions
            if (patchText.startsWith("```")) {
                const firstBrace = patchText.indexOf("{");
                const lastBrace = patchText.lastIndexOf("}");
                if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
                    patchText = patchText.slice(firstBrace, lastBrace + 1);
                }
            }

            let patch: Record<string, unknown>;
            try {
                patch = JSON.parse(patchText);
            } catch (jsonErr) {
                console.error("[IntakeReview] Failed to parse AI patch:", jsonErr);
                console.error("Raw AI reply:", patchText);
                throw new Error(
                    "AI returned an invalid JSON patch. Try a simpler edit request."
                );
            }

            // Send patch to backend
            const patchRes = await fetch(
                `${baseUrl}/api/projects/${projectId}/intake`,
                {
                    method: "PATCH",
                    headers: {
                        "Content-Type": "application/json",
                    },
                    body: JSON.stringify({ patch }),
                }
            );

            if (!patchRes.ok) {
                const text = await patchRes.text();
                console.error("[IntakeReview] PATCH error:", text);
                throw new Error("Failed to apply AI edit to intake document.");
            }

            const updated = await patchRes.json();

            // Update local doc state
            setDoc((prev) =>
                prev
                    ? {
                        ...prev,
                        content: updated.content as ProjectIntake,
                        created_at: updated.created_at,
                        document_id: updated.document_id,
                    }
                    : prev
            );

            // Clear the prompt
            setAiEditPrompt("");
        } catch (err: any) {
            console.error(err);
            setAiEditError(
                err?.message ?? "Something went wrong applying AI changes."
            );
        } finally {
            setAiEditLoading(false);
        }
    };

    // ---------- RENDER STATES ----------

    if (!projectId) {
        return (
            <div className="flex min-h-screen items-center justify-center bg-[#FDFBF7] text-[#141B41] dark:bg-[#141B41] dark:text-slate-50 px-4">
                <p className="text-sm">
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

    if (state === "loading") {
        return (
            <div className="flex min-h-screen items-center justify-center bg-[#FDFBF7] text-[#141B41] dark:bg-[#141B41] dark:text-slate-50 px-4">
                <p className="text-sm text-slate-700 dark:text-slate-300">
                    Loading project intake…
                </p>
            </div>
        );
    }

    if (state === "error") {
        return (
            <div className="flex min-h-screen items-center justify-center bg-[#FDFBF7] text-[#141B41] dark:bg-[#141B41] dark:text-slate-50 px-4">
                <div className="text-center space-y-3">
                    <p className="text-sm text-[#FC814A] dark:text-[#FC814A]">
                        {error || "Something went wrong loading this project intake."}
                    </p>
                    <button
                        className="
              rounded-full px-4 py-2 text-xs
              border bg-white text-[#141B41]
              border-[#E2D7C8] hover:bg-[#FDFBF7]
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

    if (!doc) {
        return (
            <div className="flex min-h-screen items-center justify-center bg-[#FDFBF7] text-[#141B41] dark:bg-[#141B41] dark:text-slate-50 px-4">
                <p className="text-sm text-slate-700 dark:text-slate-300">
                    No intake document found for this project.
                </p>
            </div>
        );
    }

    const intake = doc.content;
    const address = intake.address;
    const zoning = intake.zoning_precheck;

    const projectTypeLabelMap: Record<ProjectType, string> = {
        NewBuild: "New Build",
        MajorRenovation: "Major Renovation",
        MinorRenovation: "Minor Renovation",
        CommercialFitOut: "Commercial Interior Fit-Out",
    };

    const intakeMethodLabel =
        intake.intake_method === "UploadDocuments"
            ? "Upload documents for AI analysis"
            : "Manually build timeline";

    // ---------- READY STATE ----------

    return (
        <div className="flex w-full justify-center px-3 md:px-8 py-6 md:py-8 bg-[#FDFBF7] dark:bg-[#141B41] text-[#141B41] dark:text-slate-50">
            <div className="w-full max-w-4xl flex flex-col gap-4">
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
                            Review project setup
                        </p>
                        <h1 className="text-lg font-semibold">
                            {intake.project_name_final || "New Project"}
                        </h1>
                        <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                            Project ID:{" "}
                            <span className="font-mono text-[11px]">{projectId}</span>
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                            This summary is based on the information you just entered. You can
                            approve it as-is or ask AI to review and suggest improvements.
                        </p>
                    </div>

                    <div className="flex flex-col items-end gap-2">
                        <button
                            type="button"
                            onClick={handleApprove}
                            className="
                rounded-2xl px-4 py-2 text-xs font-semibold shadow
                bg-[#177E89] text-white hover:bg-[#145E66] transition-colors
              "
                        >
                            Approve & continue
                        </button>

                        <button
                            type="button"
                            onClick={handleAskAI}
                            disabled={aiLoading}
                            className="
                rounded-2xl px-3 py-1.5 text-[11px]
                border border-[#E2D7C8] bg-white text-[#141B41]
                hover:bg-[#177E89]/10 hover:border-[#177E89]/60
                dark:border-[#452103] dark:bg-[#141B41] dark:text-slate-100
                dark:hover:bg-[#177E89]/20 transition-colors
                disabled:opacity-60 disabled:cursor-not-allowed
              "
                        >
                            {aiLoading ? "Asking AI…" : "Ask AI to review"}
                        </button>
                    </div>
                </header>

                {/* Layout: left = summary; right = AI panel */}
                <main className="grid gap-4 md:grid-cols-[1.6fr,1.2fr]">
                    {/* Summary card */}
                    <section
                        className="
              rounded-2xl p-4 shadow-sm
              border border-[#E2D7C8] bg-white
              dark:border-[#452103] dark:bg-[#141B41]/95
            "
                    >
                        <h2 className="text-sm font-semibold mb-3 text-[#141B41] dark:text-slate-50">
                            Project summary
                        </h2>

                        {/* Address */}
                        <div className="mb-3">
                            <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                                Address
                            </p>
                            <p className="text-xs text-slate-700 dark:text-slate-200">
                                {address.line1}
                                {address.line2 && (
                                    <>
                                        , {address.line2}
                                    </>
                                )}
                                <br />
                                {address.city}, {address.state} {address.postal_code}
                            </p>
                        </div>

                        {/* Project type */}
                        <div className="mb-3">
                            <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                                Project type
                            </p>
                            <p className="text-xs text-slate-700 dark:text-slate-200">
                                {projectTypeLabelMap[intake.project_type]}
                            </p>
                        </div>

                        {/* Intake method */}
                        <div className="mb-3">
                            <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                                How you&apos;ll add details
                            </p>
                            <p className="text-xs text-slate-700 dark:text-slate-200">
                                {intakeMethodLabel}
                            </p>
                            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                                You can still switch approaches later by uploading documents or
                                editing your timeline inside the project.
                            </p>
                        </div>

                        {/* Zoning / permits */}
                        <div className="mb-3">
                            <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                                Zoning & permits
                            </p>

                            {zoning?.status === "completed" ? (
                                <div
                                    className="
                    rounded-2xl border px-3 py-2 text-[11px]
                    border-[#E2D7C8] bg-[#FDFBF7]
                    dark:border-[#452103] dark:bg-[#141B41]
                  "
                                >
                                    <p className="text-slate-700 dark:text-slate-200">
                                        Based on this address, this property appears to be zoned{" "}
                                        <span className="font-semibold">
                                            {zoning.zoning_code}
                                        </span>{" "}
                                        in{" "}
                                        <span className="font-medium">
                                            {zoning.jurisdiction}
                                        </span>
                                        .
                                    </p>
                                    {zoning.likely_permits && (
                                        <p className="mt-1 text-slate-700 dark:text-slate-200">
                                            Common permits needed may include:{" "}
                                            <span className="font-medium">
                                                {zoning.likely_permits.join(", ")}
                                            </span>
                                            .
                                        </p>
                                    )}
                                    {zoning.note && (
                                        <p className="mt-1 text-slate-600 dark:text-slate-400">
                                            {zoning.note}
                                        </p>
                                    )}
                                    <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
                                        This is an automated hint and is not a substitute for
                                        confirmation with the local jurisdiction.
                                    </p>
                                </div>
                            ) : (
                                <p className="text-xs text-slate-600 dark:text-slate-400">
                                    Zoning pre-check hasn&apos;t been run yet or couldn&apos;t be
                                    completed. You can still proceed, but your permits may require
                                    manual verification.
                                </p>
                            )}
                        </div>

                        {/* Flags about docs */}
                        <div className="mt-3 border-t border-[#E2D7C8] dark:border-[#452103] pt-3">
                            <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                                Documents & timeline
                            </p>
                            <ul className="list-disc list-inside text-[11px] text-slate-600 dark:text-slate-400 space-y-1">
                                <li>
                                    Timeline docs uploaded:{" "}
                                    <span className="font-medium">
                                        {intake.timeline_docs_uploaded ? "Yes" : "Not yet"}
                                    </span>
                                </li>
                                <li>
                                    Restraints / regulatory docs uploaded:{" "}
                                    <span className="font-medium">
                                        {intake.restraints_docs_uploaded ? "Yes" : "Not yet"}
                                    </span>
                                </li>
                            </ul>
                        </div>
                    </section>

                    {/* AI panel */}
                    <section
                        className="
              rounded-2xl p-4 shadow-sm
              border border-[#E2D7C8] bg-white
              dark:border-[#452103] dark:bg-[#141B41]/95
            "
                    >
                        <h2 className="text-sm font-semibold mb-2 text-[#141B41] dark:text-slate-50">
                            AI review & edit
                        </h2>

                        {/* Review summary */}
                        {aiLoading && (
                            <p className="text-xs text-slate-600 dark:text-slate-300 mb-2">
                                Thinking through your project details…
                            </p>
                        )}

                        {!aiLoading && !aiSummary && (
                            <p className="text-xs text-slate-600 dark:text-slate-400 mb-2">
                                Use{" "}
                                <span className="font-medium">“Ask AI to review”</span> above
                                to get a bulleted summary, missing details, and suggested next
                                steps for this project setup.
                            </p>
                        )}

                        {!aiLoading && aiSummary && (
                            <div
                                className="
                  mb-3 rounded-2xl border px-3 py-2 text-[11px]
                  border-[#E2D7C8] bg-[#FDFBF7]
                  dark:border-[#452103] dark:bg-[#141B41]
                  whitespace-pre-wrap
                "
                            >
                                {aiSummary}
                            </div>
                        )}

                        {/* Edit with AI */}
                        <div className="mt-2 pt-2 border-t border-[#E2D7C8] dark:border-[#452103]">
                            <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                                Edit this setup with AI
                            </p>
                            <p className="text-[11px] text-slate-600 dark:text-slate-400 mb-2">
                                Describe what you want to change. For example:
                                <br />
                                <span className="italic">
                                    “Change the project name to &apos;123 Main – Basement Reno&apos;
                                    and add a note that HOA requires brick front.”
                                </span>
                            </p>

                            <textarea
                                value={aiEditPrompt}
                                onChange={(e) => setAiEditPrompt(e.target.value)}
                                placeholder="Describe the changes you want…"
                                className="
                  w-full rounded-2xl border px-3 py-2 text-[11px] min-h-[80px]
                  border-[#E2D7C8] bg-white text-[#141B41]
                  focus:outline-none focus:ring-2 focus:ring-[#177E89]/40
                  dark:border-[#452103] dark:bg-[#141B41] dark:text-slate-100
                "
                            />

                            {aiEditError && (
                                <p className="mt-1 text-[11px] text-[#FC814A] dark:text-[#FC814A]">
                                    {aiEditError}
                                </p>
                            )}

                            <div className="mt-2 flex justify-end">
                                <button
                                    type="button"
                                    disabled={aiEditLoading || !aiEditPrompt.trim()}
                                    onClick={handleAiEdit}
                                    className="
                    rounded-2xl px-3 py-1.5 text-[11px] font-semibold
                    bg-[#FFC857] text-[#141B41] hover:bg-[#FC814A]
                    disabled:opacity-60 disabled:cursor-not-allowed
                    transition-colors
                  "
                                >
                                    {aiEditLoading ? "Applying changes…" : "Apply with AI"}
                                </button>
                            </div>
                        </div>
                    </section>
                </main>
            </div>
        </div>
    );
}
