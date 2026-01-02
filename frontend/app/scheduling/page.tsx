"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
    CalendarDays,
    Clock3,
    MapPin,
    Plus,
    X,
    ChevronLeft,
    ChevronRight,
    Pencil,
    Trash2,
} from "lucide-react";
import {
    getToken,
    fetchCalendarEvents,
    createMyEvent,
    updateMyEvent,
    deleteMyEvent,
    fetchMyProjects,
    type CalendarEvent,
    type CreateCalendarEventPayload,
} from "@/app/lib/apiClient";

type ProjectOption = { id: string; name: string };

type FormState = {
    title: string;
    projectId: string;
    startDate: string;
    startTime: string;
    endDate: string;
    endTime: string;
    isAllDay: boolean;
    location: string;
    description: string;
    color: string; // only used when NOT tied to a project
};

const RETRO_COLORS = ["#FF6B6B", "#FFD93D", "#6BCB77", "#4D96FF", "#9D4EDD"];

function formatDateLabel(d: Date) {
    return d.toLocaleDateString(undefined, {
        weekday: "short",
        month: "short",
        day: "numeric",
    });
}

function formatTimeLabel(d: Date | null) {
    if (!d) return "";
    return d.toLocaleTimeString(undefined, {
        hour: "numeric",
        minute: "2-digit",
    });
}

function toLocalInputValue(date: Date) {
    const pad = (n: number) => n.toString().padStart(2, "0");
    const year = date.getFullYear();
    const month = pad(date.getMonth() + 1);
    const day = pad(date.getDate());
    const hours = pad(date.getHours());
    const minutes = pad(date.getMinutes());
    return {
        date: `${year}-${month}-${day}`,
        time: `${hours}:${minutes}`,
    };
}

