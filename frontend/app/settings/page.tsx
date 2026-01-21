"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "@/app/lib/useTheme";
import LogoutButton from "@/components/logout-button";
// ✅ IMPORT from apiClient instead of duplicating
import { API_BASE_URL, getToken } from "@/app/lib/apiClient";

type UserMe = {
    id: string;
    full_name: string | null;
    email: string | null;
    phone_number: string | null;
    company_name: string | null;
    company_phone: string | null;
    company_email: string | null;
    preferred_language: string;
    avatar_url: string | null;
};

type SubscriptionTier = "trial" | "base" | "pro";
type SubscriptionStatus = "active" | "canceled" | "past_due" | "expired";

type UserSubscription = {
    tier: SubscriptionTier;
    status: SubscriptionStatus;
    trial_ends_at: string | null;
    current_period_ends_at: string | null;
    cancel_at_period_end: boolean;
};


// ✅ CENTRALIZED API fetch with proper error handling
async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
    const token = getToken();
    if (!token) {
        throw new Error("Missing auth token");
    }

    const fullUrl = url.startsWith('http') ? url : `${API_BASE_URL}${url}`;

    const res = await fetch(fullUrl, {
        ...init,
        headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            ...(init?.headers ?? {}),
            Authorization: `Bearer ${token}`,
        },
    });

    if (!res.ok) {
        // ✅ Better error handling
        if (res.status === 401 || res.status === 403) {
            // Clear invalid token
            localStorage.removeItem("token");
            localStorage.removeItem("access_token");
            localStorage.removeItem("accessToken");
            throw new Error("Session expired. Please sign in again.");
        }

        const text = await res.text().catch(() => "");
        try {
            const j = JSON.parse(text);
            throw new Error(j?.detail || text || `Request failed (${res.status})`);
        } catch {
            throw new Error(text || `Request failed (${res.status})`);
        }
    }

    return (await res.json()) as T;
}


