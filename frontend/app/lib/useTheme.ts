"use client";

import { useEffect, useState } from "react";

type Theme = "light" | "dark";

export function useTheme(): [Theme, () => void] {
    const [theme, setTheme] = useState<Theme>("light");

    // Apply theme to <html>
    const applyTheme = (value: Theme) => {
        setTheme(value);

        if (typeof window !== "undefined") {
            window.localStorage.setItem("pretzel-theme", value);
        }

        const root = document.documentElement;
        root.dataset.theme = value; // <html data-theme="dark">
    };

    // Initialize on mount
    useEffect(() => {
        if (typeof window === "undefined") return;

        let initial: Theme = "light";

        const stored = window.localStorage.getItem("pretzel-theme");
        if (stored === "light" || stored === "dark") {
            initial = stored;
        } else if (
            window.matchMedia &&
            window.matchMedia("(prefers-color-scheme: dark)").matches
        ) {
            initial = "dark";
        }

        applyTheme(initial);
    }, []);

    const toggle = () => {
        applyTheme(theme === "light" ? "dark" : "light");
    };

    return [theme, toggle];
}
