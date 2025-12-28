"use client";

import { useState } from "react";
import { useTheme } from "@/app/lib/useTheme";
import LogoutButton from "@/components/logout-button";

export default function SettingsPage() {
    const [theme, toggleTheme] = useTheme();

    // TODO: Load these from your API later for the real user
    const [profile, setProfile] = useState({
        name: "Project User",
        email: "user@example.com",
        role: "Project Manager",
    });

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
        "rounded-2xl border bg-white/80 px-4 py-4 shadow-sm space-y-4";
    const cardStyle = { borderColor: "var(--shell-sidebar-border)" };

    return (
        <div className="max-w-3xl mx-auto space-y-8">
            {/* Page header */}
            <div>
                <h1 className="text-2xl font-semibold mb-1">Settings</h1>
                <p className="text-sm text-slate-500">
                    Control your profile, appearance, notifications, and account.
                </p>
            </div>

            {/* Profile */}
            <section className={cardClass} style={cardStyle}>
                <h2 className="text-lg font-semibold">Profile</h2>
                <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                        <label className="block text-xs font-medium mb-1">Name</label>
                        <input
                            className="w-full rounded-md border px-3 py-2 text-sm bg-white border-[#E2D7C8]"
                            value={profile.name}
                            onChange={(e) =>
                                setProfile({ ...profile, name: e.target.value })
                            }
                        />
                    </div>

                    <div>
                        <label className="block text-xs font-medium mb-1">Email</label>
                        <input
                            className="w-full rounded-md border px-3 py-2 text-sm bg-slate-100 border-[#E2D7C8]"
                            value={profile.email}
                            disabled
                        />
                    </div>

                    <div>
                        <label className="block text-xs font-medium mb-1">Role</label>
                        <input
                            className="w-full rounded-md border px-3 py-2 text-sm bg-slate-100 border-[#E2D7C8]"
                            value={profile.role}
                            disabled
                        />
                    </div>
                </div>
            </section>

            {/* Appearance / Theme */}
            <section className={cardClass} style={cardStyle}>
                <div className="flex items-start justify-between gap-4">
                    <div>
                        <h2 className="text-lg font-semibold mb-1">Appearance</h2>
                        <p className="text-xs text-slate-500 max-w-md">
                            Switch between light and dark themes. Your choice is remembered
                            on this device.
                        </p>
                    </div>

                    <div className="shrink-0 flex flex-col items-end gap-1">
                        <span className="text-[11px] uppercase tracking-wide text-slate-500">
                            Current theme
                        </span>
                        <span className="text-sm font-semibold capitalize">
                            {theme}
                        </span>
                        <button
                            onClick={toggleTheme}
                            className="
                mt-1 inline-flex items-center gap-1 rounded-full
                border border-[#E2D7C8] bg-white/80 px-3 py-1.5 text-xs
                font-medium text-[#141B41] hover:bg-[#177E89]/10
              "
                            type="button"
                        >
                            Switch to {theme === "dark" ? "light" : "dark"} mode
                        </button>
                    </div>
                </div>
            </section>

            {/* Notifications */}
            <section className={cardClass} style={cardStyle}>
                <h2 className="text-lg font-semibold">Notifications</h2>
                <p className="text-xs text-slate-500">
                    These power badges and summaries on your dashboard and project cards.
                </p>
                <div className="space-y-2">
                    {Object.entries(notifications).map(([key, value]) => (
                        <label
                            key={key}
                            className="flex items-center justify-between text-sm"
                        >
                            <span className="capitalize">
                                {key.replace(/([A-Z])/g, " $1")}
                            </span>
                            <input
                                type="checkbox"
                                checked={value}
                                onChange={() =>
                                    handleNotificationChange(
                                        key as keyof typeof notifications
                                    )
                                }
                            />
                        </label>
                    ))}
                </div>
            </section>

            {/* Account / Logout */}
            <section className={cardClass} style={cardStyle}>
                <div className="flex items-center justify-between gap-4">
                    <div>
                        <h2 className="text-lg font-semibold">Account</h2>
                        <p className="text-xs text-slate-500 max-w-md">
                            Sign out of this workspace on this device.
                        </p>
                    </div>

                    <div className="shrink-0">
                        {/* Wrap the LogoutButton so it visually matches other controls */}
                        <div
                            className="
                inline-flex items-center rounded-full border border-[#E2D7C8]
                bg-white/80 px-3 py-1.5 text-xs font-medium text-[#b91c1c]
                hover:bg-red-50 cursor-pointer
              "
                        >
                            <LogoutButton />
                        </div>
                    </div>
                </div>
            </section>
        </div>
    );
}