export default function SettingsPage() {
    const router = useRouter();
    const [theme, toggleTheme] = useTheme();

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [uploadingAvatar, setUploadingAvatar] = useState(false);

    const [loadError, setLoadError] = useState<string | null>(null);
    const [saveError, setSaveError] = useState<string | null>(null);
    const [saveOk, setSaveOk] = useState<string | null>(null);

    const [me, setMe] = useState<UserMe | null>(null);

    // Subscription state
    const [subscription, setSubscription] = useState<UserSubscription | null>(null);
    const [subscriptionBusy, setSubscriptionBusy] = useState(false);
    const [subscriptionError, setSubscriptionError] = useState<string | null>(null);

    // Editable form state
    const [form, setForm] = useState({
        full_name: "",
        email: "",
        phone_number: "",
        company_name: "",
        company_phone: "",
        company_email: "",
        preferred_language: "en",
        avatar_url: "",
    });

    // Avatar upload state
    const fileInputRef = useRef<HTMLInputElement | null>(null);
    const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
    const [avatarFile, setAvatarFile] = useState<File | null>(null);

    // Notifications: keep local for now unless/until you add backend storage.
    const [notifications, setNotifications] = useState({
        completedWork: true,
        newMessages: true,
        upcomingDeadlines: true,
        weatherAlerts: true,
    });

    function handleNotificationChange(key: keyof typeof notifications) {
        setNotifications((prev) => ({ ...prev, [key]: !prev[key] }));
    }

    const cardClass =
        "rounded-2xl border bg-white/80 dark:bg-[#141B41]/70 px-4 py-4 shadow-sm space-y-4";
    const cardStyle = { borderColor: "var(--shell-sidebar-border)" };

    const inputClass =
        "w-full rounded-md border px-3 py-2 text-sm bg-white/90 dark:bg-white/5 dark:text-slate-100 border-[#E2D7C8] dark:border-white/10 focus:outline-none focus:ring-2 focus:ring-[#177E89]/40";
    const labelClass = "block text-xs font-medium mb-1 text-[#141B41] dark:text-slate-100";
    const helpClass = "text-[11px] text-slate-500 dark:text-slate-400";

    const initials = useMemo(() => {
        const name = (form.full_name || "").trim();
        if (!name) return "PP";
        const parts = name.split(/\s+/).filter(Boolean);
        const a = parts[0]?.[0] ?? "P";
        const b = parts[1]?.[0] ?? parts[0]?.[1] ?? "P";
        return (a + b).toUpperCase();
    }, [form.full_name]);

    useEffect(() => {
        let mounted = true;

        async function loadAll() {
            setLoading(true);
            setLoadError(null);
            setSubscriptionError(null);

            const token = getToken();

            // ✅ Check token first, but DON'T redirect immediately
            if (!token) {
                console.warn("No token found, redirecting to login");
                router.push("/login");
                return;
            }

            try {
                // ✅ FIXED: Added /api prefix to all endpoints
                const [userData, subData] = await Promise.all([
                    apiFetch<UserMe>("/api/users/me"),
                    apiFetch<UserSubscription>("/api/users/me/subscription").catch(() => null),
                ]);

                if (!mounted) return;

                setMe(userData);
                setForm({
                    full_name: userData.full_name ?? "",
                    email: userData.email ?? "",
                    phone_number: userData.phone_number ?? "",
                    company_name: userData.company_name ?? "",
                    company_phone: userData.company_phone ?? "",
                    company_email: userData.company_email ?? "",
                    preferred_language: userData.preferred_language ?? "en",
                    avatar_url: userData.avatar_url ?? "",
                });
                setAvatarPreview(userData.avatar_url ?? null);

                if (subData) setSubscription(subData);
            } catch (e: any) {
                if (!mounted) return;

                console.error("Settings load error:", e);

                // ✅ If session expired, redirect to login
                if (e?.message?.includes("Session expired") || e?.message?.includes("auth token")) {
                    router.push("/login");
                    return;
                }

                setLoadError(e?.message || "Failed to load settings.");
            } finally {
                if (mounted) setLoading(false);
            }
        }

        loadAll();
        return () => {
            mounted = false;
        };
    }, [router]);

    function setField<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
        setForm((prev) => ({ ...prev, [key]: value }));
        setSaveOk(null);
        setSaveError(null);
    }

    async function handleSave(e: React.FormEvent) {
        e.preventDefault();
        setSaving(true);
        setSaveError(null);
        setSaveOk(null);

        try {
            // ✅ FIXED: Added /api prefix
            const updated = await apiFetch<UserMe>("/api/users/me", {
                method: "PATCH",
                body: JSON.stringify({
                    full_name: form.full_name || null,
                    email: form.email || null,
                    phone_number: form.phone_number || null,
                    company_name: form.company_name || null,
                    company_phone: form.company_phone || null,
                    company_email: form.company_email || null,
                    preferred_language: form.preferred_language || "en",
                    avatar_url: form.avatar_url || null,
                }),
            });

            setMe(updated);
            setSaveOk("Profile updated!");
        } catch (err: any) {
            console.error("Save error:", err);
            setSaveError(err?.message || "Failed to save.");
        } finally {
            setSaving(false);
        }
    }

    async function handleAvatarSelect(e: React.ChangeEvent<HTMLInputElement>) {
        const file = e.target.files?.[0];
        if (!file) return;

        // Basic validation
        if (!file.type.startsWith("image/")) {
            setSaveError("Please select an image file.");
            return;
        }
        if (file.size > 5 * 1024 * 1024) {
            setSaveError("Image must be smaller than 5MB.");
            return;
        }

        setAvatarFile(file);
        const preview = URL.createObjectURL(file);
        setAvatarPreview(preview);
        setSaveOk(null);
        setSaveError(null);
    }

    async function handleAvatarUpload() {
        if (!avatarFile) {
            setSaveError("No file selected.");
            return;
        }

        setUploadingAvatar(true);
        setSaveError(null);
        setSaveOk(null);

        try {
            const formData = new FormData();
            formData.append("file", avatarFile);

            const token = getToken();
            if (!token) throw new Error("Missing auth token");

            // ✅ FIXED: Added /api prefix
            const res = await fetch(`${API_BASE_URL}/api/users/me/avatar`, {
                method: "POST",
                headers: { Authorization: `Bearer ${token}` },
                body: formData,
            });

            if (!res.ok) {
                const text = await res.text();
                throw new Error(text || "Upload failed");
            }

            const data = await res.json();
            setForm((prev) => ({ ...prev, avatar_url: data.avatar_url }));
            setAvatarPreview(data.avatar_url);
            setSaveOk("Avatar uploaded!");
            setAvatarFile(null);
        } catch (err: any) {
            console.error("Avatar upload error:", err);
            setSaveError(err?.message || "Avatar upload failed.");
        } finally {
            setUploadingAvatar(false);
        }
    }

    async function handleChangePlan(tier: "base" | "pro") {
        setSubscriptionBusy(true);
        setSubscriptionError(null);

        try {
            // ✅ FIXED: Added /api prefix
            const updated = await apiFetch<UserSubscription>("/api/users/me/subscription/change", {
                method: "POST",
                body: JSON.stringify({ tier }),
            });

            setSubscription(updated);
        } catch (err: any) {
            console.error("Plan change error:", err);
            setSubscriptionError(err?.message || "Failed to change plan.");
        } finally {
            setSubscriptionBusy(false);
        }
    }

    async function handleCancelSubscription() {
        if (!confirm("Are you sure you want to cancel your subscription?")) return;

        setSubscriptionBusy(true);
        setSubscriptionError(null);

        try {
            // ✅ FIXED: Added /api prefix
            const updated = await apiFetch<UserSubscription>("/api/users/me/subscription/cancel", {
                method: "POST",
                body: JSON.stringify({ cancel_at_period_end: true }),
            });

            setSubscription(updated);
        } catch (err: any) {
            console.error("Cancel error:", err);
            setSubscriptionError(err?.message || "Failed to cancel subscription.");
        } finally {
            setSubscriptionBusy(false);
        }
    }

    function handleManageSubscription() {
        alert("Stripe/RevenueCat billing portal would open here.");
    }

    function planLabel(tier: SubscriptionTier | undefined): string {
        if (!tier) return "Trial";
        if (tier === "trial") return "Trial";
        if (tier === "base") return "Base";
        if (tier === "pro") return "Pro";
        return "Unknown";
    }

    if (loading) {
        return (
            <div className="flex min-h-screen items-center justify-center">
                <div className="text-center">
                    <div className="text-sm text-slate-500 dark:text-slate-400">Loading settings…</div>
                </div>
            </div>
        );
    }

    if (loadError) {
        return (
            <div className="flex min-h-screen items-center justify-center">
                <div className="max-w-md rounded-2xl border border-red-200 dark:border-red-400/20 bg-white/80 dark:bg-[#141B41]/70 p-6 text-center">
                    <h2 className="text-lg font-semibold text-red-700 dark:text-red-300">Error Loading Settings</h2>
                    <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">{loadError}</p>
                    <button
                        onClick={() => router.push("/login")}
                        className="mt-4 inline-flex items-center rounded-full border border-[#177E89]/30 bg-[#177E89]/10 px-4 py-2 text-sm font-medium text-[#0B4F4A] dark:text-[#9FE3DA] hover:bg-[#177E89]/15"
                    >
                        Back to Login
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-gradient-to-br from-[#E2D7C8]/20 via-white to-[#9FE3DA]/20 dark:from-[#0B1026] dark:via-[#141B41] dark:to-[#0B4F4A]/30 p-4 sm:p-8">
            {/* Header */}
            <div className="mx-auto max-w-3xl mb-6">
                <h1 className="text-2xl font-bold text-[#141B41] dark:text-slate-100">Settings</h1>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                    Manage your account, subscription, and preferences.
                </p>
            </div>

            {saveOk && (
                <div className="mx-auto max-w-3xl mb-4 rounded-xl border border-green-200 dark:border-green-400/20 bg-green-50 dark:bg-green-900/20 px-4 py-3 text-sm text-green-800 dark:text-green-300">
                    {saveOk}
                </div>
            )}

            {saveError && (
                <div className="mx-auto max-w-3xl mb-4 rounded-xl border border-red-200 dark:border-red-400/20 bg-red-50 dark:bg-red-900/20 px-4 py-3 text-sm text-red-800 dark:text-red-300">
                    {saveError}
                </div>
            )}

            {/* Main Content */}
            {me && (
                <>
                    {/* Profile */}
                    <section className={`mx-auto max-w-3xl mb-6 ${cardClass}`} style={cardStyle}>
                        <h2 className="text-lg font-semibold text-[#141B41] dark:text-slate-100">Profile</h2>

                        <form onSubmit={handleSave} className="space-y-4">
                            {/* Avatar */}
                            <div>
                                <div className="flex items-center gap-4">
                                    <div
                                        className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full text-lg font-semibold"
                                        style={{
                                            background: avatarPreview
                                                ? `url(${avatarPreview}) center/cover`
                                                : "linear-gradient(135deg, #177E89, #9FE3DA)",
                                            color: avatarPreview ? "transparent" : "#fff",
                                        }}
                                    >
                                        {!avatarPreview && initials}
                                    </div>
                                    <div className="flex-1">
                                        <input
                                            ref={fileInputRef}
                                            type="file"
                                            accept="image/*"
                                            onChange={handleAvatarSelect}
                                            className="hidden"
                                        />
                                        <div className="flex flex-wrap gap-2">
                                            <button
                                                type="button"
                                                onClick={() => fileInputRef.current?.click()}
                                                className="inline-flex items-center rounded-full border border-[#E2D7C8] dark:border-white/10 bg-white/80 dark:bg-white/5 px-3 py-1.5 text-xs font-medium text-[#141B41] dark:text-slate-100 hover:bg-[#177E89]/10"
                                            >
                                                Choose File
                                            </button>
                                            {avatarFile && (
                                                <button
                                                    type="button"
                                                    onClick={handleAvatarUpload}
                                                    disabled={uploadingAvatar}
                                                    className="inline-flex items-center rounded-full border border-[#177E89]/30 bg-[#177E89]/10 px-3 py-1.5 text-xs font-semibold text-[#0B4F4A] dark:text-[#9FE3DA] hover:bg-[#177E89]/15 disabled:opacity-50"
                                                >
                                                    {uploadingAvatar ? "Uploading…" : "Upload"}
                                                </button>
                                            )}
                                        </div>
                                        <p className={`mt-1 ${helpClass}`}>
                                            {avatarFile ? avatarFile.name : "JPG, PNG or GIF. Max 5MB."}
                                        </p>
                                    </div>
                                </div>
                            </div>

                            {/* Name */}
                            <div>
                                <label htmlFor="full_name" className={labelClass}>
                                    Full Name
                                </label>
                                <input
                                    id="full_name"
                                    type="text"
                                    className={inputClass}
                                    value={form.full_name}
                                    onChange={(e) => setField("full_name", e.target.value)}
                                />
                            </div>

                            {/* Email */}
                            <div className="grid gap-4 sm:grid-cols-2">
                                <div>
                                    <label htmlFor="email" className={labelClass}>
                                        Email
                                    </label>
                                    <input
                                        id="email"
                                        type="email"
                                        className={inputClass}
                                        value={form.email}
                                        onChange={(e) => setField("email", e.target.value)}
                                    />
                                </div>

                                {/* Phone */}
                                <div>
                                    <label htmlFor="phone_number" className={labelClass}>
                                        Phone Number
                                    </label>
                                    <input
                                        id="phone_number"
                                        type="tel"
                                        className={inputClass}
                                        value={form.phone_number}
                                        onChange={(e) => setField("phone_number", e.target.value)}
                                    />
                                </div>
                            </div>
                            {/* Company */}
                            <div>
                                <label htmlFor="company_name" className={labelClass}>
                                    Company Name
                                </label>
                                <input
                                    id="company_name"
                                    type="text"
                                    className={inputClass}
                                    value={form.company_name}
                                    onChange={(e) => setField("company_name", e.target.value)}
                                />
                            </div>

                            {/* Company Contact */}
                            <div className="grid gap-4 sm:grid-cols-2">
                                <div>
                                    <label htmlFor="company_phone" className={labelClass}>
                                        Company Phone
                                    </label>
                                    <input
                                        id="company_phone"
                                        type="tel"
                                        className={inputClass}
                                        value={form.company_phone}
                                        onChange={(e) => setField("company_phone", e.target.value)}
                                    />
                                </div>
                                <div>
                                    <label htmlFor="company_email" className={labelClass}>
                                        Company Email
                                    </label>
                                    <input
                                        id="company_email"
                                        type="email"
                                        className={inputClass}
                                        value={form.company_email}
                                        onChange={(e) => setField("company_email", e.target.value)}
                                    />
                                </div>
                            </div>

                            {/* Language */}
                            <div>
                                <label htmlFor="preferred_language" className={labelClass}>
                                    Preferred Language
                                </label>
                                <select
                                    id="preferred_language"
                                    className={inputClass}
                                    value={form.preferred_language}
                                    onChange={(e) => setField("preferred_language", e.target.value)}
                                >
                                    <option value="en">English</option>
                                    <option value="es">Spanish</option>
                                    <option value="fr">French</option>
                                    <option value="de">German</option>
                                    <option value="zh">Chinese</option>
                                    <option value="ja">Japanese</option>
                                    <option value="ko">Korean</option>
                                    <option value="ar">Arabic</option>
                                    <option value="ru">Russian</option>
                                </select>
                            </div>

                            {/* Save Button */}
                            <div className="flex justify-end">
                                <button
                                    type="submit"
                                    disabled={saving}
                                    className="inline-flex items-center rounded-full border border-[#177E89]/30 bg-[#177E89]/10 px-4 py-2 text-sm font-semibold text-[#0B4F4A] dark:text-[#9FE3DA] hover:bg-[#177E89]/15 disabled:opacity-50"
                                >
                                    {saving ? "Saving…" : "Save"}
                                </button>
                            </div>
                        </form>
                    </section>

                    {/* Preferences */}
                    <section className={`mx-auto max-w-3xl mb-6 ${cardClass}`} style={cardStyle}>
                        <div className="flex items-center justify-between">
                            <div>
                                <h2 className="text-lg font-semibold text-[#141B41] dark:text-slate-100">Appearance</h2>
                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                    Toggle between light and dark mode.
                                </p>
                            </div>
                            <div>
                                <button
                                    onClick={toggleTheme}
                                    className="mt-1 inline-flex items-center gap-1 rounded-full border border-[#E2D7C8] dark:border-white/10 bg-white/80 dark:bg-white/5 px-3 py-1.5 text-xs font-medium text-[#141B41] dark:text-slate-100 hover:bg-[#177E89]/10"
                                    type="button"
                                >
                                    {theme === "dark" ? "Light" : "Dark"} Mode
                                </button>
                            </div>
                        </div>
                    </section>

                    {/* Notifications */}
                    <section className={`mx-auto max-w-3xl mb-6 ${cardClass}`} style={cardStyle}>
                        <h2 className="text-lg font-semibold text-[#141B41] dark:text-slate-100">Notifications</h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            These power badges and summaries on your dashboard and project cards.
                        </p>
                        <div className="space-y-2">
                            {Object.entries(notifications).map(([key, value]) => (
                                <label key={key} className="flex items-center justify-between text-sm text-[#141B41] dark:text-slate-100">
                                    <span className="capitalize">{key.replace(/([A-Z])/g, " $1")}</span>
                                    <input
                                        type="checkbox"
                                        checked={value}
                                        onChange={() => handleNotificationChange(key as keyof typeof notifications)}
                                    />
                                </label>
                            ))}
                        </div>
                    </section>

                    {/* Subscription */}
                    <section className={`mx-auto max-w-3xl mb-6 ${cardClass}`} style={cardStyle}>
                        <div className="flex items-start justify-between gap-4">
                            <div>
                                <h2 className="text-lg font-semibold text-[#141B41] dark:text-slate-100">Subscription</h2>
                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                    Your plan controls access to premium features.
                                </p>
                                {subscriptionError ? (
                                    <p className="mt-2 text-xs text-red-700 dark:text-red-300">{subscriptionError}</p>
                                ) : null}
                                {subscription?.status === "past_due" ? (
                                    <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">
                                        Payment issue detected. Please manage your subscription.
                                    </p>
                                ) : null}
                            </div>

                            <div className="shrink-0 text-right">
                                <div className="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400">Current plan</div>
                                <div className="text-sm font-semibold text-[#141B41] dark:text-slate-100">
                                    {planLabel(subscription?.tier)}
                                </div>
                                {subscription?.cancel_at_period_end ? (
                                    <div className="text-[11px] text-amber-700 dark:text-amber-300">Cancels at period end</div>
                                ) : null}
                                {subscriptionBusy ? (
                                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">Updating…</div>
                                ) : null}
                            </div>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-3">
                            {[
                                { key: "trial" as const, title: "Trial", blurb: "Explore the basics." },
                                { key: "base" as const, title: "Base", blurb: "Core tools unlocked." },
                                { key: "pro" as const, title: "Pro", blurb: "All features + priority." },
                            ].map((p) => {
                                const active = (subscription?.tier ?? "trial") === p.key;
                                const disabled = subscriptionBusy || p.key === "trial" || active;

                                return (
                                    <div
                                        key={p.key}
                                        className={`rounded-2xl border p-3 ${active
                                            ? "border-[#177E89]/40 bg-[#177E89]/10"
                                            : "border-[#E2D7C8] dark:border-white/10 bg-white/60 dark:bg-white/5"
                                            }`}
                                    >
                                        <div className="flex items-center justify-between">
                                            <div className="text-sm font-semibold text-[#141B41] dark:text-slate-100">{p.title}</div>
                                            {active ? (
                                                <span className="text-[10px] rounded-full px-2 py-1 border border-[#177E89]/30 text-[#0B4F4A] dark:text-[#9FE3DA] bg-white/60 dark:bg-white/5">
                                                    Active
                                                </span>
                                            ) : null}
                                        </div>
                                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{p.blurb}</p>

                                        <button
                                            type="button"
                                            disabled={disabled}
                                            onClick={() => handleChangePlan(p.key as "base" | "pro")}
                                            className={`mt-3 inline-flex w-full justify-center items-center rounded-full px-3 py-2 text-xs font-semibold border ${disabled
                                                ? "border-slate-200 dark:border-white/10 text-slate-400 dark:text-slate-500 bg-white/50 dark:bg-white/5 cursor-not-allowed"
                                                : "border-[#177E89]/30 text-[#0B4F4A] dark:text-[#9FE3DA] bg-[#177E89]/10 hover:bg-[#177E89]/15"
                                                }`}
                                        >
                                            {active ? "Current plan" : p.key === "trial" ? "Included" : `Switch to ${p.title}`}
                                        </button>
                                    </div>
                                );
                            })}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            <button
                                type="button"
                                onClick={handleManageSubscription}
                                disabled={subscriptionBusy}
                                className={`inline-flex items-center rounded-full border px-3 py-2 text-xs font-medium ${subscriptionBusy
                                    ? "border-slate-200 dark:border-white/10 text-slate-400 dark:text-slate-500 bg-white/50 dark:bg-white/5 cursor-not-allowed"
                                    : "border-[#E2D7C8] dark:border-white/10 bg-white/80 dark:bg-white/5 text-[#141B41] dark:text-slate-100 hover:bg-[#177E89]/10"
                                    }`}
                            >
                                Manage subscription
                            </button>

                            <button
                                type="button"
                                onClick={handleCancelSubscription}
                                disabled={subscriptionBusy || (subscription?.tier ?? "trial") === "trial"}
                                className={`inline-flex items-center rounded-full border px-3 py-2 text-xs font-semibold ${subscriptionBusy || (subscription?.tier ?? "trial") === "trial"
                                    ? "border-slate-200 dark:border-white/10 text-slate-400 dark:text-slate-500 bg-white/50 dark:bg-white/5 cursor-not-allowed"
                                    : "border-red-200 dark:border-red-400/20 bg-white/80 dark:bg-white/5 text-[#b91c1c] hover:bg-red-50 dark:hover:bg-white/10"
                                    }`}
                            >
                                Cancel
                            </button>
                        </div>
                    </section>
                </>
            )}
        </div>
    );
}