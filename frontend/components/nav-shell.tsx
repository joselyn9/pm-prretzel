"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import LogoutButton from "@/components/logout-button";
import {
    Home,
    FolderKanban,
    Bot,
    Wrench,
    Bell,
    MoreVertical,
    Settings as SettingsIcon,
    DollarSign,
} from "lucide-react";

import { getCurrentUser, getUnreadNotificationCount } from "@/app/lib/apiClient";

import gsap from "gsap";

type NavItem = {
    href: string;
    label: string;
    icon: React.ReactNode;
};

const navItems: NavItem[] = [
    { href: "/dashboard", label: "Dashboard", icon: <Home size={18} /> },
    { href: "/projects", label: "Projects", icon: <FolderKanban size={18} /> },
    { href: "/chat", label: "Assistant", icon: <Bot size={18} /> },
    { href: "/scheduling", label: "Scheduling", icon: <Wrench size={18} /> },
    { href: "/budgeting", label: "Budgeting", icon: <DollarSign size={18} /> },
];

type NavShellProps = { children: React.ReactNode };

type ApiUser = {
    id: string;
    full_name?: string | null;
    email?: string | null;
    avatar_url?: string | null;
};

function NotificationBadge({ count }: { count: number }) {
    if (!count || count < 1) return null;

    return (
        <span className="absolute -top-1 -right-1 inline-flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-red-500 text-[10px] font-semibold text-white shadow">
            {count > 99 ? "99+" : count}
        </span>
    );
}

/**
 * Small avatar that works immediately for Google avatar URLs.
 * - Uses <img> to avoid Next/Image remotePatterns setup issues during dev.
 * - Falls back to initials.
 */
function UserAvatar({
    src,
    alt,
    initials,
    size = 28,
}: {
    src?: string | null;
    alt: string;
    initials: string;
    size?: number;
}) {
    const [imgOk, setImgOk] = useState(true);

    const boxStyle: React.CSSProperties = {
        width: size,
        height: size,
    };

    return (
        <div
            className="flex items-center justify-center rounded-full bg-teal-400 text-[11px] font-semibold text-white overflow-hidden"
            style={boxStyle}
        >
            {src && imgOk ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                    src={src}
                    alt={alt}
                    className="h-full w-full object-cover"
                    referrerPolicy="no-referrer"
                    onError={() => setImgOk(false)}
                />
            ) : (
                <span>{initials}</span>
            )}
        </div>
    );
}

