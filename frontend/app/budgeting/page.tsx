"use client";
export const dynamic = "force-static";

import React, { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
    DollarSign,
    Filter,
    ArrowUpRight,
    ArrowDownRight,
    BarChart3,
    Plus,
    Pencil,
    Trash2,
    Info,
    ChevronDown,
    FolderPlus,
} from "lucide-react";
import {
    // Projects (for dropdown)
    fetchMyProjects,
    type ProjectSummary,

    // Budgeting
    fetchBudgetTemplates,
    createProjectBudget,
    fetchProjectBudget,
    createBudgetItem,
    updateBudgetItem,
    deleteBudgetItem,
    type BudgetTemplate,
    type ProjectBudgetWithItems,
    type BudgetItem,
    type BudgetItemCreatePayload,
} from "@/app/lib/apiClient";

type BudgetStatus = "ON_TRACK" | "AT_RISK" | "OVER_BUDGET";
type ViewMode = "summary" | "detail";
type TemplateType = "COMPREHENSIVE" | "STANDARD" | "BASIC";

type FormState = {
    id?: string;
    projectId: string;
    phase: string;
    category: string;
    costCode: string;
    description: string;
    quantity: string;
    unitCost: string;
    originalBudget: string;
    approvedChanges: string;
    committedCost: string;
    actualCost: string;
    forecastCost: string;
};

/**
 * Local-only line item used when no project is selected.
 * (We keep this separate from BudgetItem so TypeScript doesn't demand backend-only fields.)
 */
type BudgetLine = {
    id: string;
    project_id: string; // empty in draft mode
    phase: string | null;
    category: string | null;
    cost_code: string | null;
    description: string;
    quantity: number | null;
    unit_cost: number | null;
    original_budget: number;
    approved_changes: number;
    committed_cost: number;
    actual_cost: number;
    forecast_cost: number;
    __local?: boolean;
};

function formatCurrency(value: number): string {
    return value.toLocaleString("en-US", {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: 0,
    });
}

function getStatus(revised: number, forecast: number): BudgetStatus {
    if (revised === 0) return "ON_TRACK";
    const variance = revised - forecast;
    const variancePct = variance / (revised || 1);
    if (variancePct >= 0.05) return "ON_TRACK";
    if (variancePct <= -0.05) return "OVER_BUDGET";
    return "AT_RISK";
}

function statusLabel(status: BudgetStatus): string {
    switch (status) {
        case "ON_TRACK":
            return "On track";
        case "AT_RISK":
            return "At risk";
        case "OVER_BUDGET":
            return "Over budget";
    }
}

function statusClasses(status: BudgetStatus): string {
    switch (status) {
        case "ON_TRACK":
            return "bg-[#177E89]/10 text-[#177E89] border border-[#177E89]/30";
        case "AT_RISK":
            return "bg-[#FFC857]/10 text-[#452103] border border-[#FFC857]/50";
        case "OVER_BUDGET":
            return "bg-[#FC814A]/10 text-[#FC814A] border border-[#FC814A]/40";
    }
}

function safeUUID(): string {
    // @ts-ignore
    if (typeof crypto !== "undefined" && crypto?.randomUUID) return crypto.randomUUID();
    return `local_${Math.random().toString(16).slice(2)}_${Date.now()}`;
}

function toBudgetLine(item: BudgetItem): BudgetLine {
    return {
        id: item.id,
        project_id: item.project_id,
        phase: item.phase ?? null,
        category: item.category ?? null,
        cost_code: item.cost_code ?? null,
        description: item.description,
        quantity: item.quantity ?? null,
        unit_cost: item.unit_cost ?? null,
        original_budget: item.original_budget,
        approved_changes: item.approved_changes,
        committed_cost: item.committed_cost,
        actual_cost: item.actual_cost,
        forecast_cost: item.forecast_cost,
        __local: false,
    };
}

