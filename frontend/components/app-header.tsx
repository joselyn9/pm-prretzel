"use client";

import Link from "next/link";
import Image from "next/image";
import { useState } from "react";
import LogoutButton from "./logout-button";
import { NotificationBadge } from "./notification-badge";
import { Bell, MoreVertical, Settings as SettingsIcon } from "lucide-react";

export default function AppHeader() {
    const [menuOpen, setMenuOpen] = useState(false);

    // 🔧 placeholder, same as before
    const unreadNotifications = 3;

    return (
        <header
            className="
                flex items-center justify-between px-4 py-3
                border-b border-teal-900
                bg-gradient-to-b from-teal-800 via-teal-700 to-teal-600
                text-white backdrop-blur
            "
        >
            {/* Left: Logo + title (mobile header) */}
            <div className="flex items-center gap-2">
                <Link href="/dashboard" className="flex items-center gap-2">
                    <Image
                        src="/LogoNav.png"
                        alt="Project Pretzel"
                        width={110}
                        height={36}
                        priority
                        className="object-contain"
                    />
                    <span className="text-sm font-semibold">
                        Project Pretzel
                    </span>
                </Link>
            </div>

            {/* Right: Notifications + Ellipsis */}
            <div className="flex items-center gap-3 relative">
                {/* Notification bell */}
                <button
                    type="button"
                    className="relative flex h-9 w-9 items-center justify-center rounded-full border border-teal-200 bg-teal-600/80 hover:bg-[#141B41] transition-colors"
                    aria-label="Notifications"
                >
                    <Bell size={18} className="text-white" />
                    <NotificationBadge count={unreadNotifications} />
                </button>

                {/* Ellipsis menu */}
                <button
                    type="button"
                    onClick={() => setMenuOpen((prev) => !prev)}
                    className="flex h-9 w-9 items-center justify-center rounded-full border border-teal-200 bg-teal-600/80 hover:bg-[#141B41] transition-colors"
                    aria-label="Open user menu"
                >
                    <MoreVertical size={18} className="text-white" />
                </button>

                {menuOpen && (
                    <div className="absolute right-0 top-11 w-48 rounded-xl border border-teal-700 bg-teal-900 text-white shadow-lg z-50">
                        <Link
                            href="/settings"
                            className="flex items-center gap-2 w-full px-3 py-2 text-sm rounded-md border border-teal-500 bg-teal-800 hover:bg-[#141B41] transition-colors"
                            onClick={() => setMenuOpen(false)}
                        >
                            <SettingsIcon size={16} />
                            <span>Settings</span>
                        </Link>

                        <div className="border-t border-teal-700 my-2" />

                        <div className="px-2 pb-2">
                            <LogoutButton />
                        </div>
                    </div>
                )}
            </div>
        </header>
    );
}