export default function NavShell({ children }: NavShellProps) {
    const pathname = usePathname();
    const [menuOpen, setMenuOpen] = useState(false);

    const [user, setUser] = useState<ApiUser | null>(null);
    const [unreadNotifications, setUnreadNotifications] = useState(0);

    const shellRef = useRef<HTMLDivElement>(null);

    // Desktop sidebar/nav measurement refs
    const navRefMap = useRef<Record<string, HTMLAnchorElement | null>>({});

    // Menu refs
    const menuWrapRef = useRef<HTMLDivElement | null>(null);
    const menuPanelRef = useRef<HTMLDivElement | null>(null);

    const isActive = (href: string) =>
        pathname === href || (href !== "/" && pathname.startsWith(href));

    const activeNavItem = useMemo(
        () => navItems.find((item) => isActive(item.href)) ?? navItems[0],
        [pathname]
    );

    // Load user + notifications
    useEffect(() => {
        let cancelled = false;

        const loadUser = async () => {
            try {
                const me = await getCurrentUser();
                if (cancelled) return;
                setUser(me as ApiUser | null);
            } catch (err) {
                if (cancelled) return;
                console.warn("[NavShell] failed to fetch current user", err);
                setUser(null);
            }
        };

        const loadNotifications = async () => {
            try {
                const count = await getUnreadNotificationCount();
                if (cancelled) return;
                setUnreadNotifications(count || 0);
            } catch (err) {
                if (cancelled) return;
                console.warn("[NavShell] failed to fetch notifications", err);
                setUnreadNotifications(0);
            }
        };

        loadUser();
        loadNotifications();

        return () => {
            cancelled = true;
        };
    }, []);

    // Close menu on route change
    useEffect(() => {
        setMenuOpen(false);
    }, [pathname]);

    // Close menu on outside click
    useEffect(() => {
        const onDown = (e: MouseEvent) => {
            if (!menuOpen) return;
            const wrap = menuWrapRef.current;
            if (!wrap) return;
            if (wrap.contains(e.target as Node)) return;
            setMenuOpen(false);
        };

        document.addEventListener("mousedown", onDown);
        return () => document.removeEventListener("mousedown", onDown);
    }, [menuOpen]);

    const apiUserAny = user as any;
    const displayName =
        (user?.full_name && user.full_name.trim()) ||
        (apiUserAny?.fullName && apiUserAny.fullName.trim()) ||
        (apiUserAny?.name && apiUserAny.name.trim()) ||
        (user?.email ? user.email.split("@")[0] : "") ||
        "Guest";

    const initials = displayName.charAt(0).toUpperCase();

    // Mount animations
    useLayoutEffect(() => {
        if (!shellRef.current) return;

        const ctx = gsap.context(() => {
            gsap.fromTo(
                ".ps-enter",
                { opacity: 0, y: 8 },
                { opacity: 1, y: 0, duration: 0.35, ease: "power2.out", stagger: 0.06 }
            );

            // Sidebar items slight stagger (desktop only)
            gsap.fromTo(
                ".ps-side-item",
                { opacity: 0, x: -10 },
                { opacity: 1, x: 0, duration: 0.35, ease: "power2.out", stagger: 0.04, delay: 0.05 }
            );

            // Header icons pop-in
            gsap.fromTo(
                ".ps-hdr-icon",
                { opacity: 0, scale: 0.9 },
                { opacity: 1, scale: 1, duration: 0.25, ease: "power2.out", stagger: 0.06 }
            );
        }, shellRef);

        return () => ctx.revert();
    }, []);

    // Menu open animation
    useEffect(() => {
        const panel = menuPanelRef.current;
        if (!panel) return;

        if (menuOpen) {
            gsap.fromTo(
                panel,
                { opacity: 0, y: -6, scale: 0.98, transformOrigin: "top right" },
                { opacity: 1, y: 0, scale: 1, duration: 0.18, ease: "power2.out" }
            );
        }
    }, [menuOpen]);

    // Press feedback
    const press = (el: HTMLElement | null) => {
        if (!el) return;
        gsap.fromTo(
            el,
            { scale: 1 },
            { scale: 0.92, duration: 0.08, yoyo: true, repeat: 1, ease: "power2.out" }
        );
    };

    // Notifications popover
    const [notifOpen, setNotifOpen] = useState(false);
    const notifPanelRef = useRef<HTMLDivElement | null>(null);
    const notifWrapRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
        const onDown = (e: MouseEvent) => {
            if (!notifOpen) return;
            const wrap = notifWrapRef.current;
            if (!wrap) return;
            if (wrap.contains(e.target as Node)) return;
            setNotifOpen(false);
        };
        document.addEventListener("mousedown", onDown);
        return () => document.removeEventListener("mousedown", onDown);
    }, [notifOpen]);

    useEffect(() => {
        const panel = notifPanelRef.current;
        if (!panel) return;
        if (notifOpen) {
            gsap.fromTo(
                panel,
                { opacity: 0, y: -6, scale: 0.98, transformOrigin: "top right" },
                { opacity: 1, y: 0, scale: 1, duration: 0.18, ease: "power2.out" }
            );
        }
    }, [notifOpen]);

    const handleBellClick = (e: React.MouseEvent<HTMLButtonElement>) => {
        press(e.currentTarget);
        setMenuOpen(false);
        setNotifOpen((prev) => !prev);
    };

    const handleMenuClick = (e: React.MouseEvent<HTMLButtonElement>) => {
        press(e.currentTarget);
        setNotifOpen(false);
        setMenuOpen((prev) => !prev);
    };

    return (
        <div
            ref={shellRef}
            className="
    min-h-screen flex flex-col md:flex-row transition-colors
    bg-[#FDFBF7] text-slate-900
    dark:bg-[#141B41] dark:text-slate-100
  "
        >
            {/* Desktop sidebar */}
            <aside
                className="
                    hidden md:flex md:flex-col md:w-[240px]
                    md:fixed md:inset-y-0 md:left-0
                    relative overflow-hidden
                    text-white

                    /* 3D base */
                    bg-[linear-gradient(180deg,#0F766E_0%,#0B4F4A_25%,#083A36_100%)]
                    shadow-[12px_0_40px_rgba(0,0,0,0.22)]
                    border-r border-[#0B4F4A]


                    /* bevel + inner gloss */
                    before:absolute before:inset-0 before:pointer-events-none
                    before:bg-[radial-gradient(900px_circle_at_25%_10%,rgba(255,255,255,0.10),transparent_55%),radial-gradient(700px_circle_at_75%_35%,rgba(252,129,74,0.12),transparent_55%)]
                    after:absolute after:inset-0 after:pointer-events-none
                    after:bg-[linear-gradient(90deg,rgba(255,255,255,0.14),transparent_25%,transparent_78%,rgba(0,0,0,0.35))]
                "
            >
                {/* Brand */}
                <div className="px-4 py-4 flex items-center ps-enter">
                    <Link href="/dashboard" className="flex items-center gap-2">
                        <Image
                            src="/LogoNav.png"
                            alt="Project Pretzel"
                            width={70}
                            height={55}
                            priority
                            className="object-contain"
                        />
                        <span className="text-sm font-semibold tracking-wide text-white">
                            PROJECT PRETZEL
                        </span>
                    </Link>
                </div>

                {/* Nav links */}
                <nav className="relative flex-1 py-4 text-sm">
                    <div className="relative z-10 space-y-1">
                        {navItems.map((item) => {
                            const active = isActive(item.href);
                            return (
                                <Link
                                    key={item.href}
                                    href={item.href}
                                    ref={(node) => {
                                        navRefMap.current[item.href] = node;
                                    }}
                                    className={`
                                            ps-side-item
                                            relative
                                            flex w-full items-center gap-2 px-4 py-2
                                            rounded-xl font-medium
                                            transition-all duration-200
                                            border
                                            transform-gpu

                                            ${active
                                            ? `
                                                    border-[#FC814A]/70
                                                    bg-white/12
                                                    text-white
                                                    shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_12px_26px_rgba(0,0,0,0.28)]
                                                    ring-1 ring-[#FC814A]/25
                                                `
                                            : `
                                                    border-transparent
                                                    text-white/90
                                                    hover:border-white/15
                                                    hover:bg-white/10
                                                    hover:text-white
                                                    hover:shadow-[0_10px_22px_rgba(0,0,0,0.22)]
                                                    hover:-translate-y-[1px]
                                                    active:translate-y-[1px]
                                                `
                                        }
                                            `}

                                >
                                    <span className="shrink-0">{item.icon}</span>
                                    <span className="truncate">{item.label}</span>
                                </Link>
                            );
                        })}
                    </div>
                </nav>

                {/* User pill */}
                <div className="px-4 py-4 ps-enter">
                    <div
                        className="
    flex items-center gap-2 rounded-full px-2 py-1 text-xs
    border border-white/15
    bg-white/8
    shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_10px_22px_rgba(0,0,0,0.20)]
  "
                    >

                        <UserAvatar
                            src={user?.avatar_url}
                            alt={displayName}
                            initials={initials}
                            size={28}
                        />
                        <div className="flex flex-col leading-tight">
                            <span className="text-[10px] uppercase tracking-wide text-teal-100/90">
                                Welcome
                            </span>
                            <span className="text-xs font-semibold text-white">
                                {displayName}
                            </span>
                        </div>
                    </div>
                </div>
            </aside>

            {/* Main content */}
            <main className="flex-1 pb-16 md:pb-0 flex flex-col md:ml-[240px]">

                {/* Top header */}
                <header
                    className="
                        sticky top-0 z-30
                        px-4 py-3
                        bg-[linear-gradient(270deg,#0F766E_0%,#0B4F4A_45%)]
                        text-white backdrop-blur
                    "
                >
                    <div className="grid grid-cols-3 items-center w-full">
                        {/* LEFT — mobile logo only */}
                        <div className="flex items-center gap-2 ps-enter">
                            <div className="md:hidden">
                                <Link href="/dashboard" className="flex items-center gap-2">
                                    <Image
                                        src="/LogoNav.png"
                                        alt="Project Pretzel"
                                        width={60}
                                        height={16}
                                        priority
                                        className="object-contain"
                                    />
                                </Link>
                            </div>
                        </div>

                        {/* CENTER — hide on desktop */}
                        <div className="flex justify-center ps-enter md:hidden">
                            <span className="text-xs font-semibold tracking-wide uppercase text-white text-center">
                                {activeNavItem.label}
                            </span>
                        </div>

                        {/* RIGHT — pinned far right */}
                        <div className="flex justify-end items-center gap-3 relative col-start-3">
                            {/* Notifications */}
                            <div ref={notifWrapRef} className="relative">
                                <button
                                    type="button"
                                    onClick={handleBellClick}
                                    className="
                                        ps-hdr-icon
                                        relative flex h-9 w-9 items-center justify-center rounded-full
                                        border border-[#FC814A]/80
                                        bg-teal-700
                                        hover:bg-teal-800
                                        transition-colors
                                    "
                                    aria-label="Notifications"
                                >
                                    <Bell size={18} className="text-white" />
                                    <NotificationBadge count={unreadNotifications} />
                                </button>

                                {notifOpen && (
                                    <div
                                        ref={notifPanelRef}
                                        className="
                                            absolute right-0 mt-2 w-72
                                            rounded-2xl
                                            border border-white/15
                                            bg-teal-700
                                            text-white
                                            shadow-xl
                                            z-50
                                            overflow-hidden
                                        "
                                    >
                                        <div className="px-3 py-2 border-b border-white/10">
                                            <div className="text-[11px] uppercase tracking-wide text-white/70">
                                                Notifications
                                            </div>
                                            <div className="text-sm font-semibold">
                                                {unreadNotifications || 0} unread
                                            </div>
                                        </div>

                                        <div className="px-3 py-3 text-sm text-white/80">
                                            (Next) We’ll wire this to your notifications list endpoint.
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* Ellipsis menu */}
                            <div ref={menuWrapRef} className="relative">
                                <button
                                    type="button"
                                    onClick={handleMenuClick}
                                    className="
                                        ps-hdr-icon
                                        flex h-9 w-9 items-center justify-center rounded-full
                                        border border-[#FC814A]/80
                                        bg-teal-700
                                        hover:bg-teal-800
                                        transition-colors
                                    "
                                    aria-label="Open user menu"
                                >
                                    <MoreVertical size={18} className="text-white" />
                                </button>

                                {menuOpen && (
                                    <div
                                        ref={menuPanelRef}
                                        className="
                                            absolute right-0 mt-2 w-52
                                            rounded-2xl
                                            border border-white/15
                                            bg-teal-700
                                            text-white
                                            shadow-xl
                                            z-50
                                            overflow-hidden
                                        "
                                    >
                                        <Link
                                            href="/settings"
                                            className="flex items-center gap-2 w-full px-3 py-2 pl-5 text-sm hover:bg-white/10 transition-colors"
                                            onClick={() => setMenuOpen(false)}
                                        >
                                            <SettingsIcon size={16} className="text-white" />
                                            <span>Settings</span>
                                        </Link>

                                        <div className="border-t border-white/10" />

                                        <div className="px-2 py-2">
                                            <div className="rounded-xl hover:bg-white/10 transition-colors">
                                                <LogoutButton />
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                </header>

                <div
                    className="
    flex-1 px-4 py-4
    bg-[radial-gradient(900px_circle_at_15%_10%,rgba(255,200,87,0.10),transparent_60%),radial-gradient(900px_circle_at_85%_25%,rgba(23,126,137,0.08),transparent_60%),linear-gradient(180deg,#FDFBF7,#FBF7EF)]
    dark:bg-[#141B41]
  "
                >
                    {children}
                </div>

            </main>

            {/* Mobile bottom nav */}
            <nav
                className="
    fixed bottom-0 left-0 right-0 md:hidden
    z-40
    backdrop-blur
    bg-gradient-to-b from-teal-700/95 via-teal-800/95 to-teal-900/95
    text-white
    border-t border-white/10
    shadow-[0_-12px_30px_rgba(0,0,0,0.25)]
  "
            >
                <div className="flex w-full max-w-4xl mx-auto items-stretch px-2 py-2">
                    {navItems.map((item) => {
                        const active = isActive(item.href);

                        return (
                            <Link
                                key={item.href}
                                href={item.href}
                                className={`
            flex flex-1 flex-col items-center justify-center text-[11px]
            py-2 mx-1 rounded-2xl
            transition-all duration-150
            transform-gpu
            ${active
                                        ? "bg-white/12 ring-1 ring-white/15 shadow-inner shadow-black/30 translate-y-[1px]"
                                        : "text-white/90 hover:bg-white/10 hover:text-white active:translate-y-[1px]"}
          `}
                            >
                                <span className="mb-0.5">{item.icon}</span>
                                <span className="leading-none">{item.label}</span>
                            </Link>
                        );
                    })}
                </div>
            </nav>

        </div>
    );
}
