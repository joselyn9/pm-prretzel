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
} from "lucide-react";
import {
    getToken,
    fetchCalendarEvents,
    createMyEvent,
    type CalendarEvent,
    type CreateCalendarEventPayload,
} from "@/app/lib/apiClient";

type FormState = {
    title: string;
    projectId: string;
    startDate: string;
    startTime: string;
    endDate: string;
    endTime: string;
    location: string;
    description: string;
};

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

function buildDateTime(dateStr: string, timeStr: string) {
    if (!dateStr) return null;
    if (!timeStr) timeStr = "08:00";
    const iso = `${dateStr}T${timeStr}:00`;
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return null;
    return d.toISOString();
}

function getDaysInMonth(year: number, monthIndex: number): number {
    return new Date(year, monthIndex + 1, 0).getDate();
}

function startOfDayISO(d: Date) {
    const copy = new Date(d);
    copy.setHours(0, 0, 0, 0);
    return copy.toISOString();
}

export default function SchedulingPage() {
    const router = useRouter();

    const [events, setEvents] = useState<CalendarEvent[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const [currentMonth, setCurrentMonth] = useState<Date>(new Date());
    const [selectedDate, setSelectedDate] = useState<Date>(new Date());

    const [isModalOpen, setIsModalOpen] = useState(false);
    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState<string | null>(null);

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
            location: "",
            description: "",
        };
    });

    // ---------------- LOAD EVENTS ----------------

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

                const data = await fetchCalendarEvents();
                if (cancelled) return;

                // apiClient already maps DTO → CalendarEvent
                setEvents(data || []);
            } catch (err: any) {
                console.error("[Scheduling] error loading events:", err);
                if (!cancelled) {
                    setError(err?.message ?? "Failed to load calendar events.");
                }
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        }
        load();

        return () => {
            cancelled = true;
        };
    }, [router]);

    // ---------------- EVENT DERIVATIONS ----------------

    const eventsByDay = useMemo(() => {
        const map = new Map<string, CalendarEvent[]>();

        events.forEach((e) => {
            const d = new Date(e.start);
            const key = d.toISOString().slice(0, 10); // YYYY-MM-DD
            const arr = map.get(key) ?? [];
            arr.push(e);
            map.set(key, arr);
        });

        // sort each day's events by time
        for (const [key, arr] of map.entries()) {
            arr.sort(
                (a, b) =>
                    new Date(a.start).getTime() -
                    new Date(b.start).getTime()
            );
            map.set(key, arr);
        }

        return map;
    }, [events]);

    const year = currentMonth.getFullYear();
    const monthIndex = currentMonth.getMonth();
    const daysInMonth = getDaysInMonth(year, monthIndex);
    const firstOfMonth = new Date(year, monthIndex, 1);
    const startWeekday = firstOfMonth.getDay(); // 0=Sun

    const todayISO = startOfDayISO(new Date());

    const calendarCells: {
        date: Date;
        ymd: string;
        isToday: boolean;
        isSelected: boolean;
        events: CalendarEvent[];
    }[] = [];

    for (let d = 1; d <= daysInMonth; d++) {
        const date = new Date(year, monthIndex, d);
        const ymd = date.toISOString().slice(0, 10);
        const dayEvents = eventsByDay.get(ymd) ?? [];
        const isToday =
            startOfDayISO(date).slice(0, 10) === todayISO.slice(0, 10);
        const isSelected =
            selectedDate.toISOString().slice(0, 10) === ymd;
        calendarCells.push({
            date,
            ymd,
            isToday,
            isSelected,
            events: dayEvents,
        });
    }

    const blanksBefore = Array.from({ length: startWeekday }, (_, i) => i);

    const selectedYmd = selectedDate.toISOString().slice(0, 10);
    const selectedEvents = eventsByDay.get(selectedYmd) ?? [];

    // ---------------- FORM HANDLERS ----------------

    function openNewEventModal(date?: Date) {
        const baseDate = date ?? selectedDate ?? new Date();
        const startVals = toLocalInputValue(baseDate);
        const endDate = new Date(baseDate.getTime() + 60 * 60 * 1000);
        const endVals = toLocalInputValue(endDate);

        setForm({
            title: "",
            projectId: "",
            startDate: startVals.date,
            startTime: startVals.time,
            endDate: endVals.date,
            endTime: endVals.time,
            location: "",
            description: "",
        });
        setSaveError(null);
        setIsModalOpen(true);
    }

    function handleFormChange(
        e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
    ) {
        const { name, value } = e.target;
        setForm((prev) => ({ ...prev, [name]: value }));
    }

    async function handleSave(e: React.FormEvent) {
        e.preventDefault();
        setSaving(true);
        setSaveError(null);

        const token = getToken();
        if (!token) {
            router.push("/login");
            return;
        }

        const startIso = buildDateTime(form.startDate, form.startTime);
        const endIso = buildDateTime(form.endDate, form.endTime);

        if (!startIso) {
            setSaveError("Please provide a valid start date & time.");
            setSaving(false);
            return;
        }

        const payload: CreateCalendarEventPayload = {
            title: form.title.trim() || "My event",
            start: startIso, // 🔑 required by backend
            end: endIso || null,
            project_id: form.projectId || null,
            location: form.location.trim() || null,
            description: form.description.trim() || null,
        };

        try {
            const saved = await createMyEvent(payload);

            // saved is already a CalendarEvent
            setEvents((prev) => [...prev, saved]);
            setIsModalOpen(false);
        } catch (err: any) {
            console.error("[Scheduling] error saving event:", err);
            setSaveError(err?.message ?? "Error saving event.");
        } finally {
            setSaving(false);
        }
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
                        <h1 className="text-xl font-semibold text-slate-900">
                            Scheduling & Calendar
                        </h1>
                        <p className="text-xs text-slate-500">
                            View your Pretzel schedule and layer in your own
                            events in a single coral calendar.
                        </p>
                    </div>
                </div>

                <button
                    type="button"
                    onClick={() => openNewEventModal()}
                    className="inline-flex items-center gap-2 rounded-full px-3 py-2 text-xs font-semibold bg-[#FC814A] text-white shadow-sm hover:bg-[#e36f3a] transition-colors"
                >
                    <Plus size={14} />
                    <span>New calendar item</span>
                </button>
            </div>

            {/* Error / loading */}
            {error && (
                <div className="rounded-2xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                    {error}
                </div>
            )}

            {/* Calendar + day view */}
            <div className="grid grid-cols-1 xl:grid-cols-[2fr,1.2fr] gap-6">
                {/* Month grid */}
                <div className="rounded-2xl border border-slate-200 bg-white shadow-sm p-3 flex flex-col gap-3">
                    {/* Month header */}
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
                                {currentMonth.toLocaleDateString(undefined, {
                                    month: "long",
                                    year: "numeric",
                                })}
                            </span>
                        </div>
                        <span className="text-[11px] text-slate-500">
                            {loading
                                ? "Loading schedule…"
                                : `${events.length} events`}
                        </span>
                    </div>

                    {/* Weekday headers */}
                    <div className="grid grid-cols-7 gap-1 text-[10px] text-slate-500">
                        <div className="text-center">Sun</div>
                        <div className="text-center">Mon</div>
                        <div className="text-center">Tue</div>
                        <div className="text-center">Wed</div>
                        <div className="text-center">Thu</div>
                        <div className="text-center">Fri</div>
                        <div className="text-center">Sat</div>
                    </div>

                    {/* Days grid */}
                    <div className="grid grid-cols-7 gap-1 text-[10px]">
                        {blanksBefore.map((i) => (
                            <div key={`blank-${i}`} />
                        ))}
                        {calendarCells.map((cell) => {
                            const hasEvents = cell.events.length > 0;
                            return (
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
                                        {cell.isToday && (
                                            <span className="text-[9px] px-1 py-0.5 rounded-full bg-[#177E89]/10 text-[#177E89]">
                                                Today
                                            </span>
                                        )}
                                    </div>
                                    <div className="mt-0.5 flex flex-col gap-0.5">
                                        {cell.events.slice(0, 3).map((e) => {
                                            const isMy =
                                                (e.source ?? "my") === "my";
                                            return (
                                                <span
                                                    key={e.id}
                                                    className={`
                                                        px-1 py-0.5 rounded-full text-[9px] truncate
                                                        ${isMy
                                                            ? "bg-[#FC814A] text-white"
                                                            : "bg-[#141B41] text-white/90"
                                                        }
                                                    `}
                                                >
                                                    {e.title}
                                                </span>
                                            );
                                        })}
                                        {hasEvents &&
                                            cell.events.length > 3 && (
                                                <span className="text-[9px] text-slate-400">
                                                    +{cell.events.length - 3} more
                                                </span>
                                            )}
                                    </div>
                                </button>
                            );
                        })}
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
                                {selectedEvents.length} item
                                {selectedEvents.length === 1 ? "" : "s"}
                            </span>
                        </div>
                        <button
                            type="button"
                            onClick={() => openNewEventModal(selectedDate)}
                            className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-semibold bg-[#FC814A] text-white shadow-sm hover:bg-[#e36f3a]"
                        >
                            <Plus size={12} />
                            Add
                        </button>
                    </div>

                    <div className="flex flex-col gap-2 text-xs">
                        {selectedEvents.length === 0 && !loading && (
                            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3 py-3 text-[11px] text-slate-500">
                                No events for this day yet. Add a{" "}
                                <span className="font-semibold">
                                    MyEvent
                                </span>{" "}
                                to block time for inspections, deliveries, or
                                meetings.
                            </div>
                        )}

                        {loading && (
                            <p className="text-[11px] text-slate-500">
                                Loading events…
                            </p>
                        )}

                        {selectedEvents.map((e) => {
                            const start = new Date(e.start);
                            const end = e.end ? new Date(e.end) : null;
                            const isMy =
                                (e.source ?? "my") === "my";

                            return (
                                <div
                                    key={e.id}
                                    className={`
                                        rounded-xl border px-3 py-2 flex flex-col gap-1
                                        ${isMy
                                            ? "border-[#FC814A]/50 bg-[#FFF3EC]"
                                            : "border-[#141B41]/30 bg-slate-50"
                                        }
                                    `}
                                >
                                    <div className="flex items-center justify-between gap-2">
                                        <div className="flex items-center gap-2">
                                            <span
                                                className={`
                                                    h-6 w-6 rounded-full flex items-center justify-center text-[10px] font-semibold
                                                    ${isMy
                                                        ? "bg-[#FC814A] text-white"
                                                        : "bg-[#141B41] text-white"
                                                    }
                                                `}
                                            >
                                                {isMy ? "ME" : "PJ"}
                                            </span>
                                            <div className="flex flex-col">
                                                <span className="text-[11px] font-semibold text-slate-800">
                                                    {e.title}
                                                </span>
                                                {e.projectName && (
                                                    <span className="text-[10px] text-slate-500">
                                                        {e.projectName}
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                        <span className="text-[10px] text-slate-500 flex items-center gap-1">
                                            <Clock3 size={11} />
                                            {formatTimeLabel(start)}
                                            {end && "–"}
                                            {end && formatTimeLabel(end)}
                                        </span>
                                    </div>
                                    {e.location && (
                                        <div className="flex items-center gap-1 text-[10px] text-slate-500">
                                            <MapPin size={11} />
                                            <span>{e.location}</span>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </div>
            </div>

            {/* Add event modal */}
            {isModalOpen && (
                <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40">
                    <div className="w-full max-w-lg rounded-2xl bg-white shadow-xl border border-slate-200 p-4 max-h-[85vh] overflow-y-auto">
                        <div className="flex items-center justify-between mb-2">
                            <h2 className="text-sm font-semibold text-slate-900">
                                New calendar item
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

                        <form
                            className="space-y-3 text-xs"
                            onSubmit={handleSave}
                        >
                            <div className="space-y-1">
                                <label className="block text-[11px] font-medium text-slate-700">
                                    Title
                                </label>
                                <input
                                    type="text"
                                    name="title"
                                    value={form.title}
                                    onChange={handleFormChange}
                                    placeholder="Walkthrough, inspection, delivery..."
                                    className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#177E89]/70"
                                />
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                                <div className="space-y-1">
                                    <label className="block text-[11px] font-medium text-slate-700">
                                        Start date
                                    </label>
                                    <input
                                        type="date"
                                        name="startDate"
                                        value={form.startDate}
                                        onChange={handleFormChange}
                                        className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#177E89]/70"
                                    />
                                </div>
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
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                                <div className="space-y-1">
                                    <label className="block text-[11px] font-medium text-slate-700">
                                        End date
                                    </label>
                                    <input
                                        type="date"
                                        name="endDate"
                                        value={form.endDate}
                                        onChange={handleFormChange}
                                        className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#177E89]/70"
                                    />
                                </div>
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
                            </div>

                            <div className="space-y-1">
                                <label className="block text-[11px] font-medium text-slate-700">
                                    Location
                                </label>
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
                                <label className="block text-[11px] font-medium text-slate-700">
                                    Notes
                                </label>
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
                                    {saving ? "Saving…" : "Save event"}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