// local YYYY-MM-DD (prevents UTC “day jump”)
function toLocalYmd(d: Date) {
    const pad = (n: number) => n.toString().padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function buildDateTime(dateStr: string, timeStr: string, isAllDay: boolean) {
    if (!dateStr) return null;

    if (isAllDay) {
        // all-day: pin at 00:00 local
        const d = new Date(`${dateStr}T00:00:00`);
        if (Number.isNaN(d.getTime())) return null;
        return d.toISOString();
    }

    const t = timeStr || "08:00";
    const d = new Date(`${dateStr}T${t}:00`);
    if (Number.isNaN(d.getTime())) return null;
    return d.toISOString();
}

function getDaysInMonth(year: number, monthIndex: number): number {
    return new Date(year, monthIndex + 1, 0).getDate();
}

function isAllDayEvent(e: any) {
    return !!(e?.is_all_day ?? e?.isAllDay ?? e?.isAllDayEvent);
}

function getEventColor(e: any) {
    // Expect backend to supply:
    // - project events: project color
    // - my events: saved color
    // fallback: coral
    return e?.color || "#FC814A";
}

function normalizeEvent(e: any): CalendarEvent {
    return {
        id: e.id,
        title: e.title,
        start: e.start,
        end: e.end ?? null,
        projectId: e.projectId ?? e.project_id ?? null,
        projectName: e.projectName ?? e.project_name ?? null,
        location: e.location ?? null,
        description: e.description ?? null,
        source: e.source ?? "my",
        eventType: e.eventType ?? e.event_type ?? "GENERAL",
        is_all_day: e.is_all_day ?? e.isAllDay ?? false,
        color: e.color ?? null,
    } as any;
}

function sortEvents(list: CalendarEvent[]) {
    return [...list].sort((a: any, b: any) => new Date(a.start).getTime() - new Date(b.start).getTime());
}

export default function SchedulingPage() {
    const router = useRouter();

    const [events, setEvents] = useState<CalendarEvent[]>([]);
    const [projects, setProjects] = useState<ProjectOption[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const [currentMonth, setCurrentMonth] = useState<Date>(new Date());
    const [selectedDate, setSelectedDate] = useState<Date>(new Date());

    const [isModalOpen, setIsModalOpen] = useState(false);
    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState<string | null>(null);

    // edit mode
    const [editingId, setEditingId] = useState<string | null>(null);
    const isEditing = !!editingId;

    const [form, setForm] = useState<FormState>(() => {
        const now = new Date();
        const { date, time } = toLocalInputValue(now);
        const end = new Date(now.getTime() + 60 * 60 * 1000);
        const endVals = toLocalInputValue(end);

        return {
            title: "",
            projectId: "",
            startDate: date,
            startTime: time,
            endDate: endVals.date,
            endTime: endVals.time,
            isAllDay: true, // default all day TRUE
            location: "",
            description: "",
            color: RETRO_COLORS[0],
        };
    });

    // ---------------- LOAD EVENTS + PROJECTS ----------------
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

                const [cal, projs] = await Promise.all([
                    fetchCalendarEvents(),
                    fetchMyProjects(),
                ]);

                if (cancelled) return;

                // Normalize everything so the UI isn't fighting mixed shapes
                const normalized = (cal || []).map((x: any) => normalizeEvent(x));
                setEvents(sortEvents(normalized));

                setProjects(
                    (projs || []).map((p: any) => ({
                        id: String(p.project_id ?? p.id),
                        name: String(p.project_name ?? p.name),
                    }))
                );
            } catch (err: any) {
                console.error("[Scheduling] error loading:", err);
                if (!cancelled) setError(err?.message ?? "Failed to load calendar / projects.");
            } finally {
                if (!cancelled) setLoading(false);
            }
        }

        load();
        return () => {
            cancelled = true;
        };
    }, [router]);

    // ---------------- EVENT DERIVATIONS ----------------
    // show multi-day events on every day they span (inclusive)
    const eventsByDay = useMemo(() => {
        const map = new Map<string, CalendarEvent[]>();

        for (const e of events) {
            const start = new Date((e as any).start);
            const end = (e as any).end ? new Date((e as any).end) : null;

            const startKey = toLocalYmd(start);

            if (!end || end.getTime() <= start.getTime()) {
                const arr = map.get(startKey) ?? [];
                arr.push(e);
                map.set(startKey, arr);
                continue;
            }

            const cursor = new Date(start);
            cursor.setHours(0, 0, 0, 0);

            const endCursor = new Date(end);
            endCursor.setHours(0, 0, 0, 0);

            while (cursor.getTime() <= endCursor.getTime()) {
                const key = toLocalYmd(cursor);
                const arr = map.get(key) ?? [];
                arr.push(e);
                map.set(key, arr);
                cursor.setDate(cursor.getDate() + 1);
            }
        }

        for (const [key, arr] of map.entries()) {
            arr.sort((a: any, b: any) => new Date(a.start).getTime() - new Date(b.start).getTime());
            map.set(key, arr);
        }

        return map;
    }, [events]);

    const year = currentMonth.getFullYear();
    const monthIndex = currentMonth.getMonth();
    const daysInMonth = getDaysInMonth(year, monthIndex);
    const firstOfMonth = new Date(year, monthIndex, 1);
    const startWeekday = firstOfMonth.getDay();

    const todayYmd = toLocalYmd(new Date());

    const calendarCells: {
        date: Date;
        ymd: string;
        isToday: boolean;
        isSelected: boolean;
        events: CalendarEvent[];
    }[] = [];

    for (let d = 1; d <= daysInMonth; d++) {
        const date = new Date(year, monthIndex, d);
        const ymd = toLocalYmd(date);
        const dayEvents = eventsByDay.get(ymd) ?? [];
        const isToday = ymd === todayYmd;
        const isSelected = toLocalYmd(selectedDate) === ymd;

        calendarCells.push({ date, ymd, isToday, isSelected, events: dayEvents });
    }

    const blanksBefore = Array.from({ length: startWeekday }, (_, i) => i);

    const selectedYmd = toLocalYmd(selectedDate);
    const selectedEvents = eventsByDay.get(selectedYmd) ?? [];

    // ---------------- FORM HANDLERS ----------------
    function openNewEventModal(date?: Date) {
        const baseDate = date ?? selectedDate ?? new Date();
        const startVals = toLocalInputValue(baseDate);
        const endDate = new Date(baseDate.getTime() + 60 * 60 * 1000);
        const endVals = toLocalInputValue(endDate);

        setEditingId(null);
        setForm({
            title: "",
            projectId: "",
            startDate: startVals.date,
            startTime: startVals.time,
            endDate: endVals.date,
            endTime: endVals.time,
            isAllDay: true,
            location: "",
            description: "",
            color: RETRO_COLORS[0],
        });
        setSaveError(null);
        setIsModalOpen(true);
    }

    function openEditModal(ev: CalendarEvent) {
        const start = new Date((ev as any).start);
        const end = (ev as any).end ? new Date((ev as any).end) : null;

        const startVals = toLocalInputValue(start);
        const endVals = end ? toLocalInputValue(end) : startVals;

        setEditingId((ev as any).id);

        const projectId = String((ev as any).projectId ?? (ev as any).project_id ?? "");
        const hasProject = !!projectId;

        setForm({
            title: (ev as any).title ?? "",
            projectId,
            startDate: startVals.date,
            startTime: startVals.time,
            endDate: endVals.date,
            endTime: endVals.time,
            isAllDay: isAllDayEvent(ev),
            location: (ev as any).location ?? "",
            description: (ev as any).description ?? "",
            color: hasProject ? "" : ((ev as any).color || RETRO_COLORS[0]),
        });

        setSaveError(null);
        setIsModalOpen(true);
    }

    function handleFormChange(
        e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>
    ) {
        const target = e.target as HTMLInputElement;
        const { name, value, type } = target;

        if (type === "checkbox") {
            setForm((prev) => ({ ...prev, [name]: target.checked }));
            return;
        }
        setForm((prev) => ({ ...prev, [name]: value }));
    }

    // When project is selected, color becomes project-derived; clear user color.
    useEffect(() => {
        if (form.projectId) {
            setForm((prev) => ({ ...prev, color: "" }));
        } else if (!form.color) {
            setForm((prev) => ({ ...prev, color: RETRO_COLORS[0] }));
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [form.projectId]);

    async function handleSave(e: React.FormEvent) {
        e.preventDefault();
        setSaving(true);
        setSaveError(null);

        const token = getToken();
        if (!token) {
            router.push("/login");
            return;
        }

        const title = form.title.trim();
        if (!title) {
            setSaveError("Title is required.");
            setSaving(false);
            return;
        }

        const startIso = buildDateTime(form.startDate, form.startTime, form.isAllDay);
        const endIso = buildDateTime(form.endDate, form.endTime, form.isAllDay);

        if (!startIso) {
            setSaveError("Please provide a valid start date.");
            setSaving(false);
            return;
        }

        if (endIso && new Date(endIso).getTime() < new Date(startIso).getTime()) {
            setSaveError("End must be after start.");
            setSaving(false);
            return;
        }

        const payloadBase: any = {
            title,
            start: startIso,
            end: endIso || null,
            project_id: form.projectId || null,
            location: form.location.trim() || null,
            description: form.description.trim() || null,
            is_all_day: form.isAllDay,
            color: form.projectId ? null : (form.color || null),
        };

        // ✅ Source-of-truth reload (so UI updates without a hard refresh)
        async function refreshCalendar() {
            const cal = await fetchCalendarEvents();
            setEvents(
                (cal || []).slice().sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime())
            );
        }

        try {
            if (!isEditing) {
                const payload: CreateCalendarEventPayload = payloadBase as any;
                await createMyEvent(payload);
            } else {
                await updateMyEvent(editingId!, payloadBase);
            }

            // ✅ Pull the latest from the API (covers defaults like color, server transforms, etc.)
            await refreshCalendar();

            // ⭐ Jump to the saved event’s date so you SEE it immediately
            const startDateObj = new Date(startIso);
            setSelectedDate(startDateObj);
            setCurrentMonth(new Date(startDateObj.getFullYear(), startDateObj.getMonth(), 1));

            setIsModalOpen(false);
        } catch (err: any) {
            console.error("[Scheduling] error saving event:", err);
            setSaveError(err?.message ?? "Error saving event.");
        } finally {
            setSaving(false);
        }
    }

    async function handleDelete(ev: CalendarEvent) {
        if (!confirm("Delete this event?")) return;
        try {
            await deleteMyEvent((ev as any).id);
            setEvents((prev) => prev.filter((x: any) => (x as any).id !== (ev as any).id));
        } catch (err: any) {
            alert(err?.message ?? "Failed to delete event.");
        }
    }

    async function refreshCalendar() {
        const cal = await fetchCalendarEvents();
        setEvents((cal || []).slice().sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime()));
    }

    // ---------------- RENDER ----------------
    return (
        <div className="flex flex-col gap-6">
            {/* Header */}
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#FC814A]/10 border border-[#FC814A]/60">
                        <CalendarDays size={20} className="text-[#FC814A]" />
                    </div>
                    <div className="flex flex-col gap-0.5">
                        <h1 className="text-xl font-semibold text-slate-900">Scheduling & Calendar</h1>
                        <p className="text-xs text-slate-500">
                            View your Pretzel schedule and layer in your own events in a single coral calendar.
                        </p>
                    </div>
                </div>

                {/* only ONE add button */}
                <button
                    type="button"
                    onClick={() => openNewEventModal()}
                    className="inline-flex items-center gap-2 rounded-full px-3 py-2 text-xs font-semibold bg-[#FC814A] text-white shadow-sm hover:bg-[#e36f3a] transition-colors"
                >
                    <Plus size={14} />
                    <span>New calendar item</span>
                </button>
            </div>

            {error && (
                <div className="rounded-2xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                    {error}
                </div>
            )}

            <div className="grid grid-cols-1 xl:grid-cols-[2fr,1.2fr] gap-6">
                {/* Month grid */}
                <div className="rounded-2xl border border-slate-200 bg-white shadow-sm p-3 flex flex-col gap-3">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={() =>
                                    setCurrentMonth((prev) => {
                                        const d = new Date(prev);
                                        d.setMonth(d.getMonth() - 1);
                                        return d;
                                    })
                                }
                                className="h-7 w-7 flex items-center justify-center rounded-full border border-slate-200 text-slate-600 hover:bg-slate-50"
                            >
                                <ChevronLeft size={14} />
                            </button>
                            <button
                                type="button"
                                onClick={() =>
                                    setCurrentMonth((prev) => {
                                        const d = new Date(prev);
                                        d.setMonth(d.getMonth() + 1);
                                        return d;
                                    })
                                }
                                className="h-7 w-7 flex items-center justify-center rounded-full border border-slate-200 text-slate-600 hover:bg-slate-50"
                            >
                                <ChevronRight size={14} />
                            </button>
                            <span className="text-xs font-semibold text-slate-800">
                                {currentMonth.toLocaleDateString(undefined, { month: "long", year: "numeric" })}
                            </span>
                        </div>
                        <span className="text-[11px] text-slate-500">
                            {loading ? "Loading schedule…" : `${events.length} events`}
                        </span>
                    </div>

                    <div className="grid grid-cols-7 gap-1 text-[10px] text-slate-500">
                        <div className="text-center">Sun</div>
                        <div className="text-center">Mon</div>
                        <div className="text-center">Tue</div>
                        <div className="text-center">Wed</div>
                        <div className="text-center">Thu</div>
                        <div className="text-center">Fri</div>
                        <div className="text-center">Sat</div>
                    </div>

                    <div className="grid grid-cols-7 gap-1 text-[10px]">
                        {blanksBefore.map((i) => (
                            <div key={`blank-${i}`} />
                        ))}
                        {calendarCells.map((cell) => (
                            <button
                                key={cell.ymd}
                                type="button"
                                onClick={() => setSelectedDate(cell.date)}
                                className={`
                  min-h-[64px] rounded-md border px-1.5 py-1 flex flex-col items-stretch text-left
                  transition-colors
                  ${cell.isSelected
                                        ? "border-[#FC814A] bg-[#FFF3EC]"
                                        : cell.isToday
                                            ? "border-[#177E89] bg-[#F0FAFB]"
                                            : "border-slate-200 bg-white hover:bg-slate-50"
                                    }
                `}
                            >
                                <div className="flex items-center justify-between">
                                    <span className="text-[10px] font-semibold text-slate-700">{cell.date.getDate()}</span>
                                    {cell.isToday && (
                                        <span className="text-[9px] px-1 py-0.5 rounded-full bg-[#177E89]/10 text-[#177E89]">
                                            Today
                                        </span>
                                    )}
                                </div>

                                <div className="mt-0.5 flex flex-col gap-0.5">
                                    {cell.events.slice(0, 3).map((ev) => {
                                        const isAllDay = isAllDayEvent(ev);
                                        const color = getEventColor(ev);
                                        return (
                                            <span
                                                key={`${cell.ymd}-${(ev as any).id}`}
                                                className={`px-1 py-0.5 rounded-full text-[9px] truncate text-white ${isAllDay ? "opacity-95" : ""
                                                    }`}
                                                style={{ backgroundColor: color }}
                                                title={isAllDay ? "All day" : ""}
                                            >
                                                {(ev as any).title}
                                            </span>
                                        );
                                    })}
                                    {cell.events.length > 3 && (
                                        <span className="text-[9px] text-slate-400">+{cell.events.length - 3} more</span>
                                    )}
                                </div>
                            </button>
                        ))}
                    </div>
                </div>

                {/* Day details */}
                <div className="rounded-2xl border border-slate-200 bg-white shadow-sm p-3 flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-col">
                            <span className="text-[11px] font-medium text-slate-700">{formatDateLabel(selectedDate)}</span>
                            <span className="text-[10px] text-slate-500">
                                {selectedEvents.length} item{selectedEvents.length === 1 ? "" : "s"}
                            </span>
                        </div>
                    </div>

                    <div className="flex flex-col gap-2 text-xs">
                        {selectedEvents.length === 0 && !loading && (
                            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3 py-3 text-[11px] text-slate-500">
                                No events for this day yet. Use <span className="font-semibold">New calendar item</span> above.
                            </div>
                        )}

                        {loading && <p className="text-[11px] text-slate-500">Loading events…</p>}

                        {selectedEvents.map((ev) => {
                            const start = new Date((ev as any).start);
                            const end = (ev as any).end ? new Date((ev as any).end) : null;
                            const isMy = ((ev as any).source ?? "my") === "my";
                            const isAllDay = isAllDayEvent(ev);
                            const color = getEventColor(ev);

                            return (
                                <div key={(ev as any).id} className="rounded-xl border border-slate-200 bg-white px-3 py-2 flex flex-col gap-1">
                                    <div className="flex items-center justify-between gap-2">
                                        <div className="flex items-center gap-2">
                                            <span
                                                className="h-6 w-6 rounded-full flex items-center justify-center text-[10px] font-semibold text-white"
                                                style={{ backgroundColor: color }}
                                                title={(ev as any).projectName ? "Project" : "My event"}
                                            >
                                                {(ev as any).projectName ? "PJ" : "ME"}
                                            </span>

                                            <div className="flex flex-col">
                                                <span className="text-[11px] font-semibold text-slate-800">{(ev as any).title}</span>
                                                {(ev as any).projectName && (
                                                    <span className="text-[10px] text-slate-500">{(ev as any).projectName}</span>
                                                )}
                                            </div>
                                        </div>

                                        <div className="flex items-center gap-2">
                                            <span className="text-[10px] text-slate-500 flex items-center gap-1">
                                                <Clock3 size={11} />
                                                {isAllDay ? "All day" : formatTimeLabel(start)}
                                                {!isAllDay && end && "–"}
                                                {!isAllDay && end && formatTimeLabel(end)}
                                            </span>

                                            {isMy && (
                                                <>
                                                    <button
                                                        type="button"
                                                        onClick={() => openEditModal(ev)}
                                                        className="h-7 w-7 rounded-full border border-slate-200 text-slate-600 hover:bg-slate-50 flex items-center justify-center"
                                                        title="Edit"
                                                    >
                                                        <Pencil size={12} />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleDelete(ev)}
                                                        className="h-7 w-7 rounded-full border border-red-200 text-red-600 hover:bg-red-50 flex items-center justify-center"
                                                        title="Delete"
                                                    >
                                                        <Trash2 size={12} />
                                                    </button>
                                                </>
                                            )}
                                        </div>
                                    </div>

                                    {(ev as any).location && (
                                        <div className="flex items-center gap-1 text-[10px] text-slate-500">
                                            <MapPin size={11} />
                                            <span>{(ev as any).location}</span>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </div>
            </div>

            {/* Add/Edit event modal */}
            {isModalOpen && (
                <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40">
                    <div className="w-full max-w-lg rounded-2xl bg-white shadow-xl border border-slate-200 p-4 max-h-[85vh] overflow-y-auto">
                        <div className="flex items-center justify-between mb-2">
                            <h2 className="text-sm font-semibold text-slate-900">
                                {isEditing ? "Edit calendar item" : "New calendar item"}
                            </h2>
                            <button
                                type="button"
                                onClick={() => setIsModalOpen(false)}
                                className="h-6 w-6 flex items-center justify-center rounded-full border border-slate-200 text-slate-500 hover:bg-slate-50"
                            >
                                <X size={12} />
                            </button>
                        </div>

                        {saveError && (
                            <div className="mb-2 rounded-md border border-red-200 bg-red-50 px-2 py-1 text-[11px] text-red-700">
                                {saveError}
                            </div>
                        )}

                        <form className="space-y-3 text-xs" onSubmit={handleSave}>
                            <div className="space-y-1">
                                <label className="block text-[11px] font-medium text-slate-700">Title *</label>
                                <input
                                    type="text"
                                    name="title"
                                    value={form.title}
                                    onChange={handleFormChange}
                                    required
                                    placeholder="Walkthrough, inspection, delivery..."
                                    className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#177E89]/70"
                                />
                            </div>

                            <div className="space-y-1">
                                <label className="block text-[11px] font-medium text-slate-700">Project (optional)</label>
                                <select
                                    name="projectId"
                                    value={form.projectId}
                                    onChange={handleFormChange}
                                    className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-[#177E89]/70"
                                >
                                    <option value="">No project</option>
                                    {projects.map((p) => (
                                        <option key={p.id} value={p.id}>
                                            {p.name}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            {!form.projectId && (
                                <div className="space-y-1">
                                    <label className="block text-[11px] font-medium text-slate-700">Color</label>
                                    <div className="flex items-center gap-2">
                                        {RETRO_COLORS.map((c) => {
                                            const active = form.color === c;
                                            return (
                                                <button
                                                    key={c}
                                                    type="button"
                                                    onClick={() => setForm((prev) => ({ ...prev, color: c }))}
                                                    className={`h-7 w-7 rounded-full border transition-transform ${active
                                                        ? "border-slate-700 scale-105"
                                                        : "border-slate-200 hover:scale-105"
                                                        }`}
                                                    style={{ backgroundColor: c }}
                                                    aria-label={`Select color ${c}`}
                                                />
                                            );
                                        })}
                                        <div className="ml-1 text-[10px] text-slate-500">
                                            {form.color ? "Selected" : "Pick a color"}
                                        </div>
                                    </div>
                                </div>
                            )}

                            <div className="flex items-center gap-2 pt-1">
                                <input
                                    id="isAllDay"
                                    type="checkbox"
                                    name="isAllDay"
                                    checked={form.isAllDay}
                                    onChange={handleFormChange}
                                    className="h-4 w-4"
                                />
                                <label htmlFor="isAllDay" className="text-[11px] font-medium text-slate-700">
                                    All day
                                </label>
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                                <div className="space-y-1">
                                    <label className="block text-[11px] font-medium text-slate-700">Start date</label>
                                    <input
                                        type="date"
                                        name="startDate"
                                        value={form.startDate}
                                        onChange={handleFormChange}
                                        className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#177E89]/70"
                                    />
                                </div>

                                {!form.isAllDay && (
                                    <div className="space-y-1">
                                        <label className="block text-[11px] font-medium text-slate-700">Start time</label>
                                        <input
                                            type="time"
                                            name="startTime"
                                            value={form.startTime}
                                            onChange={handleFormChange}
                                            className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#177E89]/70"
                                        />
                                    </div>
                                )}
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                                <div className="space-y-1">
                                    <label className="block text-[11px] font-medium text-slate-700">End date</label>
                                    <input
                                        type="date"
                                        name="endDate"
                                        value={form.endDate}
                                        onChange={handleFormChange}
                                        className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#177E89]/70"
                                    />
                                </div>

                                {!form.isAllDay && (
                                    <div className="space-y-1">
                                        <label className="block text-[11px] font-medium text-slate-700">End time</label>
                                        <input
                                            type="time"
                                            name="endTime"
                                            value={form.endTime}
                                            onChange={handleFormChange}
                                            className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#177E89]/70"
                                        />
                                    </div>
                                )}
                            </div>

                            <div className="space-y-1">
                                <label className="block text-[11px] font-medium text-slate-700">Location</label>
                                <input
                                    type="text"
                                    name="location"
                                    value={form.location}
                                    onChange={handleFormChange}
                                    placeholder="Jobsite, office, virtual…"
                                    className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#177E89]/70"
                                />
                            </div>

                            <div className="space-y-1">
                                <label className="block text-[11px] font-medium text-slate-700">Notes</label>
                                <textarea
                                    name="description"
                                    value={form.description}
                                    onChange={handleFormChange}
                                    placeholder="Add context for your future self."
                                    rows={3}
                                    className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#177E89]/70"
                                />
                            </div>

                            <div className="flex items-center justify-end gap-2 pt-2">
                                <button
                                    type="button"
                                    onClick={() => setIsModalOpen(false)}
                                    className="rounded-full px-3 py-1.5 text-xs border border-slate-200 text-slate-600 hover:bg-slate-50"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={saving}
                                    className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold bg-[#FC814A] text-white shadow-sm hover:bg-[#e36f3a] disabled:opacity-60"
                                >
                                    {saving ? "Saving…" : isEditing ? "Save changes" : "Save event"}
                                </button>
                            </div>

                            <p className="text-[10px] text-slate-400 pt-1">
                                Tip: Project-linked events inherit the project color automatically.
                            </p>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
