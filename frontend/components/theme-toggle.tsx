"use client";

import { useTheme } from "@/app/lib/useTheme";

export function ThemeToggle() {
    const [theme, toggleTheme] = useTheme();
    const isDark = theme === "dark";

    return (
        <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle theme"
            className="
        inline-flex items-center gap-1 rounded-full
        border border-[#E2D7C8] bg-white/80 px-2.5 py-1
        text-[11px] font-medium text-[#141B41]
        transition-colors
      "
        >
            <span className="text-xs">{isDark ? "☀" : "🌙"}</span>
            <span className="hidden sm:inline">
                {isDark ? "Light mode" : "Dark mode"}
            </span>
        </button>
    );
}
