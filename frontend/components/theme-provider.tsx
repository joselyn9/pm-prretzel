// app/theme-provider.tsx
"use client";

import {
    createContext,
    useContext,
    useEffect,
    useState,
    type ReactNode,
} from "react";

type Theme = "light" | "dark";

type ThemeContextValue = {
    theme: Theme;
    toggleTheme: () => void;
    setTheme: (t: Theme) => void;
};

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

export function ThemeProvider({ children }: { children: ReactNode }) {
    const [theme, setThemeState] = useState<Theme>("light");

    const applyTheme = (value: Theme) => {
        setThemeState(value);

        if (typeof window !== "undefined") {
            window.localStorage.setItem("pretzel-theme", value);
        }

        const root = document.documentElement;
        root.dataset.theme = value;

        if (value === "dark") {
            root.classList.add("dark");
        } else {
            root.classList.remove("dark");
        }
    };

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

    const setTheme = (value: Theme) => applyTheme(value);

    const toggleTheme = () => {
        applyTheme(theme === "light" ? "dark" : "light");
    };

    return (
        <ThemeContext.Provider value={{ theme, toggleTheme, setTheme }}>
            {children}
        </ThemeContext.Provider>
    );
}

export function useTheme() {
    const ctx = useContext(ThemeContext);
    if (!ctx) {
        throw new Error("useTheme must be used within ThemeProvider");
    }
    return ctx;
}
