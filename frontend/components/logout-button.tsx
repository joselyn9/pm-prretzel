// frontend/components/logout-button.tsx

"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { LogOut } from "lucide-react";

export default function LogoutButton() {
    const router = useRouter();
    const [isLoggingOut, setIsLoggingOut] = useState(false);

    const handleLogout = () => {
        setIsLoggingOut(true);

        try {
            if (typeof window !== "undefined") {
                localStorage.removeItem("pretzel_access_token");
            }
            router.push("/login");
        } finally {
            setTimeout(() => setIsLoggingOut(false), 200);
        }
    };

    return (
        <button
            type="button"
            onClick={handleLogout}
            disabled={isLoggingOut}
            className="
                        inline-flex items-center gap-1 w-full
                        rounded-xl px-3 py-2 text-sm font-medium transition
                        text-white
                        hover:bg-white/10
                        disabled:opacity-60 disabled:cursor-not-allowed
                        "

        >
            <LogOut size={14} />
            <span>{isLoggingOut ? "Signing out…" : "Sign out"}</span>
        </button>
    );
}