export default function BudgetingPage() {
    const searchParams = useSearchParams();
    const paramProjectId = searchParams.get("projectId");

    /**
     * This page can function with NO project selected.
     * - No project: Draft mode (local-only items)
     * - Project selected: load or create budget and persist items
     */
    const [projectId, setProjectId] = useState<string>(paramProjectId ?? "");

    const [phaseFilter, setPhaseFilter] = useState<string>("all");
    const [riskFilter, setRiskFilter] = useState<"all" | "atRisk" | "over">("all");
    const [view, setView] = useState<ViewMode>("summary");

    // Projects state (for dropdown)
    const [projects, setProjects] = useState<ProjectSummary[]>([]);
    const [projectsLoading, setProjectsLoading] = useState(false);
    const [projectsError, setProjectsError] = useState<string | null>(null);

    // API State
    const [budgetData, setBudgetData] = useState<ProjectBudgetWithItems | null>(null);
    const [templates, setTemplates] = useState<BudgetTemplate[]>([]);
    const [showTemplateSelector, setShowTemplateSelector] = useState(false);
    const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);

    // Draft State (when no project selected)
    const [draftItems, setDraftItems] = useState<BudgetLine[]>([]);

    // UI State
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState(false);
    const [loadError, setLoadError] = useState<string | null>(null);

    const isDraftMode = !projectId;

    // Template selector (top-right dropdown)
    const [templateView, setTemplateView] = useState<TemplateType>("COMPREHENSIVE");

    const [form, setForm] = useState<FormState>({
        projectId: projectId,
        phase: "",
        category: "",
        costCode: "",
        description: "",
        quantity: "",
        unitCost: "",
        originalBudget: "",
        approvedChanges: "",
        committedCost: "",
        actualCost: "",
        forecastCost: "",
    });

    // Keep form.projectId in sync if projectId changes
    useEffect(() => {
        setForm((prev) => ({ ...prev, projectId }));
    }, [projectId]);

    // Load projects for dropdown on mount
    useEffect(() => {
        const loadProjects = async () => {
            setProjectsLoading(true);
            setProjectsError(null);
            try {
                type ProjectsResponse =
                    | ProjectSummary[]
                    | { projects: ProjectSummary[] }
                    | { items: ProjectSummary[] };

                const res = (await fetchMyProjects()) as ProjectsResponse;

                let list: ProjectSummary[] = [];

                if (Array.isArray(res)) {
                    list = res;
                } else if ("projects" in res) {
                    list = res.projects;
                } else if ("items" in res) {
                    list = res.items;
                }

                setProjects(list);


            } catch (err: any) {
                console.error(err);
                setProjectsError(err?.message ?? "Failed to load projects.");
                setProjects([]);
            } finally {
                setProjectsLoading(false);
            }
        };

        loadProjects();
    }, []);


    // Load budget data when projectId is selected
    useEffect(() => {
        const load = async () => {
            setLoadError(null);

            // Draft mode: no fetch, page remains interactive with local items
            if (!projectId) {
                setBudgetData(null);
                setShowTemplateSelector(false);
                setTemplates([]);
                setSelectedTemplateId(null);
                return;
            }

            setIsLoading(true);
            setShowTemplateSelector(false);

            try {
                const budget = await fetchProjectBudget(projectId);
                setBudgetData(budget);
            } catch (err: any) {
                const status = err?.status ?? err?.response?.status;

                // If budget doesn't exist, show template selector (only when project is selected)
                if (
                    status === 404 ||
                    err?.message?.includes("404") ||
                    err?.detail?.includes?.("not found") ||
                    err?.data?.detail?.toLowerCase?.().includes("not found") ||
                    err?.data?.detail?.toLowerCase?.().includes("budget not found") ||
                    err?.response?.data?.detail?.toLowerCase?.().includes("budget not found")
                ) {
                    try {
                        const templatesList = await fetchBudgetTemplates();
                        setTemplates(templatesList);
                        setShowTemplateSelector(true);
                        setBudgetData(null);
                    } catch (templErr: any) {
                        console.error(templErr);
                        setLoadError(templErr?.message ?? "Failed to load budget templates.");
                    }
                } else {
                    console.error(err);
                    setLoadError(err?.message ?? "Failed to load budget.");
                }
            } finally {
                setIsLoading(false);
            }
        };

        load();
    }, [projectId]);

    // When budget loads, sync the UI template dropdown to the budget's template (nice UX)
    useEffect(() => {
        const t = budgetData?.budget?.template_type as TemplateType | undefined;
        if (t) setTemplateView(t);
    }, [budgetData?.budget?.template_type]);

    // Effective items: API items when project selected; otherwise draft items
    const items: BudgetLine[] = useMemo(() => {
        if (projectId) return (budgetData?.items ?? []).map(toBudgetLine);
        return draftItems;
    }, [projectId, budgetData, draftItems]);

    // Template type: the user can switch the UI view
    const uiTemplateType: TemplateType = templateView;

    const isComprehensive = uiTemplateType === "COMPREHENSIVE";
    const isStandard = uiTemplateType === "STANDARD";
    const isBasic = uiTemplateType === "BASIC";

    const phasesForProject = useMemo(() => {
        const set = new Set<string>();
        items.forEach((i) => {
            if (i.phase) set.add(i.phase);
        });
        return Array.from(set);
    }, [items]);

    const filteredItems = useMemo(() => {
        return items.filter((item) => {
            const revised = item.original_budget + item.approved_changes;
            const status = getStatus(revised, item.forecast_cost);

            if (phaseFilter !== "all" && item.phase !== phaseFilter) return false;
            if (riskFilter === "atRisk" && status !== "AT_RISK") return false;
            if (riskFilter === "over" && status !== "OVER_BUDGET") return false;

            return true;
        });
    }, [items, phaseFilter, riskFilter]);

    // Totals: use API summary when loaded; otherwise compute from items.
    // IMPORTANT: variancePct is ALWAYS a number in percent units.
    const totals = useMemo(() => {
        if (budgetData && projectId) {
            const vpRaw = (budgetData.summary as any)?.variance_percentage;
            const variancePct = typeof vpRaw === "number" ? vpRaw : Number(vpRaw ?? 0);

            return {
                original: budgetData.summary.total_original,
                changes: budgetData.summary.total_changes,
                revised: budgetData.summary.total_revised,
                committed: budgetData.summary.total_committed,
                actual: budgetData.summary.total_actual,
                forecast: budgetData.summary.total_forecast,
                variance: budgetData.summary.total_variance,
                variancePct,
            };
        }

        const original = items.reduce((sum, x) => sum + (x.original_budget || 0), 0);
        const changes = items.reduce((sum, x) => sum + (x.approved_changes || 0), 0);
        const revised = original + changes;
        const committed = items.reduce((sum, x) => sum + (x.committed_cost || 0), 0);
        const actual = items.reduce((sum, x) => sum + (x.actual_cost || 0), 0);
        const forecast = items.reduce((sum, x) => sum + (x.forecast_cost || 0), 0);
        const variance = revised - forecast;

        const variancePct = revised === 0 ? 0 : (variance / revised) * 100;

        return {
            original,
            changes,
            revised,
            committed,
            actual,
            forecast,
            variance,
            variancePct,
        };
    }, [budgetData, projectId, items]);

    const topOverBudget = useMemo(() => {
        return [...filteredItems]
            .map((item) => {
                const revised = item.original_budget + item.approved_changes;
                const variance = revised - item.forecast_cost;
                return { item, revised, variance };
            })
            .filter((x) => x.revised > 0 && x.variance < 0)
            .sort((a, b) => a.variance - b.variance)
            .slice(0, 3);
    }, [filteredItems]);

    const byPhaseShare = useMemo(() => {
        const map: Record<string, { revised: number; actual: number; forecast: number }> = {};
        filteredItems.forEach((item) => {
            const key = item.phase || item.category || "Uncategorized";
            if (!map[key]) map[key] = { revised: 0, actual: 0, forecast: 0 };
            map[key].revised += item.original_budget + item.approved_changes;
            map[key].actual += item.actual_cost;
            map[key].forecast += item.forecast_cost;
        });

        const entries = Object.entries(map)
            .map(([phase, values]) => (values.revised > 0 ? { phase, ...values } : null))
            .filter(Boolean) as {
                phase: string;
                revised: number;
                actual: number;
                forecast: number;
            }[];

        const totalRevised = entries.reduce((sum, e) => sum + e.revised, 0);

        return entries
            .map((e) => ({
                ...e,
                share: totalRevised === 0 ? 0 : e.revised / totalRevised,
                actualPct: e.revised === 0 ? 0 : e.actual / e.revised,
            }))
            .sort((a, b) => b.revised - a.revised)
            .slice(0, 4);
    }, [filteredItems]);

    const currentProjectName =
        projectId && budgetData?.summary?.project_name
            ? budgetData.summary.project_name
            : projectId
                ? "Selected project"
                : "No project selected";

    function openNewItemModal() {
        setEditingId(null);
        setForm({
            projectId,
            phase: "",
            category: "",
            costCode: "",
            description: "",
            quantity: "",
            unitCost: "",
            originalBudget: "",
            approvedChanges: "",
            committedCost: "",
            actualCost: "",
            forecastCost: "",
        });
        setIsModalOpen(true);
    }

    function openEditModal(item: BudgetLine) {
        setEditingId(item.id);
        setForm({
            id: item.id,
            projectId: item.project_id,
            phase: item.phase || "",
            category: item.category || "",
            costCode: item.cost_code || "",
            description: item.description,
            quantity: item.quantity?.toString() ?? "",
            unitCost: item.unit_cost?.toString() ?? "",
            originalBudget: item.original_budget.toString(),
            approvedChanges: item.approved_changes.toString(),
            committedCost: item.committed_cost.toString(),
            actualCost: item.actual_cost.toString(),
            forecastCost: item.forecast_cost.toString(),
        });
        setIsModalOpen(true);
    }

    function handleFormChange(e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) {
        const { name, value } = e.target;
        setForm((prev) => ({ ...prev, [name]: value }));
    }

    async function handleSave(e: React.FormEvent) {
        e.preventDefault();

        const isEdit = !!editingId;

        const payload: BudgetItemCreatePayload = {
            phase: form.phase || undefined,
            category: form.category || undefined,
            cost_code: form.costCode || undefined,
            description: form.description || "",
            quantity: form.quantity ? Number(form.quantity) : undefined,
            unit_cost: form.unitCost ? Number(form.unitCost) : undefined,
            original_budget: Number(form.originalBudget || 0),
            approved_changes: Number(form.approvedChanges || 0),
            committed_cost: Number(form.committedCost || 0),
            actual_cost: Number(form.actualCost || 0),
            forecast_cost: Number(form.forecastCost || 0),
        };

        // Draft mode: local-only save
        if (!projectId) {
            const line: BudgetLine = {
                id: editingId ?? safeUUID(),
                project_id: "",
                phase: payload.phase ?? null,
                category: payload.category ?? null,
                cost_code: payload.cost_code ?? null,
                description: payload.description ?? "",
                quantity: payload.quantity ?? null,
                unit_cost: payload.unit_cost ?? null,
                original_budget: payload.original_budget ?? 0,
                approved_changes: payload.approved_changes ?? 0,
                committed_cost: payload.committed_cost ?? 0,
                actual_cost: payload.actual_cost ?? 0,
                forecast_cost: payload.forecast_cost ?? 0,
                __local: true,
            };

            setDraftItems((prev) => {
                if (isEdit) return prev.map((x) => (x.id === editingId ? line : x));
                return [line, ...prev];
            });

            setIsModalOpen(false);
            setEditingId(null);
            return;
        }

        // Project selected: persist via API
        try {
            if (isEdit) {
                await updateBudgetItem(editingId!, payload);
            } else {
                await createBudgetItem(projectId, payload);
            }

            const budget = await fetchProjectBudget(projectId);
            setBudgetData(budget);

            setIsModalOpen(false);
            setEditingId(null);
        } catch (err: any) {
            console.error(err);
            setLoadError(err?.message ?? "Failed to save item");
        }
    }

    async function handleDelete(item: BudgetLine) {
        if (!window.confirm("Remove this budget item?")) return;

        // Draft mode: delete locally
        if (!projectId || item.__local) {
            setDraftItems((prev) => prev.filter((x) => x.id !== item.id));
            return;
        }

        // Project mode: delete via API
        try {
            await deleteBudgetItem(item.id);
            const budget = await fetchProjectBudget(projectId);
            setBudgetData(budget);
        } catch (err: any) {
            console.error(err);
            setLoadError(err?.message ?? "Failed to delete item");
        }
    }

    async function handleCreateBudget() {
        if (!projectId) {
            setLoadError("Select or create a project before creating a budget.");
            return;
        }
        if (!selectedTemplateId) return;

        try {
            await createProjectBudget(projectId, {
                template_id: selectedTemplateId,
                budget_name: `${currentProjectName} Budget`,
            });

            const budget = await fetchProjectBudget(projectId);
            setBudgetData(budget);
            setShowTemplateSelector(false);
        } catch (err: any) {
            console.error(err);
            setLoadError(err?.message ?? "Failed to create budget");
        }
    }

    return (
        <div className="flex flex-col gap-6">
            {/* Header */}
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#FC814A]/10 border border-[#FC814A]/60">
                        <DollarSign size={20} className="text-[#FC814A]" />
                    </div>
                    <div className="flex flex-col gap-0.5">
                        <h1 className="text-xl font-semibold text-slate-900">Budgeting & Cost Control</h1>
                        <p className="text-xs text-slate-500">
                            Track original budgets, changes, commitments, and forecast in one place.
                        </p>
                    </div>
                </div>

                <div className="flex flex-col items-end gap-1">
                    {loadError && <span className="text-[10px] text-red-500">{loadError}</span>}
                    {isLoading && <span className="text-[10px] text-slate-500">Loading budget…</span>}
                    {projectsError && <span className="text-[10px] text-red-500">{projectsError}</span>}

                    <div className="flex items-center gap-2">
                        {/* Template dropdown (replaces the old top-right Project dropdown) */}
                        <div className="hidden md:flex items-center gap-2">
                            <span className="text-[10px] text-slate-500">Template</span>

                            <div className="relative">
                                <select
                                    value={templateView}
                                    onChange={(e) => setTemplateView(e.target.value as TemplateType)}
                                    className="
                    appearance-none rounded-full border border-slate-200 bg-white
                    px-3 py-2 pr-8 text-[11px] text-slate-700
                    focus:outline-none focus:ring-2 focus:ring-[#177E89]/60
                    w-48
                  "
                                >
                                    <option value="COMPREHENSIVE">Comprehensive</option>
                                    <option value="STANDARD">Standard</option>
                                    <option value="BASIC">Basic</option>
                                </select>

                                <ChevronDown className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 h-3 w-3 text-slate-400" />
                            </div>
                        </div>

                        <button
                            type="button"
                            onClick={openNewItemModal}
                            className="inline-flex items-center gap-2 rounded-full px-3 py-2 text-xs font-semibold bg-[#FC814A] text-white shadow-sm hover:bg-[#e36f3a] transition-colors"
                        >
                            <Plus size={14} />
                            <span>New budget item</span>
                        </button>
                    </div>
                </div>
            </div>

            {/* Template Selection Modal (only when project selected and no budget exists) */}
            {showTemplateSelector && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
                    <div className="w-full max-w-2xl rounded-2xl bg-white shadow-xl border border-slate-200 p-6">
                        <h2 className="text-lg font-semibold text-slate-900 mb-2">Choose Your Budget Template</h2>
                        <p className="text-sm text-slate-600 mb-4">
                            Select the template that best fits your needs. You can change this later.
                        </p>

                        <div className="grid gap-3">
                            {templates.map((template) => (
                                <button
                                    key={template.id}
                                    type="button"
                                    onClick={() => setSelectedTemplateId(template.id)}
                                    className={`
                    text-left rounded-xl border-2 p-4 transition-all
                    ${selectedTemplateId === template.id ? "border-[#FC814A] bg-[#FC814A]/5" : "border-slate-200 hover:border-slate-300"}
                  `}
                                >
                                    <div className="flex items-start justify-between">
                                        <div className="flex-1">
                                            <h3 className="text-sm font-semibold text-slate-900">{template.name}</h3>
                                            <p className="text-xs text-slate-600 mt-1">{template.description}</p>
                                            <div className="flex flex-wrap gap-1 mt-2">
                                                {template.fields_config.features.map((feature) => (
                                                    <span
                                                        key={feature}
                                                        className="inline-flex items-center px-2 py-0.5 rounded-full text-[9px] bg-slate-100 text-slate-600"
                                                    >
                                                        {feature}
                                                    </span>
                                                ))}
                                            </div>
                                        </div>
                                        <div className="ml-3">
                                            <div
                                                className={`
                          h-5 w-5 rounded-full border-2 flex items-center justify-center
                          ${selectedTemplateId === template.id ? "border-[#FC814A] bg-[#FC814A]" : "border-slate-300"}
                        `}
                                            >
                                                {selectedTemplateId === template.id && <div className="h-2 w-2 rounded-full bg-white" />}
                                            </div>
                                        </div>
                                    </div>
                                </button>
                            ))}
                        </div>

                        <div className="flex justify-end gap-2 mt-6">
                            <button
                                type="button"
                                onClick={() => setShowTemplateSelector(false)}
                                className="rounded-full px-4 py-2 text-sm border border-slate-200 text-slate-600 hover:bg-slate-50"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                disabled={!selectedTemplateId}
                                onClick={handleCreateBudget}
                                className="rounded-full px-4 py-2 text-sm font-semibold bg-[#FC814A] text-white shadow-sm hover:bg-[#e36f3a] disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                Create Budget
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Filters + View toggles */}
            <div className="rounded-2xl border border-slate-200 bg-white shadow-sm px-3 py-3 flex flex-col gap-3">
                <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-3">
                        {/* Project dropdown (ONLY spot for project selection now) */}
                        <div className="flex items-center gap-2">
                            <span className="text-[11px] font-medium text-slate-600">Project</span>

                            <div className="relative">
                                <select
                                    value={projectId}
                                    onChange={(e) => setProjectId(e.target.value)}
                                    className="appearance-none rounded-full border border-slate-200 bg-white px-3 py-1.5 pr-7 text-[11px] text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#177E89]/60 w-56"
                                >
                                    <option key="draft" value="">
                                        Select Project
                                    </option>

                                    {projectsLoading ? (
                                        <option key="loading" disabled value="__loading">
                                            Loading projects…
                                        </option>
                                    ) : projects.length === 0 ? (
                                        <option key="none" disabled value="__none">
                                            No projects yet
                                        </option>
                                    ) : (
                                        projects.map((p) => (
                                            <option key={p.project_id} value={p.project_id}>
                                                {p.project_name}
                                            </option>
                                        ))
                                    )}
                                </select>


                                <ChevronDown className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 h-3 w-3 text-slate-400" />
                            </div>
                        </div>

                        {phasesForProject.length > 0 && (
                            <div className="flex items-center gap-2">
                                <span className="text-[11px] font-medium text-slate-600">Phase</span>
                                <div className="relative">
                                    <select
                                        value={phaseFilter}
                                        onChange={(e) => setPhaseFilter(e.target.value)}
                                        className="appearance-none rounded-full border border-slate-200 bg-white px-3 py-1.5 pr-7 text-[11px] text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#177E89]/60"
                                    >
                                        <option value="all">All phases</option>
                                        {phasesForProject.map((p) => (
                                            <option key={p} value={p}>
                                                {p}
                                            </option>
                                        ))}
                                    </select>
                                    <ChevronDown className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 h-3 w-3 text-slate-400" />
                                </div>
                            </div>
                        )}

                        <div className="flex items-center gap-2">
                            <Filter size={14} className="text-slate-500" />
                            <div className="flex gap-1 rounded-full bg-slate-50 p-1">
                                <button
                                    type="button"
                                    onClick={() => setRiskFilter("all")}
                                    className={`px-2 py-0.5 rounded-full text-[10px] ${riskFilter === "all" ? "bg-white text-slate-800 shadow-sm" : "text-slate-500"
                                        }`}
                                >
                                    All
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setRiskFilter("atRisk")}
                                    className={`px-2 py-0.5 rounded-full text-[10px] ${riskFilter === "atRisk" ? "bg-white text-[#FFC857] shadow-sm" : "text-slate-500"
                                        }`}
                                >
                                    At risk
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setRiskFilter("over")}
                                    className={`px-2 py-0.5 rounded-full text-[10px] ${riskFilter === "over" ? "bg-white text-[#FC814A] shadow-sm" : "text-slate-500"
                                        }`}
                                >
                                    Over budget
                                </button>
                            </div>
                        </div>
                    </div>

                    <div className="flex items-center gap-2">
                        <span className="text-[10px] text-slate-500">View</span>
                        <div className="flex gap-1 rounded-full bg-slate-50 p-1">
                            <button
                                type="button"
                                onClick={() => setView("summary")}
                                className={`px-2.5 py-0.5 rounded-full text-[10px] flex items-center gap-1 ${view === "summary" ? "bg-white text-slate-800 shadow-sm" : "text-slate-500"
                                    }`}
                            >
                                <BarChart3 size={12} />
                                Summary
                            </button>
                            <button
                                type="button"
                                onClick={() => setView("detail")}
                                className={`px-2.5 py-0.5 rounded-full text-[10px] ${view === "detail" ? "bg-white text-slate-800 shadow-sm" : "text-slate-500"
                                    }`}
                            >
                                Detail
                            </button>
                        </div>
                    </div>
                </div>
            </div>

            {/* Summary cards + detail */}
            <div className="grid grid-cols-1 xl:grid-cols-[2.1fr,1fr] gap-6">
                <div className="flex flex-col gap-4">
                    {/* Summary strip */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
                        <div className="rounded-2xl border border-slate-200 bg-gradient-to-br from-[#FC814A]/18 via-white to-[#177E89]/10 px-3 py-3 flex flex-col gap-1">
                            <span className="text-[10px] font-medium text-slate-600">Revised budget</span>
                            <span className="text-sm font-semibold text-slate-900">{formatCurrency(totals.revised)}</span>
                            <span className="text-[10px] text-slate-500">
                                Original {formatCurrency(totals.original)} + {formatCurrency(totals.changes)} in changes
                            </span>
                        </div>

                        {isComprehensive && (
                            <div className="rounded-2xl border border-slate-200 bg-gradient-to-br from-[#177E89]/15 via-white to-[#141B41]/6 px-3 py-3 flex flex-col gap-1">
                                <span className="text-[10px] font-medium text-slate-600">Committed</span>
                                <span className="text-sm font-semibold text-slate-900">{formatCurrency(totals.committed)}</span>
                                <span className="text-[10px] text-slate-500">
                                    {totals.revised > 0 ? `${Math.round((totals.committed / (totals.revised || 1)) * 100)}% of revised` : "—"}
                                </span>
                            </div>
                        )}

                        <div className="rounded-2xl border border-slate-200 bg-gradient-to-br from-[#141B41]/12 via-white to-[#177E89]/10 px-3 py-3 flex flex-col gap-1">
                            <span className="text-[10px] font-medium text-slate-600">Actuals</span>
                            <span className="text-sm font-semibold text-slate-900">{formatCurrency(totals.actual)}</span>
                            <span className="text-[10px] text-slate-500">
                                {totals.revised > 0 ? `${Math.round((totals.actual / (totals.revised || 1)) * 100)}% spent` : "—"}
                            </span>
                        </div>

                        <div className="rounded-2xl border border-slate-200 bg-gradient-to-br from-[#FC814A]/10 via-white to-[#FFC857]/20 px-3 py-3 flex flex-col gap-1">
                            <span className="text-[10px] font-medium text-slate-600 flex items-center gap-1">Forecast variance</span>
                            <div className="flex items-center gap-1">
                                <span className={`text-sm font-semibold ${totals.variance >= 0 ? "text-[#177E89]" : "text-[#FC814A]"}`}>
                                    {formatCurrency(totals.variance)}
                                </span>
                                {totals.variance >= 0 ? (
                                    <ArrowUpRight size={14} className="text-[#177E89]" />
                                ) : (
                                    <ArrowDownRight size={14} className="text-[#FC814A]" />
                                )}
                            </div>
                            <span className="text-[10px] text-slate-500">
                                {totals.revised > 0 ? `${Number(totals.variancePct ?? 0).toFixed(1)}% vs. revised` : "—"}
                            </span>
                        </div>
                    </div>

                    {/* Detail table */}
                    <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
                        <div className="flex items-center justify-between px-3 py-2 border-b border-slate-100">
                            <div className="flex items-center gap-1.5">
                                <span className="text-xs font-semibold text-slate-800">Budget detail</span>
                                <span className="text-[10px] text-slate-400">{filteredItems.length} line items</span>
                            </div>
                            <div className="flex items-center gap-2 text-[10px] text-slate-500">
                                <Info size={11} />
                                <span>Variance = Revised budget – Forecast at completion</span>
                            </div>
                        </div>

                        <div className="w-full overflow-x-auto">
                            <table className="min-w-full text-[11px]">
                                <thead>
                                    <tr className="bg-slate-50 text-slate-500 border-b border-slate-100">
                                        {isComprehensive && <th className="px-3 py-2 text-left font-medium whitespace-nowrap">Phase</th>}
                                        {(isComprehensive || isStandard) && (
                                            <th className="px-3 py-2 text-left font-medium whitespace-nowrap">Category</th>
                                        )}
                                        {isComprehensive && <th className="px-3 py-2 text-left font-medium whitespace-nowrap">Cost code</th>}
                                        <th className="px-3 py-2 text-left font-medium whitespace-nowrap">Description</th>
                                        <th className="px-3 py-2 text-right font-medium whitespace-nowrap">Original</th>
                                        {(isComprehensive || isStandard) && (
                                            <th className="px-3 py-2 text-right font-medium whitespace-nowrap">Changes</th>
                                        )}
                                        {(isComprehensive || isStandard) && (
                                            <th className="px-3 py-2 text-right font-medium whitespace-nowrap">Revised</th>
                                        )}
                                        {isComprehensive && (
                                            <th className="px-3 py-2 text-right font-medium whitespace-nowrap">Committed</th>
                                        )}
                                        <th className="px-3 py-2 text-right font-medium whitespace-nowrap">Actual</th>
                                        <th className="px-3 py-2 text-right font-medium whitespace-nowrap">Forecast</th>
                                        {!isBasic && (
                                            <>
                                                <th className="px-3 py-2 text-right font-medium whitespace-nowrap">Var</th>
                                                <th className="px-3 py-2 text-right font-medium whitespace-nowrap">Var %</th>
                                            </>
                                        )}
                                        <th className="px-3 py-2 text-center font-medium whitespace-nowrap">Status</th>
                                        <th className="px-3 py-2 text-center font-medium whitespace-nowrap">Actions</th>
                                    </tr>
                                </thead>

                                <tbody>
                                    {filteredItems.length === 0 && (
                                        <tr>
                                            <td
                                                colSpan={isComprehensive ? 13 : isStandard ? 10 : 7}
                                                className="px-3 py-6 text-center text-[11px] text-slate-400"
                                            >
                                                No budget items yet. Add your first line item to start building your budget.
                                            </td>
                                        </tr>
                                    )}

                                    {filteredItems.map((item, idx) => {
                                        const revised = item.original_budget + item.approved_changes;
                                        const variance = revised - item.forecast_cost;
                                        const variancePct = revised === 0 ? 0 : (variance / revised) * 100;
                                        const status = getStatus(revised, item.forecast_cost);
                                        const isOdd = idx % 2 === 1;

                                        return (
                                            <tr
                                                key={item.id}
                                                className={`border-b border-slate-100 ${isOdd ? "bg-slate-50/40" : "bg-white"} hover:bg-[#FC814A]/3`}
                                            >
                                                {isComprehensive && (
                                                    <td className="px-3 py-2 whitespace-nowrap text-slate-700">{item.phase || "—"}</td>
                                                )}
                                                {(isComprehensive || isStandard) && (
                                                    <td className="px-3 py-2 whitespace-nowrap text-slate-700">{item.category || "—"}</td>
                                                )}
                                                {isComprehensive && (
                                                    <td className="px-3 py-2 whitespace-nowrap text-slate-700">{item.cost_code || "—"}</td>
                                                )}
                                                <td className="px-3 py-2 text-slate-700 max-w-xs">
                                                    <div className="truncate">{item.description}</div>
                                                </td>
                                                <td className="px-3 py-2 text-right whitespace-nowrap text-slate-700">
                                                    {formatCurrency(item.original_budget)}
                                                </td>

                                                {(isComprehensive || isStandard) && (
                                                    <td className="px-3 py-2 text-right whitespace-nowrap text-slate-700">
                                                        {formatCurrency(item.approved_changes)}
                                                    </td>
                                                )}

                                                {(isComprehensive || isStandard) && (
                                                    <td className="px-3 py-2 text-right whitespace-nowrap text-slate-700">
                                                        {formatCurrency(revised)}
                                                    </td>
                                                )}

                                                {isComprehensive && (
                                                    <td className="px-3 py-2 text-right whitespace-nowrap text-slate-700">
                                                        {formatCurrency(item.committed_cost)}
                                                    </td>
                                                )}

                                                <td className="px-3 py-2 text-right whitespace-nowrap text-slate-700">
                                                    {formatCurrency(item.actual_cost)}
                                                </td>
                                                <td className="px-3 py-2 text-right whitespace-nowrap text-slate-700">
                                                    {formatCurrency(item.forecast_cost)}
                                                </td>

                                                {!isBasic && (
                                                    <>
                                                        <td className="px-3 py-2 text-right whitespace-nowrap">
                                                            <span
                                                                className={`inline-flex items-center gap-0.5 ${variance >= 0 ? "text-[#177E89]" : "text-[#FC814A]"
                                                                    }`}
                                                            >
                                                                {formatCurrency(variance)}
                                                                {variance >= 0 ? <ArrowUpRight size={11} /> : <ArrowDownRight size={11} />}
                                                            </span>
                                                        </td>
                                                        <td className="px-3 py-2 text-right whitespace-nowrap text-slate-700">
                                                            {revised > 0 ? `${(variancePct).toFixed(1)}%` : "—"}
                                                        </td>
                                                    </>
                                                )}

                                                <td className="px-3 py-2 text-center whitespace-nowrap">
                                                    <span
                                                        className={`inline-flex items-center justify-center rounded-full px-2 py-0.5 text-[9px] font-semibold ${statusClasses(status)}`}
                                                    >
                                                        {statusLabel(status)}
                                                    </span>
                                                </td>

                                                <td className="px-3 py-2 text-center whitespace-nowrap">
                                                    <div className="inline-flex items-center gap-1.5">
                                                        <button
                                                            type="button"
                                                            onClick={() => openEditModal(item)}
                                                            className="h-6 w-6 flex items-center justify-center rounded-full border border-slate-200 text-slate-500 hover:bg-slate-50"
                                                        >
                                                            <Pencil size={11} />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleDelete(item)}
                                                            className="h-6 w-6 flex items-center justify-center rounded-full border border-slate-200 text-slate-500 hover:bg-red-50 hover:text-[#FC814A]"
                                                        >
                                                            <Trash2 size={11} />
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>

                {/* Insights panel */}
                <div className="flex flex-col gap-3">
                    <div className="rounded-2xl border border-slate-200 bg-white shadow-sm px-3 py-3 flex flex-col gap-2">
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-slate-800">Budget insights</span>
                            <span className="text-[10px] text-slate-400">{currentProjectName}</span>
                        </div>

                        <div className="space-y-2">
                            <div className="flex items-center gap-2 text-[10px] text-slate-500">
                                <Info size={11} />
                                <span>
                                    Keep variance positive to stay under budget. Forecast is where you{" "}
                                    <span className="font-semibold">actually</span> expect to land.
                                </span>
                            </div>

                            <div className="rounded-xl border border-slate-100 bg-slate-50/80 px-2 py-2 flex flex-col gap-1">
                                <span className="text-[10px] font-semibold text-slate-700">Top over-budget risks</span>
                                {topOverBudget.length === 0 && (
                                    <span className="text-[10px] text-slate-400">No items currently forecast over budget.</span>
                                )}
                                {topOverBudget.map(({ item, revised, variance }) => (
                                    <div key={item.id} className="flex items-start justify-between gap-2">
                                        <div className="flex flex-col">
                                            <span className="text-[10px] font-semibold text-slate-800">
                                                {item.cost_code || item.category || "Item"} – {item.phase || item.description}
                                            </span>
                                            <span className="text-[10px] text-slate-500 line-clamp-2">{item.description}</span>
                                        </div>
                                        <div className="flex flex-col items-end text-[10px]">
                                            <span className="text-[#FC814A] inline-flex items-center gap-0.5">
                                                {formatCurrency(variance)}
                                                <ArrowDownRight size={10} />
                                            </span>
                                            <span className="text-slate-400">vs {formatCurrency(revised)}</span>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>

                        <div className="mt-1 rounded-xl border border-slate-100 bg-slate-50/80 px-2 py-2 flex flex-col gap-2">
                            <span className="text-[10px] font-semibold text-slate-700">
                                {isComprehensive ? "Phase" : "Category"} distribution
                            </span>
                            {byPhaseShare.length === 0 && (
                                <span className="text-[10px] text-slate-400">Add budget items to see distribution.</span>
                            )}
                            <div className="space-y-2">
                                {byPhaseShare.map((p) => (
                                    <div key={p.phase} className="flex flex-col gap-1">
                                        <div className="flex items-center justify-between">
                                            <span className="text-[10px] text-slate-600">{p.phase}</span>
                                            <span className="text-[10px] text-slate-500">
                                                {formatCurrency(p.revised)} • {(p.share * 100).toFixed(1)}%
                                            </span>
                                        </div>
                                        <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
                                            <div
                                                className="h-full rounded-full bg-[#FC814A]"
                                                style={{ width: `${Math.min(p.share * 100, 100)}%` }}
                                            />
                                        </div>
                                        <div className="flex justify-between text-[9px] text-slate-500">
                                            <span>
                                                Actuals: {p.revised > 0 ? `${Math.round((p.actual / (p.revised || 1)) * 100)}%` : "—"}
                                            </span>
                                            <span>Forecast: {formatCurrency(p.forecast)}</span>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>

                    {/* Budget guardrail removed (per request) */}
                </div>
            </div>

            {/* Add/Edit modal */}
            {isModalOpen && (
                <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40">
                    <div className="w-full max-w-lg rounded-2xl bg-white shadow-xl border border-slate-200 p-4 max-h-[85vh] overflow-y-auto">
                        <div className="flex items-center justify-between mb-2">
                            <h2 className="text-sm font-semibold text-slate-900">
                                {editingId ? "Edit budget item" : "New budget item"}
                            </h2>
                            <button
                                type="button"
                                onClick={() => {
                                    setIsModalOpen(false);
                                    setEditingId(null);
                                }}
                                className="text-[11px] text-slate-400 hover:text-slate-600"
                            >
                                Close
                            </button>
                        </div>

                        <form className="space-y-3 text-xs" onSubmit={handleSave}>
                            <div className="grid grid-cols-2 gap-2">
                                {isComprehensive && (
                                    <div className="space-y-1">
                                        <label className="block text-[11px] font-medium text-slate-700">Phase</label>
                                        <input
                                            type="text"
                                            name="phase"
                                            value={form.phase}
                                            onChange={handleFormChange}
                                            placeholder="Framing, MEP, Finishes…"
                                            className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#177E89]/70"
                                        />
                                    </div>
                                )}

                                {(isComprehensive || isStandard) && (
                                    <div className="space-y-1">
                                        <label className="block text-[11px] font-medium text-slate-700">Category</label>
                                        <input
                                            type="text"
                                            name="category"
                                            value={form.category}
                                            onChange={handleFormChange}
                                            placeholder="Framing labor, Electrical…"
                                            className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#177E89]/70"
                                        />
                                    </div>
                                )}

                                {isComprehensive && (
                                    <div className="space-y-1">
                                        <label className="block text-[11px] font-medium text-slate-700">Cost code</label>
                                        <input
                                            type="text"
                                            name="costCode"
                                            value={form.costCode}
                                            onChange={handleFormChange}
                                            placeholder="03-200"
                                            className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#177E89]/70"
                                        />
                                    </div>
                                )}
                            </div>

                            <div className="space-y-1">
                                <label className="block text-[11px] font-medium text-slate-700">Description</label>
                                <input
                                    type="text"
                                    name="description"
                                    value={form.description}
                                    onChange={handleFormChange}
                                    placeholder="Describe the scope of this cost line"
                                    className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#177E89]/70"
                                />
                            </div>

                            {isComprehensive && (
                                <div className="grid grid-cols-2 gap-2">
                                    <div className="space-y-1">
                                        <label className="block text-[11px] font-medium text-slate-700">Quantity</label>
                                        <input
                                            type="number"
                                            name="quantity"
                                            value={form.quantity}
                                            onChange={handleFormChange}
                                            className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#177E89]/70"
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <label className="block text-[11px] font-medium text-slate-700">Unit cost</label>
                                        <input
                                            type="number"
                                            name="unitCost"
                                            value={form.unitCost}
                                            onChange={handleFormChange}
                                            className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#177E89]/70"
                                        />
                                    </div>
                                </div>
                            )}

                            <div className="grid grid-cols-3 gap-2">
                                <div className="space-y-1">
                                    <label className="block text-[11px] font-medium text-slate-700">Original budget</label>
                                    <input
                                        type="number"
                                        name="originalBudget"
                                        value={form.originalBudget}
                                        onChange={handleFormChange}
                                        className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#177E89]/70"
                                    />
                                </div>

                                {(isComprehensive || isStandard) && (
                                    <div className="space-y-1">
                                        <label className="block text-[11px] font-medium text-slate-700">Approved changes</label>
                                        <input
                                            type="number"
                                            name="approvedChanges"
                                            value={form.approvedChanges}
                                            onChange={handleFormChange}
                                            className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#177E89]/70"
                                        />
                                    </div>
                                )}

                                {isComprehensive && (
                                    <div className="space-y-1">
                                        <label className="block text-[11px] font-medium text-slate-700">Committed</label>
                                        <input
                                            type="number"
                                            name="committedCost"
                                            value={form.committedCost}
                                            onChange={handleFormChange}
                                            className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#177E89]/70"
                                        />
                                    </div>
                                )}
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                                <div className="space-y-1">
                                    <label className="block text-[11px] font-medium text-slate-700">Actual</label>
                                    <input
                                        type="number"
                                        name="actualCost"
                                        value={form.actualCost}
                                        onChange={handleFormChange}
                                        className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#177E89]/70"
                                    />
                                </div>

                                <div className="space-y-1">
                                    <label className="block text-[11px] font-medium text-slate-700">Forecast at completion</label>
                                    <input
                                        type="number"
                                        name="forecastCost"
                                        value={form.forecastCost}
                                        onChange={handleFormChange}
                                        className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#177E89]/70"
                                    />
                                </div>
                            </div>

                            <div className="flex items-center justify-end gap-2 pt-2">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setIsModalOpen(false);
                                        setEditingId(null);
                                    }}
                                    className="rounded-full px-3 py-1.5 text-xs border border-slate-200 text-slate-600 hover:bg-slate-50"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold bg-[#FC814A] text-white shadow-sm hover:bg-[#e36f3a]"
                                >
                                    <Plus size={12} />
                                    <span>{editingId ? "Save changes" : "Add to budget"}</span>
                                </button>
                            </div>

                            {!projectId && (
                                <div className="pt-2 text-[10px] text-slate-500">
                                    Saving is local only until you select/create a project.
                                </div>
                            )}
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
