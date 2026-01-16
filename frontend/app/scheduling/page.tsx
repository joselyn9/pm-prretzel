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
    Calendar,
    CalendarRange,
    CalendarCheck2,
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
    color: string;
};

type ViewMode = "day" | "week" | "month";

const RETRO_COLORS = ["#FFBFA0", "#EEC584", "#3C5233", "#80B192", "#4E598C"];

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

function toLocalYmd(d: Date) {
    const pad = (n: number) => n.toString().padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function buildDateTime(dateStr: string, timeStr: string, isAllDay: boolean) {
    if (!dateStr) return null;

    if (isAllDay) {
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

// Get initials from title (e.g., "Group Meeting" → "GM")
function getEventInitials(title: string): string {
    if (!title) return "??";
    const words = title.trim().split(/\s+/);
    if (words.length === 1) {
        return words[0].substring(0, 2).toUpperCase();
    }
    return words
        .slice(0, 2)
        .map((w) => w[0])
        .join("")
        .toUpperCase();
}

export default function SchedulingPage() {
    const router = useRouter();

    const [events, setEvents] = useState<CalendarEvent[]>([]);
    const [projects, setProjects] = useState<ProjectOption[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const [currentMonth, setCurrentMonth] = useState<Date>(new Date());
    const [selectedDate, setSelectedDate] = useState<Date>(new Date());
    const [viewMode, setViewMode] = useState<ViewMode>("month");

    const [isModalOpen, setIsModalOpen] = useState(false);
    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState<string | null>(null);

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
            isAllDay: true,
            location: "",
            description: "",
            color: RETRO_COLORS[0],
        };
    });

    // Load events + projects
    useEffect(() => {
        const token = getToken();
        if (!token) {
            router.push("/login");
            return;
        }
        (async () => {
            try {
                const [cal, proj] = await Promise.all([fetchCalendarEvents(), fetchMyProjects()]);

                setEvents(
                    (cal || [])
                        .map(normalizeEvent)
                        .slice()
                        .sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime())
                );

                // Handle different possible field names from API
                setProjects(
                    (proj || []).map((p: any) => ({
                        id: p.id || p.project_id || p.projectId,
                        name: p.name || p.title || p.project_name || p.projectName,
                    }))
                );
            } catch (err: any) {
                console.error("[Scheduling] load error:", err);
                setError(err?.message ?? "Failed to load calendar data.");
            } finally {
                setLoading(false);
            }
        })();
    }, [router]);

    // Month calendar cells
    const calendarCells = useMemo(() => {
        const year = currentMonth.getFullYear();
        const month = currentMonth.getMonth();
        const daysInMonth = getDaysInMonth(year, month);
        const cells: {
            date: Date;
            ymd: string;
            isToday: boolean;
            isSelected: boolean;
            events: CalendarEvent[];
        }[] = [];

        for (let day = 1; day <= daysInMonth; day++) {
            const d = new Date(year, month, day);
            const ymd = toLocalYmd(d);
            const isToday = toLocalYmd(new Date()) === ymd;
            const isSelected = toLocalYmd(selectedDate) === ymd;
            const dayEvents = events.filter((e) => toLocalYmd(new Date((e as any).start)) === ymd);
            cells.push({ date: d, ymd, isToday, isSelected, events: dayEvents });
        }
        return cells;
    }, [currentMonth, selectedDate, events]);

    const blanksBefore = useMemo(() => {
        const firstDay = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), 1);
        return Array.from({ length: firstDay.getDay() }, (_, i) => i);
    }, [currentMonth]);

    // Selected day events
    const selectedEvents = useMemo(() => {
        const ymd = toLocalYmd(selectedDate);
        return sortEvents(events.filter((e) => toLocalYmd(new Date((e as any).start)) === ymd));
    }, [selectedDate, events]);

    // Week view: get 7 days starting from selectedDate
    const weekDays = useMemo(() => {
        const start = new Date(selectedDate);
        start.setDate(start.getDate() - start.getDay()); // Start on Sunday
        return Array.from({ length: 7 }, (_, i) => {
            const d = new Date(start);
            d.setDate(d.getDate() + i);
            const ymd = toLocalYmd(d);
            const dayEvents = events.filter((e) => toLocalYmd(new Date((e as any).start)) === ymd);
            return {
                date: d,
                ymd,
                isToday: toLocalYmd(new Date()) === ymd,
                events: sortEvents(dayEvents),
            };
        });
    }, [selectedDate, events]);

    // Day view: hourly slots
    const dayHours = useMemo(() => {
        const hours: { hour: number; label: string; events: CalendarEvent[] }[] = [];
        const ymd = toLocalYmd(selectedDate);
        const dayEvents = events.filter((e) => toLocalYmd(new Date((e as any).start)) === ymd);

        for (let h = 0; h < 24; h++) {
            const label = new Date(2000, 0, 1, h).toLocaleTimeString(undefined, {
                hour: "numeric",
                hour12: true,
            });
            const hourEvents = dayEvents.filter((e) => {
                if (isAllDayEvent(e)) return false;
                const start = new Date((e as any).start);
                return start.getHours() === h;
            });
            hours.push({ hour: h, label, events: sortEvents(hourEvents) });
        }
        return hours;
    }, [selectedDate, events]);

    const allDayEventsForDay = useMemo(() => {
        const ymd = toLocalYmd(selectedDate);
        return sortEvents(events.filter((e) => toLocalYmd(new Date((e as any).start)) === ymd && isAllDayEvent(e)));
    }, [selectedDate, events]);

    function handleFormChange(e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) {
        const { name, value, type } = e.target;
        if (type === "checkbox") {
            const checked = (e.target as HTMLInputElement).checked;
            setForm((prev) => ({ ...prev, [name]: checked }));
        } else {
            setForm((prev) => ({ ...prev, [name]: value }));
        }
    }

    function openNewEventModal() {
        setEditingId(null);
        const now = new Date();
        const { date, time } = toLocalInputValue(now);
        const end = new Date(now.getTime() + 60 * 60 * 1000);
        const endVals = toLocalInputValue(end);

        setForm({
            title: "",
            projectId: "",
            startDate: date,
            startTime: time,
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
        setEditingId((ev as any).id);
        const start = new Date((ev as any).start);
        const end = (ev as any).end ? new Date((ev as any).end) : null;
        const startVals = toLocalInputValue(start);
        const endVals = end ? toLocalInputValue(end) : { date: startVals.date, time: "17:00" };

        setForm({
            title: (ev as any).title,
            projectId: (ev as any).projectId || "",
            startDate: startVals.date,
            startTime: startVals.time,
            endDate: endVals.date,
            endTime: endVals.time,
            isAllDay: isAllDayEvent(ev),
            location: (ev as any).location || "",
            description: (ev as any).description || "",
            color: (ev as any).color || RETRO_COLORS[0],
        });
        setSaveError(null);
        setIsModalOpen(true);
    }

    async function handleSave(e: React.FormEvent) {
        e.preventDefault();
        setSaving(true);
        setSaveError(null);

        try {
            const startISO = buildDateTime(form.startDate, form.startTime, form.isAllDay);
            const endISO = buildDateTime(form.endDate, form.endTime, form.isAllDay);

            if (!startISO) throw new Error("Invalid start date/time");

            const payload: any = {
                title: form.title,
                start: startISO,
                end: endISO,
                project_id: form.projectId || null,
                location: form.location || null,
                description: form.description || null,
                is_all_day: form.isAllDay,
                color: form.projectId ? null : form.color,
            };

            let savedEvent: any;
            if (isEditing && editingId) {
                savedEvent = await updateMyEvent(editingId, payload);
                setEvents((prev) =>
                    prev.map((ev: any) => (ev.id === editingId ? normalizeEvent(savedEvent) : ev))
                );
            } else {
                savedEvent = await createMyEvent(payload);
                setEvents((prev) => sortEvents([...prev, normalizeEvent(savedEvent)]));
            }

            const startDateObj = new Date(savedEvent.start);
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

    function navigateView(direction: "prev" | "next") {
        if (viewMode === "month") {
            setCurrentMonth((prev) => {
                const d = new Date(prev);
                d.setMonth(d.getMonth() + (direction === "next" ? 1 : -1));
                return d;
            });
        } else if (viewMode === "week") {
            setSelectedDate((prev) => {
                const d = new Date(prev);
                d.setDate(d.getDate() + (direction === "next" ? 7 : -7));
                return d;
            });
        } else {
            // day
            setSelectedDate((prev) => {
                const d = new Date(prev);
                d.setDate(d.getDate() + (direction === "next" ? 1 : -1));
                return d;
            });
        }
    }

    function getViewLabel() {
        if (viewMode === "month") {
            return currentMonth.toLocaleDateString(undefined, { month: "long", year: "numeric" });
        } else if (viewMode === "week") {
            const start = new Date(selectedDate);
            start.setDate(start.getDate() - start.getDay());
            const end = new Date(start);
            end.setDate(end.getDate() + 6);
            return `${start.toLocaleDateString(undefined, {
                month: "short",
                day: "numeric",
            })} – ${end.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}`;
        } else {
            return selectedDate.toLocaleDateString(undefined, {
                weekday: "long",
                month: "long",
                day: "numeric",
                year: "numeric",
            });
        }
    }

    // Render
    return (
        <div className="flex flex-col gap-6">
            {/* Header */}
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

            {error && (
                <div className="rounded-2xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                    {error}
                </div>
            )}

            {/* View Toggle + Navigation + Add Button */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={() => navigateView("prev")}
                        className="h-8 w-8 flex items-center justify-center rounded-full border border-slate-200 text-slate-600 hover:bg-slate-50"
                    >
                        <ChevronLeft size={16} />
                    </button>
                    <button
                        type="button"
                        onClick={() => navigateView("next")}
                        className="h-8 w-8 flex items-center justify-center rounded-full border border-slate-200 text-slate-600 hover:bg-slate-50"
                    >
                        <ChevronRight size={16} />
                    </button>
                    <span className="text-sm font-semibold text-slate-800 min-w-[200px]">{getViewLabel()}</span>
                </div>

                <div className="flex items-center gap-2">
                    <div className="flex items-center gap-1 rounded-full border border-slate-200 bg-white p-1">
                        <button
                            type="button"
                            onClick={() => setViewMode("day")}
                            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${viewMode === "day"
                                ? "bg-[#FC814A] text-white shadow-sm"
                                : "text-slate-600 hover:bg-slate-50"
                                }`}
                        >
                            <Calendar size={13} />
                            Day
                        </button>
                        <button
                            type="button"
                            onClick={() => setViewMode("week")}
                            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${viewMode === "week"
                                ? "bg-[#FC814A] text-white shadow-sm"
                                : "text-slate-600 hover:bg-slate-50"
                                }`}
                        >
                            <CalendarRange size={13} />
                            Week
                        </button>
                        <button
                            type="button"
                            onClick={() => setViewMode("month")}
                            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${viewMode === "month"
                                ? "bg-[#FC814A] text-white shadow-sm"
                                : "text-slate-600 hover:bg-slate-50"
                                }`}
                        >
                            <CalendarCheck2 size={13} />
                            Month
                        </button>
                    </div>

                    <button
                        type="button"
                        onClick={() => openNewEventModal()}
                        className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-semibold bg-[#FC814A] text-white shadow-sm hover:bg-[#e36f3a] transition-colors whitespace-nowrap"
                    >
                        <Plus size={12} />
                        <span>Add Item</span>
                    </button>
                </div>
            </div>

            {/* VIEW RENDERING */}
            {viewMode === "month" && (
                <div className="grid grid-cols-1 xl:grid-cols-[2fr,1.2fr] gap-6">
                    {/* Month grid */}
                    <div className="rounded-2xl border border-slate-200 bg-white shadow-sm p-3 flex flex-col gap-3">
                        <div className="grid grid-cols-7 gap-1 text-[10px] text-slate-500 font-medium">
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
                                        <span className="text-[10px] font-semibold text-slate-700">
                                            {cell.date.getDate()}
                                        </span>
                                    </div>

                                    <div className="mt-1 flex flex-wrap gap-1">
                                        {cell.events.slice(0, 4).map((ev) => {
                                            const color = getEventColor(ev);
                                            return (
                                                <span
                                                    key={`${cell.ymd}-${(ev as any).id}`}
                                                    className="h-1.5 w-1.5 rounded-full"
                                                    style={{ backgroundColor: color }}
                                                    title={(ev as any).title}
                                                />
                                            );
                                        })}
                                        {cell.events.length > 4 && (
                                            <span className="text-[8px] text-slate-400 ml-0.5">
                                                +{cell.events.length - 4}
                                            </span>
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
                                <span className="text-[11px] font-medium text-slate-700">
                                    {formatDateLabel(selectedDate)}
                                </span>
                                <span className="text-[10px] text-slate-500">
                                    {selectedEvents.length} item{selectedEvents.length === 1 ? "" : "s"}
                                </span>
                            </div>
                        </div>

                        <div className="flex flex-col gap-2 text-xs">
                            {selectedEvents.length === 0 && !loading && (
                                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3 py-3 text-[11px] text-slate-500">
                                    No events for this day yet. Use <span className="font-semibold">Add Item</span>{" "}
                                    above.
                                </div>
                            )}

                            {loading && <p className="text-[11px] text-slate-500">Loading events…</p>}

                            {selectedEvents.map((ev) => {
                                const start = new Date((ev as any).start);
                                const end = (ev as any).end ? new Date((ev as any).end) : null;
                                const isMy = ((ev as any).source ?? "my") === "my";
                                const isAllDay = isAllDayEvent(ev);
                                const color = getEventColor(ev);
                                const initials = (ev as any).projectName
                                    ? "PJ"
                                    : getEventInitials((ev as any).title);

                                return (
                                    <div
                                        key={(ev as any).id}
                                        className="rounded-xl px-3 py-2 flex items-center gap-2 group relative cursor-pointer hover:opacity-90 transition-opacity"
                                        style={{ backgroundColor: color }}
                                        onClick={() => isMy && openEditModal(ev)}
                                    >
                                        <span
                                            className="h-8 w-8 rounded-md flex items-center justify-center text-[11px] font-semibold text-white bg-white/20 flex-shrink-0"
                                            title={(ev as any).projectName ? "Project" : "Personal event"}
                                        >
                                            {initials}
                                        </span>

                                        <div className="flex-1 min-w-0 flex flex-col">
                                            <span className="text-[11px] font-semibold text-white truncate">
                                                {(ev as any).title}
                                            </span>
                                            <span className="text-[10px] text-white/80">
                                                {isAllDay ? "All day" : formatTimeLabel(start)}
                                                {!isAllDay && end && ` – ${formatTimeLabel(end)}`}
                                            </span>
                                        </div>

                                        {isMy && (
                                            <div className="flex items-center gap-1">
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        openEditModal(ev);
                                                    }}
                                                    className="h-6 w-6 rounded-md bg-white/20 hover:bg-white/40 text-white flex items-center justify-center transition-colors"
                                                    title="Edit"
                                                >
                                                    <Pencil size={11} />
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        handleDelete(ev);
                                                    }}
                                                    className="h-6 w-6 rounded-md bg-white/20 hover:bg-white/40 text-white flex items-center justify-center transition-colors"
                                                    title="Delete"
                                                >
                                                    <Trash2 size={11} />
                                                </button>
                                            </div>
                                        )}

                                        {(ev as any).location && (
                                            <div className="absolute bottom-1 right-2 text-[9px] text-white/70">
                                                <MapPin size={9} className="inline mr-0.5" />
                                                {(ev as any).location}
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </div>
            )}

            {viewMode === "week" && (
                <div className="rounded-2xl border border-slate-200 bg-white shadow-sm p-3 overflow-x-auto">
                    {/* Week grid */}
                    <div className="min-w-[800px]">
                        {/* Header with days */}
                        <div className="grid grid-cols-[80px_repeat(7,1fr)] gap-0 mb-2">
                            <div className="text-[10px] text-slate-500 font-medium"></div>
                            {weekDays.map((day) => (
                                <button
                                    key={day.ymd}
                                    type="button"
                                    onClick={() => setSelectedDate(day.date)}
                                    className={`text-center py-2 rounded-lg border transition-colors ${day.isToday
                                        ? "border-[#177E89] bg-[#F0FAFB]"
                                        : "border-slate-200 hover:bg-slate-50"
                                        }`}
                                >
                                    <div className="text-[10px] text-slate-500 font-medium">
                                        {day.date.toLocaleDateString(undefined, { weekday: "short" })}
                                    </div>
                                    <div className="text-sm font-semibold text-slate-800">
                                        {day.date.getDate()}
                                    </div>
                                </button>
                            ))}
                        </div>

                        {/* All-day events row */}
                        {weekDays.some(day => day.events.some(ev => isAllDayEvent(ev))) && (
                            <div className="grid grid-cols-[80px_repeat(7,1fr)] gap-0 mb-2 border-b border-slate-200 pb-2">
                                <div className="text-[10px] text-slate-500 font-medium pr-2 flex items-center justify-end">
                                    All Day
                                </div>
                                {weekDays.map((day) => {
                                    const allDayEvents = day.events.filter(ev => isAllDayEvent(ev));
                                    return (
                                        <div key={`allday-${day.ymd}`} className="border-l border-slate-100 px-1">
                                            {allDayEvents.slice(0, 2).map((ev) => {
                                                const color = getEventColor(ev);
                                                const isMy = ((ev as any).source ?? "my") === "my";
                                                return (
                                                    <div
                                                        key={(ev as any).id}
                                                        className="rounded px-1.5 py-1 text-white text-[9px] mb-1 relative group cursor-pointer"
                                                        style={{ backgroundColor: color }}
                                                        onClick={() => isMy && openEditModal(ev)}
                                                    >
                                                        <div className="font-semibold truncate pr-4">
                                                            {(ev as any).title}
                                                        </div>
                                                        {isMy && (
                                                            <button
                                                                type="button"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    handleDelete(ev);
                                                                }}
                                                                className="absolute top-0.5 right-0.5 h-4 w-4 rounded bg-white/20 hover:bg-white/40 flex items-center justify-center opacity-0 group-hover:opacity-100"
                                                                title="Delete"
                                                            >
                                                                <Trash2 size={8} />
                                                            </button>
                                                        )}
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    );
                                })}
                            </div>
                        )}

                        {/* Time slots */}
                        <div className="flex flex-col">
                            {Array.from({ length: 24 }, (_, hour) => {
                                const timeLabel = new Date(2000, 0, 1, hour).toLocaleTimeString(undefined, {
                                    hour: "numeric",
                                    hour12: true,
                                });

                                return (
                                    <div key={hour} className="grid grid-cols-[80px_repeat(7,1fr)] gap-0 border-b border-slate-50 min-h-[60px]">
                                        <div className="text-[10px] text-slate-500 font-medium pr-2 py-1 text-right">
                                            {timeLabel}
                                        </div>
                                        {weekDays.map((day) => {
                                            const hourEvents = day.events.filter((ev) => {
                                                if (isAllDayEvent(ev)) return false;
                                                const start = new Date((ev as any).start);
                                                return start.getHours() === hour;
                                            });

                                            return (
                                                <div key={`${day.ymd}-${hour}`} className="border-l border-slate-100 px-1 py-1 relative">
                                                    {hourEvents.map((ev) => {
                                                        const color = getEventColor(ev);
                                                        const start = new Date((ev as any).start);
                                                        const end = (ev as any).end ? new Date((ev as any).end) : null;
                                                        const isMy = ((ev as any).source ?? "my") === "my";

                                                        return (
                                                            <div
                                                                key={(ev as any).id}
                                                                className="rounded px-1.5 py-1 text-white text-[9px] mb-1 relative group cursor-pointer"
                                                                style={{ backgroundColor: color }}
                                                                onClick={() => isMy && openEditModal(ev)}
                                                            >
                                                                <div className="font-semibold truncate pr-4">
                                                                    {(ev as any).title}
                                                                </div>
                                                                <div className="text-[8px] opacity-90">
                                                                    {formatTimeLabel(start)}
                                                                    {end && ` – ${formatTimeLabel(end)}`}
                                                                </div>
                                                                {isMy && (
                                                                    <button
                                                                        type="button"
                                                                        onClick={(e) => {
                                                                            e.stopPropagation();
                                                                            handleDelete(ev);
                                                                        }}
                                                                        className="absolute top-0.5 right-0.5 h-4 w-4 rounded bg-white/20 hover:bg-white/40 flex items-center justify-center opacity-0 group-hover:opacity-100"
                                                                        title="Delete"
                                                                    >
                                                                        <Trash2 size={8} />
                                                                    </button>
                                                                )}
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            );
                                        })}
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </div>
            )}

            {viewMode === "day" && (
                <div className="rounded-2xl border border-slate-200 bg-white shadow-sm p-3">
                    {/* All-day events */}
                    {allDayEventsForDay.length > 0 && (
                        <div className="mb-3 pb-3 border-b border-slate-200">
                            <div className="text-[11px] font-semibold text-slate-700 mb-2">All Day</div>
                            <div className="flex flex-col gap-1">
                                {allDayEventsForDay.map((ev) => {
                                    const color = getEventColor(ev);
                                    const isMy = ((ev as any).source ?? "my") === "my";
                                    const initials = (ev as any).projectName
                                        ? "PJ"
                                        : getEventInitials((ev as any).title);

                                    return (
                                        <div
                                            key={(ev as any).id}
                                            className="flex items-center gap-2 px-3 py-2 rounded-lg hover:opacity-90 transition-opacity relative group"
                                            style={{ backgroundColor: color }}
                                        >
                                            <span
                                                className="h-6 w-6 rounded-md flex items-center justify-center text-[10px] font-semibold text-white bg-white/20 flex-shrink-0"
                                            >
                                                {initials}
                                            </span>
                                            <div
                                                className="flex-1 min-w-0 cursor-pointer"
                                                onClick={() => isMy && openEditModal(ev)}
                                            >
                                                <div className="text-[11px] font-semibold text-white truncate">
                                                    {(ev as any).title}
                                                </div>
                                                <div className="text-[10px] text-white/80">
                                                    All day
                                                </div>
                                            </div>

                                            {isMy && (
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        handleDelete(ev);
                                                    }}
                                                    className="h-6 w-6 rounded-md bg-white/20 hover:bg-white/40 text-white flex items-center justify-center transition-colors opacity-0 group-hover:opacity-100"
                                                    title="Delete"
                                                >
                                                    <Trash2 size={11} />
                                                </button>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    {/* Hourly grid */}
                    <div className="flex flex-col">
                        {dayHours.map((slot) => (
                            <div
                                key={slot.hour}
                                className="flex items-start gap-3 border-b border-slate-100 py-2 min-h-[60px]"
                            >
                                <div className="text-[11px] text-slate-500 font-medium w-16 flex-shrink-0 pt-1">
                                    {slot.label}
                                </div>
                                <div className="flex-1 flex flex-col gap-1">
                                    {slot.events.map((ev) => {
                                        const color = getEventColor(ev);
                                        const start = new Date((ev as any).start);
                                        const end = (ev as any).end ? new Date((ev as any).end) : null;
                                        const isMy = ((ev as any).source ?? "my") === "my";
                                        const initials = (ev as any).projectName
                                            ? "PJ"
                                            : getEventInitials((ev as any).title);

                                        return (
                                            <div
                                                key={(ev as any).id}
                                                className="flex items-center gap-2 px-3 py-2 rounded-lg text-white hover:opacity-90 transition-opacity relative group"
                                                style={{ backgroundColor: color }}
                                            >
                                                <span className="h-6 w-6 rounded-md flex items-center justify-center text-[10px] font-semibold bg-white/20 flex-shrink-0">
                                                    {initials}
                                                </span>
                                                <div
                                                    className="flex-1 min-w-0 cursor-pointer"
                                                    onClick={() => isMy && openEditModal(ev)}
                                                >
                                                    <div className="text-[11px] font-semibold truncate">
                                                        {(ev as any).title}
                                                    </div>
                                                    <div className="text-[10px] opacity-90">
                                                        {formatTimeLabel(start)}
                                                        {end && ` – ${formatTimeLabel(end)}`}
                                                    </div>
                                                </div>

                                                {isMy && (
                                                    <button
                                                        type="button"
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            handleDelete(ev);
                                                        }}
                                                        className="h-6 w-6 rounded-md bg-white/20 hover:bg-white/40 text-white flex items-center justify-center transition-colors opacity-0 group-hover:opacity-100"
                                                        title="Delete"
                                                    >
                                                        <Trash2 size={11} />
                                                    </button>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* Add/Edit event modal */}
            {isModalOpen && (
                <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40">
                    <div className="w-full max-w-lg rounded-2xl bg-white shadow-xl border border-slate-200 p-4 max-h-[85vh] overflow-y-auto">
                        <div className="flex items-center justify-between mb-2">
                            <h2 className="text-sm font-semibold text-slate-900">
                                {isEditing ? "Edit calendar item" : "New Event"}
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
                            <div className="mb-2 rounded-lg border border-red-200 bg-red-50 px-2 py-1.5 text-[11px] text-red-700">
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
                                <label className="block text-[11px] font-medium text-slate-700">
                                    Project (optional)
                                </label>
                                <select
                                    name="projectId"
                                    value={form.projectId}
                                    onChange={handleFormChange}
                                    className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-[#177E89]/70"
                                >
                                    <option key="no-project" value="">
                                        No project
                                    </option>
                                    {projects.filter(p => p?.id).map((p) => (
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
                                    <label className="block text-[11px] font-medium text-slate-700">Start Date</label>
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
                                        <label className="block text-[11px] font-medium text-slate-700">
                                            Start time
                                        </label>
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
                                    <label className="block text-[11px] font-medium text-slate-700">End Date</label>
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
                                        <label className="block text-[11px] font-medium text-slate-700">
                                            End time
                                        </label>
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

                            <div className="flex items-center justify-between gap-2 pt-2">
                                {isEditing && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setIsModalOpen(false);
                                            const eventToDelete = events.find((e: any) => e.id === editingId);
                                            if (eventToDelete) {
                                                handleDelete(eventToDelete);
                                            }
                                        }}
                                        className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold bg-red-600 text-white hover:bg-red-700 transition-colors"
                                    >
                                        <Trash2 size={11} />
                                        Delete
                                    </button>
                                )}

                                <button
                                    type="submit"
                                    disabled={saving}
                                    className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold bg-[#FC814A] text-white shadow-sm hover:bg-[#e36f3a] disabled:opacity-60 ml-auto"
                                >
                                    {saving ? "Saving…" : isEditing ? "Save changes" : "Save"}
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