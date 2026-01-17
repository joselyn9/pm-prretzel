"use client";

import { useEffect, useRef, useState } from "react";

interface BeforeInstallPromptEvent extends Event {
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/**
 * Behavior:
 * - Never show if already installed (standalone)
 * - Show at most ONCE per browser/app session
 * - If user clicks "Not now" or X, do not show again until next session (next sign-in)
 * - Use Pretzel icon instead of plus sign
 */
export default function InstallPrompt() {
    const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
    const [showPrompt, setShowPrompt] = useState(false);
    const [isIOS, setIsIOS] = useState(false);
    const [isStandalone, setIsStandalone] = useState(false);

    // sessionStorage keys (session = until tab/app is closed)
    const SESSION_DISMISSED_KEY = "pp_pwa_prompt_dismissed_session";
    const SESSION_SHOWN_KEY = "pp_pwa_prompt_shown_session";

    // Avoid multiple timers firing
    const timerRef = useRef<number | null>(null);

    const canShowThisSession = () => {
        try {
            const dismissed = sessionStorage.getItem(SESSION_DISMISSED_KEY) === "1";
            const shown = sessionStorage.getItem(SESSION_SHOWN_KEY) === "1";
            return !dismissed && !shown;
        } catch {
            // If sessionStorage is blocked, fail safe: allow showing once per mount
            return true;
        }
    };

    const markShownThisSession = () => {
        try {
            sessionStorage.setItem(SESSION_SHOWN_KEY, "1");
        } catch { }
    };

    const dismissForSession = () => {
        try {
            sessionStorage.setItem(SESSION_DISMISSED_KEY, "1");
            sessionStorage.setItem(SESSION_SHOWN_KEY, "1");
        } catch { }
    };

    const safeShow = () => {
        if (isStandalone) return;
        if (!canShowThisSession()) return;

        markShownThisSession();
        setShowPrompt(true);
    };

    useEffect(() => {
        // Installed / standalone?
        const standalone =
            window.matchMedia("(display-mode: standalone)").matches ||
            // iOS Safari uses navigator.standalone
            // @ts-ignore
            (typeof navigator !== "undefined" && (navigator as any).standalone === true);

        setIsStandalone(standalone);
        if (standalone) return;

        // iOS check
        const iOSDevice = /iPad|iPhone|iPod/.test(navigator.userAgent);
        setIsIOS(iOSDevice);

        // If already dismissed/shown this session, do nothing
        if (!canShowThisSession()) return;

        // Android/Chrome: listen for beforeinstallprompt
        const handler = (e: Event) => {
            e.preventDefault();

            // If user already dismissed/shown this session, ignore repeated fires
            if (!canShowThisSession()) return;

            setDeferredPrompt(e as BeforeInstallPromptEvent);

            // Small delay so it doesn’t pop instantly
            if (timerRef.current) window.clearTimeout(timerRef.current);
            timerRef.current = window.setTimeout(() => safeShow(), 1500);
        };

        window.addEventListener("beforeinstallprompt", handler);

        // iOS: show our custom instructions prompt (no native event)
        if (iOSDevice) {
            if (timerRef.current) window.clearTimeout(timerRef.current);
            timerRef.current = window.setTimeout(() => safeShow(), 1500);
        }

        return () => {
            window.removeEventListener("beforeinstallprompt", handler);
            if (timerRef.current) window.clearTimeout(timerRef.current);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isStandalone]);

    const handleInstallClick = async () => {
        if (!deferredPrompt) return;

        await deferredPrompt.prompt();
        const { outcome } = await deferredPrompt.userChoice;

        // Either way, don't re-show this session
        dismissForSession();

        setDeferredPrompt(null);
        setShowPrompt(false);

        console.log(`User ${outcome} the install prompt`);
    };

    const handleDismiss = () => {
        dismissForSession();
        setShowPrompt(false);
    };

    if (isStandalone || !showPrompt) return null;

    return (
        <div className="fixed bottom-24 left-4 right-4 z-50 md:left-auto md:right-8 md:max-w-sm">
            <div className="bg-white dark:bg-[#141B41] rounded-2xl shadow-2xl border-2 border-[#FFC857] p-4">
                <div className="flex items-start gap-3">
                    {/* Pretzel App Icon */}
                    <div className="flex-shrink-0 w-10 h-10 rounded-xl overflow-hidden bg-white">
                        <img
                            src="/icons/icon-192x192.png"
                            alt="Project Pretzel"
                            className="w-full h-full object-cover"
                        />
                    </div>

                    <div className="flex-1 min-w-0">
                        <h3 className="text-sm font-semibold text-[#141B41] dark:text-white mb-1">
                            Install Project Pretzel
                        </h3>

                        {isIOS ? (
                            <p className="text-xs text-slate-600 dark:text-slate-300 mb-3">
                                Tap{" "}
                                <span className="inline-flex items-center justify-center w-5 h-5 mx-1 border border-slate-400 rounded">
                                    <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 24 24">
                                        <path d="M16 13h-3v10h-2V13H8l4-4 4 4zM4 3v2h16V3H4z" />
                                    </svg>
                                </span>{" "}
                                then “Add to Home Screen”
                            </p>
                        ) : (
                            <p className="text-xs text-slate-600 dark:text-slate-300 mb-3">
                                Install for quick access and a better experience
                            </p>
                        )}

                        <div className="flex gap-2">
                            {!isIOS && deferredPrompt && (
                                <button
                                    onClick={handleInstallClick}
                                    className="flex-1 bg-[#FC814A] text-white text-xs font-medium py-2 px-3 rounded-lg hover:bg-[#FFC857] hover:text-[#141B41] transition-colors"
                                >
                                    Install
                                </button>
                            )}
                            <button
                                onClick={handleDismiss}
                                className="flex-1 text-xs text-slate-500 dark:text-slate-400 py-2 px-3 hover:text-slate-700 dark:hover:text-slate-200"
                            >
                                Not now
                            </button>
                        </div>
                    </div>

                    <button
                        onClick={handleDismiss}
                        className="flex-shrink-0 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                        aria-label="Close"
                    >
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                    </button>
                </div>
            </div>
        </div>
    );
}
