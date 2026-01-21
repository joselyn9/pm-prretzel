// app/projects/new/page.tsx
"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

import {
    getToken,
    uploadProjectFile,
    fetchProjectIntakeAISuggestions,
    fetchActivityCatalog,
    createActivitySchedule,
    createActivityDefinition,
    saveProjectIntake,
    type ActivityCatalogItem,
    type ProjectIntakeAISuggestions,
} from "@/app/lib/apiClient";
import { API_BASE_URL } from "@/app/lib/config";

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

    // Step 3 output
    project_description?: string;

    // Docs
    intake_method: "UploadDocuments" | "Manual";
    docs_uploaded?: boolean;

    // Optional
    notes?: string;
    end_date?: string | null; // YYYY-MM-DD
};

type Step = 1 | 2 | 3 | 4;

type CatalogActivity = {
    key: string;                 // UI key (used for selection + scheduledDates)
    name: string;
    description?: string;
    isCustom?: boolean;

    activityDefinitionId?: string; // REAL DB Activity.id when known (catalog items have this)
};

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
    const [projectEndDate, setProjectEndDate] = useState("");

    // Step 3
    const [hasDocs, setHasDocs] = useState<boolean | null>(null);
    const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
    const [analysisLoading, setAnalysisLoading] = useState(false);
    const [analysisError, setAnalysisError] = useState<string | null>(null);
    const [aiSuggestions, setAiSuggestions] = useState<ProjectIntakeAISuggestions | null>(null);

    const [projectDescription, setProjectDescription] = useState("");

    // project draft
    const [projectId, setProjectId] = useState<string | null>(null);
    const [creatingProject, setCreatingProject] = useState(false);

    // Zoning pre-check state
    const [zoningLoading, setZoningLoading] = useState(false);
    const [zoningError, setZoningError] = useState<string | null>(null);
    const [zoningPrecheck, setZoningPrecheck] = useState<ZoningPrecheck>({ status: "pending" });

    // Step 4 (Activities)
    const [showActivitiesDialog, setShowActivitiesDialog] = useState(true);
    const [dialogStep, setDialogStep] = useState<1 | 2>(1);

    const [catalogLoading, setCatalogLoading] = useState(false);
    const [catalogError, setCatalogError] = useState<string | null>(null);
    const [catalog, setCatalog] = useState<CatalogActivity[]>([]);

    const [searchTerm, setSearchTerm] = useState("");
    const [selectedCatalog, setSelectedCatalog] = useState<CatalogActivity[]>([]);
    const [customNameInput, setCustomNameInput] = useState("");
    const [scheduledDates, setScheduledDates] = useState<Record<string, string>>({});
    const [activitySubmitting, setActivitySubmitting] = useState(false);

    const [error, setError] = useState<string | null>(null);

    // Build the single intake JSON document
    const buildIntakeDocument = (): ProjectIntake => {
        const suggestedName = addressLine1.trim() !== "" ? addressLine1.trim() : "New Project";

        const zoningBlock: ZoningPrecheck =
            zoningPrecheck.status === "completed" ? zoningPrecheck : { status: "pending" };

        const method: ProjectIntake["intake_method"] = hasDocs ? "UploadDocuments" : "Manual";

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
            project_description: projectDescription.trim() || undefined,
            intake_method: method,
            docs_uploaded: !!(hasDocs && selectedFiles.length > 0),
            notes: undefined,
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
                headers: { "Content-Type": "application/json" },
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

    async function ensureProjectCreated(): Promise<string> {
        if (projectId) return projectId;

        setError(null);
        setCreatingProject(true);

        try {
            const intakeDoc = buildIntakeDocument();

            const token = getToken();
            if (!token) throw new Error("Not authenticated – please sign in again.");

            const createRes = await fetch(`${API_BASE_URL}/api/projects`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({
                    project_name_final: intakeDoc.project_name_final,
                    description: intakeDoc.project_description || "",
                    address: intakeDoc.address,
                    project_type: intakeDoc.project_type,
                    end_date: intakeDoc.end_date,
                }),
            });

            if (!createRes.ok) {
                const text = await createRes.text();
                console.error("[NewProject] create project error:", text);
                throw new Error("Failed to create project");
            }

            const project = await createRes.json();
            const newProjectId = project.id as string;

            // Save intake JSON metadata record
            await saveProjectIntake(newProjectId, intakeDoc);

            setProjectId(newProjectId);
            return newProjectId;
        } finally {
            setCreatingProject(false);
        }
    }

    function onFilesSelected(fileList: FileList | null) {
        if (!fileList) return;
        const next = Array.from(fileList);

        // De-dupe by name+size (good enough for UI)
        const map = new Map<string, File>();
        [...selectedFiles, ...next].forEach((f) => {
            map.set(`${f.name}__${f.size}`, f);
        });

        setSelectedFiles(Array.from(map.values()));
    }

    async function handleRunAnalysis() {
        setAnalysisError(null);
        setAnalysisLoading(true);

        try {
            if (!hasDocs) return;
            if (selectedFiles.length === 0) {
                setAnalysisError("Add at least one file to analyze.");
                return;
            }

            const pid = await ensureProjectCreated();

            // Upload files (RAG-enabled by default for intake docs)
            for (const f of selectedFiles) {
                await uploadProjectFile(pid, f, true);
            }

            // Ask AI for description + activities
            const suggestions = await fetchProjectIntakeAISuggestions(pid);
            setAiSuggestions(suggestions);

            // Seed description (editable)
            if (!projectDescription.trim()) {
                setProjectDescription(suggestions.proposed_description || "");
            }
        } catch (err: any) {
            console.error(err);
            setAnalysisError(err?.message ?? "Failed to analyze documents.");
        } finally {
            setAnalysisLoading(false);
        }
    }

    const canContinueFromStep3 = useMemo(() => {
        if (hasDocs === null) return false;
        if (hasDocs) {
            // Must have analysis completed to proceed
            return !!aiSuggestions && !!projectDescription.trim();
        }
        return !!projectDescription.trim();
    }, [hasDocs, aiSuggestions, projectDescription]);

    async function handleContinueToStep4() {
        setError(null);

        try {
            const pid = await ensureProjectCreated();

            // Update intake doc (so description is stored in the metadata we have today)
            await saveProjectIntake(pid, buildIntakeDocument());

            setShowActivitiesDialog(true);
            setDialogStep(1);
            setStep(4);
        } catch (err: any) {
            console.error(err);
            setError(err?.message ?? "Failed to continue.");
        }
    }

    // Load activity catalog when step 4 starts
    useEffect(() => {
        if (step !== 4) return;

        let cancelled = false;
        async function load() {
            try {
                setCatalogLoading(true);
                setCatalogError(null);

                const items = await fetchActivityCatalog();
                const mapped: CatalogActivity[] = items.map((i) => ({
                    key: i.id,
                    activityDefinitionId: i.id,
                    name: i.name,
                    description: i.description || undefined,
                    isCustom: !!i.is_custom,
                }));

                if (!cancelled) setCatalog(mapped);
            } catch (err: any) {
                console.error(err);
                if (!cancelled) setCatalogError(err?.message ?? "Failed to load activity catalog.");
            } finally {
                if (!cancelled) setCatalogLoading(false);
            }
        }

        load();
        return () => {
            cancelled = true;
        };
    }, [step]);

    // When we arrive at Step 4 with AI suggestions, preselect recommended activities.
    useEffect(() => {
        if (step !== 4) return;
        if (!aiSuggestions) return;
        if (catalog.length === 0) return;
        if (selectedCatalog.length > 0) return; // don't override user edits

        const normalize = (s: string) => s.trim().toLowerCase();
        const recommended = (aiSuggestions.proposed_activities || []).map((a) => a.name).filter(Boolean);

        const matches: CatalogActivity[] = [];
        for (const rec of recommended) {
            const hit = catalog.find((c) => normalize(c.name) === normalize(rec))
                || catalog.find((c) => normalize(c.name).includes(normalize(rec)))
                || catalog.find((c) => normalize(rec).includes(normalize(c.name)));
            if (hit && !matches.find((m) => m.key === hit.key)) matches.push(hit);
        }

        if (matches.length > 0) {
            setSelectedCatalog(matches);
            return;
        }

        // If none match, create up to 2 custom activities (per requirement)
        const customs: CatalogActivity[] = [];
        for (const rec of recommended.slice(0, 2)) {
            const key =
                typeof crypto !== "undefined" && "randomUUID" in crypto
                    ? crypto.randomUUID()
                    : `custom-${Date.now()}-${Math.random()}`;
            customs.push({ key, name: rec, isCustom: true });
        }
        if (customs.length > 0) setSelectedCatalog(customs);
    }, [step, aiSuggestions, catalog, selectedCatalog.length]);

    function closeActivitiesDialog() {
        if (activitySubmitting) return;
        setShowActivitiesDialog(false);
    }

    function handleAddFromCatalog(item: CatalogActivity) {
        if (selectedCatalog.find((s) => s.key === item.key)) return;
        setSelectedCatalog((prev) => [...prev, item]);
    }

    function handleRemoveSelected(key: string) {
        setSelectedCatalog((prev) => prev.filter((s) => s.key !== key));
        setScheduledDates((prev) => {
            const copy = { ...prev };
            delete copy[key];
            return copy;
        });
    }

    function handleAddCustom() {
        const trimmed = customNameInput.trim();
        if (!trimmed) return;

        const key =
            typeof crypto !== "undefined" && "randomUUID" in crypto
                ? crypto.randomUUID()
                : `custom-${Date.now()}`;

        setSelectedCatalog((prev) => [
            ...prev,
            {
                key,
                name: trimmed,
                isCustom: true,
            },
        ]);

        setCustomNameInput("");
    }


    function goToActivitiesStep2() {
        if (selectedCatalog.length === 0) return;
        setDialogStep(2);
    }

    function goBackToActivitiesStep1() {
        setDialogStep(1);
    }

    function handleDateChange(key: string, date: string) {
        setScheduledDates((prev) => ({ ...prev, [key]: date }));
    }

    async function handleFinishSetup(e: React.FormEvent) {
        e.preventDefault();

        if (selectedCatalog.length === 0) {
            if (projectId) router.push(`/projects/${projectId}`);
            return;
        }

        const missing = selectedCatalog.filter((s) => !scheduledDates[s.key]);
        if (missing.length > 0) {
            alert("Please select a start date for each activity.");
            return;
        }

        try {
            setActivitySubmitting(true);
            const pid = await ensureProjectCreated();

            for (const item of selectedCatalog) {
                // 1) Resolve the REAL activity definition id
                let activityDefId = item.activityDefinitionId;

                // If this is a custom activity (created in UI), create it in DB first
                if (!activityDefId) {
                    const created = await createActivityDefinition({
                        name: item.name,
                        description: item.description ?? null,
                    });

                    activityDefId = created.id;
                }

                // 2) Create the schedule row (ONE POST)
                await createActivitySchedule(pid, {
                    activity_id: activityDefId,
                    scheduled_start_date: scheduledDates[item.key],
                    project_member_id: null,
                });
            }

            closeActivitiesDialog();
            router.push(`/projects/${pid}`);
        } catch (err: any) {
            console.error(err);
            alert(err?.message ?? "Failed to add activities.");
        } finally {
            setActivitySubmitting(false);
        }
    }


    return (
        <div className="flex w-full justify-center px-3 md:px-8 py-6 md:py-8 bg-[#FDFBF7] dark:bg-[#141B41]">
            <div className={`${shell3D} ${shellGlow} w-full max-w-3xl p-6 md:p-8`}>
                {/* Header */}
                <div className="flex items-start justify-between gap-4 mb-4">
                    <div>
                        <p className="text-[11px] uppercase tracking-[0.22em] text-[#452103]/90 dark:text-[#FFC857]/80 mb-1">
                            New project
                        </p>
                        <h1 className="text-lg font-semibold text-[#141B41] dark:text-slate-50">
                            Let&apos;s set up your Project!
                        </h1>
                    </div>

                    <div className="flex flex-col items-end gap-2">
                        <div className={pill}>
                            <span className="h-2 w-2 rounded-full bg-[#177E89] shadow-[0_0_0_3px_rgba(23,126,137,0.12)]" />
                            <span className="text-slate-600 dark:text-slate-300">Step {step} of 4</span>
                        </div>

                        <div className="flex gap-1.5">
                            {[1, 2, 3, 4].map((s) => (
                                <div
                                    key={s}
                                    className={`h-2 w-7 rounded-full transition-all ${s <= step
                                        ? "bg-[#177E89] shadow-[0_6px_14px_rgba(23,126,137,0.25)]"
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
                            We&apos;ll use the address to pull weather, zoning, and permit hints for this job.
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
                                    className="w-full rounded-2xl border px-3 py-2 text-xs border-[#E2D7C8] bg-white text-[#141B41] focus:outline-none focus:ring-2 focus:ring-[#177E89]/40 dark:border-[#452103] dark:bg-[#141B41] dark:text-slate-100"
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
                                    className="w-full rounded-2xl border px-3 py-2 text-xs border-[#E2D7C8] bg-white text-[#141B41] focus:outline-none focus:ring-2 focus:ring-[#177E89]/40 dark:border-[#452103] dark:bg-[#141B41] dark:text-slate-100"
                                />
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                <div>
                                    <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">City</label>
                                    <input
                                        value={city}
                                        onChange={(e) => setCity(e.target.value)}
                                        placeholder="Woodstock"
                                        className="w-full rounded-2xl border px-3 py-2 text-xs border-[#E2D7C8] bg-white text-[#141B41] focus:outline-none focus:ring-2 focus:ring-[#177E89]/40 dark:border-[#452103] dark:bg-[#141B41] dark:text-slate-100"
                                    />
                                </div>
                                <div>
                                    <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">State</label>
                                    <input
                                        value={state}
                                        onChange={(e) => setState(e.target.value)}
                                        placeholder="GA"
                                        className="w-full rounded-2xl border px-3 py-2 text-xs border-[#E2D7C8] bg-white text-[#141B41] focus:outline-none focus:ring-2 focus:ring-[#177E89]/40 dark:border-[#452103] dark:bg-[#141B41] dark:text-slate-100"
                                    />
                                </div>
                                <div>
                                    <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">ZIP</label>
                                    <input
                                        value={postalCode}
                                        onChange={(e) => setPostalCode(e.target.value)}
                                        placeholder="30188"
                                        className="w-full rounded-2xl border px-3 py-2 text-xs border-[#E2D7C8] bg-white text-[#141B41] focus:outline-none focus:ring-2 focus:ring-[#177E89]/40 dark:border-[#452103] dark:bg-[#141B41] dark:text-slate-100"
                                    />
                                </div>
                            </div>
                        </div>

                        <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                            Need to check if your project is in a zoning district or requires permits?
                        </p>

                        {/* Zoning Pre-Check UI */}
                        <div className="mt-2 space-y-2">
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    disabled={!canGoNextFromStep1() || zoningLoading}
                                    onClick={handleZoningPrecheck}
                                    className={`text-xs px-3 py-1.5 rounded-2xl border ${zoningLoading
                                        ? "border-slate-300 text-slate-400 bg-slate-100 cursor-wait"
                                        : canGoNextFromStep1()
                                            ? "border-[#177E89] text-[#177E89] hover:bg-[#177E89] hover:text-white"
                                            : "border-slate-300 text-slate-400 bg-slate-100 cursor-not-allowed"
                                        } dark:bg-[#141B41] dark:border-[#452103] dark:text-slate-200`}
                                >
                                    {zoningLoading ? "Checking zoning…" : "Run zoning & permit pre-check"}
                                </button>

                                {zoningPrecheck.status === "completed" && (
                                    <span className="text-[11px] text-[#177E89] dark:text-[#FFC857]">Zoning info loaded</span>
                                )}
                            </div>

                            {zoningError && (
                                <p className="text-[11px] text-[#FC814A] dark:text-[#FC814A]">{zoningError}</p>
                            )}

                            {zoningPrecheck.status === "completed" && (
                                <div className="mt-1 rounded-2xl border px-3 py-2 text-[11px] border-[#E2D7C8] bg-[#FDFBF7] dark:border-[#452103] dark:bg-[#141B41]">
                                    <p className="font-semibold text-[#141B41] dark:text-slate-50 mb-1">Zoning & permits check</p>
                                    <p className="text-slate-700 dark:text-slate-300">
                                        Based on <span className="font-medium">{addressLine1}, {city}, {state} {postalCode}</span>, this property appears to be zoned{" "}
                                        <span className="font-semibold">{zoningPrecheck.zoning_code}</span> in{" "}
                                        <span className="font-medium">{zoningPrecheck.jurisdiction}</span>.
                                    </p>
                                    {zoningPrecheck.likely_permits && (
                                        <p className="mt-1 text-slate-700 dark:text-slate-300">
                                            Common permits needed may include: <span className="font-medium">{zoningPrecheck.likely_permits.join(", ")}</span>.
                                        </p>
                                    )}
                                    {zoningPrecheck.note && (
                                        <p className="mt-1 text-slate-600 dark:text-slate-400">{zoningPrecheck.note}</p>
                                    )}
                                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                                        Does this sound correct? Always verify with the local jurisdiction before starting work.
                                    </p>
                                </div>
                            )}
                        </div>

                        <div className="mt-4 flex justify-end gap-2">
                            <button
                                disabled={!canGoNextFromStep1()}
                                onClick={handleNextFromStep1}
                                className={`px-4 py-2 rounded-2xl text-xs font-semibold ${canGoNextFromStep1() ? "bg-[#177E89] text-white hover:bg-[#145E66]" : "bg-slate-300 text-slate-500 cursor-not-allowed"
                                    }`}
                            >
                                Next
                            </button>
                        </div>
                    </div>
                )}

                {/* STEP 2 – Name, Type, End Date */}
                {step === 2 && (
                    <div className="space-y-4">
                        <h2 className="text-sm font-semibold text-[#141B41] dark:text-slate-50">Give your project a name</h2>

                        <div className="space-y-3 mt-2">
                            <div>
                                <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">Project name</label>
                                <input
                                    value={projectName}
                                    onChange={(e) => setProjectName(e.target.value)}
                                    placeholder={addressLine1 || "e.g. 123 Main St – New Build"}
                                    className="w-full rounded-2xl border px-3 py-2 text-xs border-[#E2D7C8] bg-white text-[#141B41] focus:outline-none focus:ring-2 focus:ring-[#177E89]/40 dark:border-[#452103] dark:bg-[#141B41] dark:text-slate-100"
                                />
                                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                                    Suggested: <span className="font-medium">{addressLine1 || "New Project"}</span>
                                </p>
                            </div>

                            <div>
                                <h2 className="text-sm font-semibold text-[#141B41] dark:text-slate-50">What type of project is this?</h2>
                                <br />
                                <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">Project type</label>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
                                    <ProjectTypeOption label="New Build" value="NewBuild" description="Ground-up construction of a new structure." selected={projectType === "NewBuild"} onSelect={setProjectType} />
                                    <ProjectTypeOption label="Major Renovation" value="MajorRenovation" description="Structural changes, additions, or gut remodel." selected={projectType === "MajorRenovation"} onSelect={setProjectType} />
                                    <ProjectTypeOption label="Minor Renovation" value="MinorRenovation" description="Cosmetic updates, non-structural interior work." selected={projectType === "MinorRenovation"} onSelect={setProjectType} />
                                    <ProjectTypeOption label="Commercial Interior Fit-Out" value="CommercialFitOut" description="Interior build-out of commercial space." selected={projectType === "CommercialFitOut"} onSelect={setProjectType} />
                                </div>
                            </div>

                            <div className="mt-2">
                                <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">Target project end date (optional)</label>
                                <input
                                    type="date"
                                    value={projectEndDate}
                                    onChange={(e) => setProjectEndDate(e.target.value)}
                                    className="w-full rounded-2xl border px-3 py-2 text-xs border-[#E2D7C8] bg-white text-[#141B41] focus:outline-none focus:ring-2 focus:ring-[#177E89]/40 dark:border-[#452103] dark:bg-[#141B41] dark:text-slate-100"
                                />
                                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                                    This helps your AI assistant reason about schedule risk and weather windows over the life of the project.
                                </p>
                            </div>
                        </div>

                        <div className="mt-4 flex justify-between gap-2">
                            <button
                                onClick={() => setStep(1)}
                                className="px-3 py-2 rounded-2xl text-xs border border-[#E2D7C8] bg-white text-[#141B41] hover:bg-[#FDFBF7] dark:border-[#452103] dark:bg-[#141B41] dark:text-slate-100"
                            >
                                ← Back
                            </button>

                            <button
                                onClick={() => setStep(3)}
                                className="px-4 py-2 rounded-2xl text-xs font-semibold bg-[#177E89] text-white hover:bg-[#145E66]"
                            >
                                Next
                            </button>
                        </div>
                    </div>
                )}

                {/* STEP 3 – Documents + AI analysis OR Manual description */}
                {step === 3 && (
                    <div className="space-y-4">
                        <h2 className="text-sm font-semibold text-[#141B41] dark:text-slate-50">Project intel</h2>
                        <p className="text-xs text-slate-600 dark:text-slate-400">
                            Do you have any docs, pictures, designs, proposals, schedules, or scope notes for this project?
                        </p>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs mt-2">
                            <button
                                type="button"
                                onClick={() => {
                                    setHasDocs(true);
                                    setAiSuggestions(null);
                                    setAnalysisError(null);
                                }}
                                className={`text-left ${card3D} ${pressable} px-4 py-4 ${hasDocs === true ? "border-[#177E89] bg-[#177E89]/5" : ""
                                    }`}
                            >
                                <p className="font-semibold text-[#141B41] dark:text-slate-50 mb-1 flex items-center gap-2">
                                    <span className="grid place-items-center h-7 w-7 rounded-xl bg-[#FFC857]/30 text-[#141B41] shadow-[inset_0_1px_0_rgba(255,255,255,0.8)]">
                                        📎
                                    </span>
                                    Yep — I&apos;ve got docs
                                </p>
                                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                                    Upload them and I&apos;ll analyze, propose a project description, and recommend activities.
                                </p>
                            </button>

                            <button
                                type="button"
                                onClick={() => {
                                    setHasDocs(false);
                                    setSelectedFiles([]);
                                    setAiSuggestions(null);
                                    setAnalysisError(null);
                                }}
                                className={`text-left ${card3D} ${pressable} px-4 py-4 ${hasDocs === false ? "border-[#177E89] bg-[#177E89]/5" : ""
                                    }`}

                            >
                                <p className="font-semibold text-[#141B41] dark:text-slate-50 mb-1">
                                    <span className="grid place-items-center h-7 w-7 rounded-xl bg-[#177E89]/15 text-[#141B41] dark:text-slate-50 shadow-[inset_0_1px_0_rgba(255,255,255,0.35)]">
                                        ✍️
                                    </span>
                                    Not yet — I&apos;ll do it manually</p>
                                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                                    Enter a short description now. You can upload documents later.
                                </p>
                            </button>
                        </div>

                        {hasDocs === true && (
                            <div className="mt-2 space-y-3">
                                <div className="rounded-2xl border border-[#E2D7C8] dark:border-[#452103] p-3 bg-white dark:bg-[#141B41]">
                                    <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-2">
                                        Upload project files
                                    </label>
                                    <input
                                        type="file"
                                        multiple
                                        onChange={(e) => onFilesSelected(e.target.files)}
                                        className="block w-full text-xs"
                                    />
                                    <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                                        PDFs, images, spreadsheets… if it helps the job, it belongs here.
                                    </p>

                                    {selectedFiles.length > 0 && (
                                        <ul className="mt-3 space-y-1 text-[11px] text-slate-700 dark:text-slate-200">
                                            {selectedFiles.map((f) => (
                                                <li key={`${f.name}-${f.size}`} className="flex items-center justify-between gap-2">
                                                    <span className="truncate">• {f.name}</span>
                                                    <button
                                                        type="button"
                                                        onClick={() => setSelectedFiles((prev) => prev.filter((x) => !(x.name === f.name && x.size === f.size)))}
                                                        className="text-[#FC814A] hover:underline"
                                                    >
                                                        remove
                                                    </button>
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                </div>

                                {analysisError && (
                                    <div className="text-xs rounded-2xl px-3 py-2 border border-[#FC814A]/60 bg-[#FC814A]/5 text-[#B04121] dark:border-[#FC814A] dark:bg-[#FC814A]/10 dark:text-[#FFC857]">
                                        {analysisError}
                                    </div>
                                )}

                                <div className="flex items-center justify-between gap-2">
                                    <button
                                        type="button"
                                        onClick={handleRunAnalysis}
                                        disabled={analysisLoading || creatingProject}
                                        className="px-4 py-2 rounded-2xl text-xs font-semibold bg-[#FFC857] text-[#141B41] hover:bg-[#FC814A] disabled:opacity-60 disabled:cursor-not-allowed"
                                    >
                                        {analysisLoading ? "Analyzing…" : creatingProject ? "Creating project…" : "Upload & Analyze"}
                                    </button>

                                    {aiSuggestions && (
                                        <span className="text-[11px] text-[#177E89] dark:text-[#FFC857]">AI analysis complete</span>
                                    )}
                                </div>
                            </div>
                        )}

                        {/* Description editor (both paths) */}
                        {hasDocs !== null && (
                            <div className="mt-2 space-y-2">
                                <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300">
                                    Project description
                                </label>
                                <textarea
                                    value={projectDescription}
                                    onChange={(e) => setProjectDescription(e.target.value)}
                                    rows={5}
                                    placeholder="Give a clear, short description of the scope, goals, and any constraints."
                                    className="w-full rounded-2xl border px-3 py-2 text-xs border-[#E2D7C8] bg-white text-[#141B41] focus:outline-none focus:ring-2 focus:ring-[#177E89]/40 dark:border-[#452103] dark:bg-[#141B41] dark:text-slate-100"
                                />
                                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                    {hasDocs ? "AI suggested this, but you own it. Edit anything." : "No docs? No problem. A strong description gets everyone aligned."}
                                </p>
                            </div>
                        )}

                        <div className="mt-4 flex justify-between gap-2">
                            <button
                                onClick={() => setStep(2)}
                                className="px-3 py-2 rounded-2xl text-xs border border-[#E2D7C8] bg-white text-[#141B41] hover:bg-[#FDFBF7] dark:border-[#452103] dark:bg-[#141B41] dark:text-slate-100"
                            >
                                ← Back
                            </button>

                            <button
                                onClick={handleContinueToStep4}
                                disabled={!canContinueFromStep3 || creatingProject}
                                className="px-4 py-2 rounded-2xl text-xs font-semibold bg-[#177E89] text-white hover:bg-[#145E66] disabled:opacity-60 disabled:cursor-not-allowed"
                            >
                                Continue to activities
                            </button>
                        </div>
                    </div>
                )}

                {/* STEP 4 – Add Activities */}
                {step === 4 && (
                    <div className="space-y-4">
                        <h2 className="text-sm font-semibold text-[#141B41] dark:text-slate-50">Add Activities</h2>
                        <p className="text-xs text-slate-600 dark:text-slate-400">
                            {hasDocs
                                ? "Based on your docs, here are suggested activities. Pick what applies and schedule start dates."
                                : "Add the activities you want to schedule for this project. You can always add more later."}
                        </p>

                        {!showActivitiesDialog && (
                            <div className="flex justify-between">
                                <button
                                    type="button"
                                    onClick={() => setShowActivitiesDialog(true)}
                                    className="px-4 py-2 rounded-2xl text-xs font-semibold bg-[#FFC857] text-[#141B41] hover:bg-[#FC814A]"
                                >
                                    Open activity picker
                                </button>
                                {projectId && (
                                    <button
                                        type="button"
                                        onClick={() => router.push(`/projects/${projectId}`)}
                                        className="px-4 py-2 rounded-2xl text-xs font-semibold bg-[#177E89] text-white hover:bg-[#145E66]"
                                    >
                                        Finish setup
                                    </button>
                                )}
                            </div>
                        )}

                        {/* Activity Dialog */}
                        {/* Activity Dialog */}
                        {showActivitiesDialog && (
                            <div className="mt-4">
                                {/* Overlay */}
                                <div className="fixed inset-0 z-40 bg-black/20 backdrop-blur-[2px]" />

                                {/* Centered modal */}
                                <div className="fixed inset-0 z-50 flex items-center justify-center px-3">
                                    <div className={`${card3D} w-full max-w-3xl p-4 md:p-5 relative`}>
                                        <div className="flex items-center justify-between mb-3">
                                            <h3 className="text-xs font-semibold text-[#141B41] dark:text-slate-50">
                                                Manage Activities
                                            </h3>
                                            <button
                                                type="button"
                                                onClick={closeActivitiesDialog}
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

                                                <div className="flex gap-3">
                                                    <div className="flex-1 border border-[#E2D7C8] dark:border-[#452103] rounded-lg h-64 overflow-y-auto bg-white dark:bg-[#141B41]">
                                                        {catalogLoading ? (
                                                            <p className="px-3 py-2 text-xs text-slate-500 dark:text-slate-400">
                                                                Loading activity catalog…
                                                            </p>
                                                        ) : catalogError ? (
                                                            <p className="px-3 py-2 text-xs text-[#FC814A]">{catalogError}</p>
                                                        ) : (
                                                            <ul className="text-xs">
                                                                {catalog
                                                                    .filter((c) => c.name.toLowerCase().includes(searchTerm.toLowerCase()))
                                                                    .map((item) => (
                                                                        <li
                                                                            key={item.key}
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
                                                                    catalog.filter((c) => c.name.toLowerCase().includes(searchTerm.toLowerCase())).length === 0 && (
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

                                                    <div className="flex-1 border border-[#E2D7C8] dark:border-[#452103] rounded-lg h-64 overflow-y-auto bg-white dark:bg-[#141B41] px-3 py-2">
                                                        {selectedCatalog.length === 0 ? (
                                                            <p className="text-xs text-slate-500 dark:text-slate-400">
                                                                Selected activities will appear here.
                                                            </p>
                                                        ) : (
                                                            <ul className="space-y-1 text-xs">
                                                                {selectedCatalog.map((item) => (
                                                                    <li key={item.key} className="flex items-center justify-between">
                                                                        <span className="text-xs">
                                                                            • {item.name}
                                                                            {item.isCustom && " (custom)"}
                                                                        </span>
                                                                        <button
                                                                            type="button"
                                                                            className="text-lg text-[#DC2626] hover:text-[#B91C1C]"
                                                                            onClick={() => handleRemoveSelected(item.key)}
                                                                            title="Remove"
                                                                        >
                                                                            ×
                                                                        </button>
                                                                    </li>
                                                                ))}
                                                            </ul>
                                                        )}

                                                        {/* Custom add */}
                                                        <div className="mt-3 pt-3 border-t border-[#E2D7C8] dark:border-[#452103]">
                                                            <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                                                                Add a custom activity
                                                            </p>
                                                            <div className="flex gap-2">
                                                                <input
                                                                    value={customNameInput}
                                                                    onChange={(e) => setCustomNameInput(e.target.value)}
                                                                    placeholder="e.g., HOA approval"
                                                                    className="flex-1 rounded-lg border px-3 py-1.5 text-xs border-[#E2D7C8] focus:border-[#177E89] focus:outline-none dark:border-[#452103] dark:bg-[#141B41] dark:text-slate-50"
                                                                />
                                                                <button
                                                                    type="button"
                                                                    onClick={handleAddCustom}
                                                                    className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#177E89] text-white hover:bg-[#145E66]"
                                                                >
                                                                    Add
                                                                </button>
                                                            </div>

                                                            {hasDocs && (
                                                                <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                                                                    If none of the catalog activities fit, custom is perfect. Like a pretzel twist: optional, but often
                                                                    the best part.
                                                                </p>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>

                                                <div className="flex items-center justify-between pt-2">
                                                    <button
                                                        type="button"
                                                        onClick={() => projectId && router.push(`/projects/${projectId}`)}
                                                        className="text-xs text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
                                                    >
                                                        Skip for now
                                                    </button>

                                                    <button
                                                        type="button"
                                                        onClick={goToActivitiesStep2}
                                                        disabled={selectedCatalog.length === 0}
                                                        className="px-4 py-2 rounded-2xl text-xs font-semibold bg-[#FFC857] text-[#141B41] hover:bg-[#FC814A] disabled:opacity-60 disabled:cursor-not-allowed"
                                                    >
                                                        Next: set dates
                                                    </button>
                                                </div>
                                            </div>
                                        )}

                                        {dialogStep === 2 && (
                                            <form onSubmit={handleFinishSetup} className="space-y-3">
                                                <p className="text-xs text-slate-600 dark:text-slate-300">
                                                    Pick a start date for each activity. You can adjust end dates and assignments later.
                                                </p>

                                                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                                                    {selectedCatalog.map((item) => (
                                                        <div
                                                            key={item.key}
                                                            className="flex items-center justify-between gap-3 rounded-xl border border-[#E2D7C8] dark:border-[#452103] px-3 py-2"
                                                        >
                                                            <div className="min-w-0">
                                                                <p className="text-xs font-semibold text-[#141B41] dark:text-slate-50 truncate">{item.name}</p>
                                                                {item.isCustom && (
                                                                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Custom activity</p>
                                                                )}
                                                            </div>

                                                            <input
                                                                type="date"
                                                                value={scheduledDates[item.key] || ""}
                                                                onChange={(e) => handleDateChange(item.key, e.target.value)}
                                                                className="rounded-lg border px-2 py-1 text-xs border-[#E2D7C8] focus:border-[#177E89] focus:outline-none dark:border-[#452103] dark:bg-[#141B41] dark:text-slate-50"
                                                            />
                                                        </div>
                                                    ))}
                                                </div>

                                                <div className="flex items-center justify-between pt-2">
                                                    <button
                                                        type="button"
                                                        onClick={goBackToActivitiesStep1}
                                                        disabled={activitySubmitting}
                                                        className="px-3 py-2 rounded-2xl text-xs border border-[#E2D7C8] bg-white text-[#141B41] hover:bg-[#FDFBF7] dark:border-[#452103] dark:bg-[#141B41] dark:text-slate-100"
                                                    >
                                                        ← Back
                                                    </button>

                                                    <button
                                                        type="submit"
                                                        disabled={activitySubmitting}
                                                        className="px-4 py-2 rounded-2xl text-xs font-semibold bg-[#177E89] text-white hover:bg-[#145E66] disabled:opacity-60 disabled:cursor-not-allowed"
                                                    >
                                                        {activitySubmitting ? "Saving…" : "Finish setup"}
                                                    </button>
                                                </div>
                                            </form>
                                        )}
                                    </div>
                                </div>
                            </div>
                        )}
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

function ProjectTypeOption({ label, value, description, selected, onSelect }: ProjectTypeOptionProps) {
    return (
        <button
            type="button"
            onClick={() => onSelect(value)}
            className={`text-left rounded-2xl border px-3 py-2 ${selected ? "border-[#177E89] bg-[#177E89]/5" : "border-[#E2D7C8] bg-white dark:border-[#452103] dark:bg-[#141B41]"
                }`}
        >
            <p className="font-semibold text-[#141B41] dark:text-slate-50 mb-0.5">{label}</p>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">{description}</p>
        </button>
    );
}