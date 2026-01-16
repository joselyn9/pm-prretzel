"use client";

import { useEffect, useState } from "react";

interface BeforeInstallPromptEvent extends Event {
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export default function InstallPrompt() {
    const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
    const [showPrompt, setShowPrompt] = useState(false);
    const [isIOS, setIsIOS] = useState(false);
    const [isStandalone, setIsStandalone] = useState(false);

    useEffect(() => {
        // Check if running in standalone mode (already installed)
        const isInStandalone = window.matchMedia('(display-mode: standalone)').matches;
        setIsStandalone(isInStandalone);

        // Check if iOS
        const iOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
        setIsIOS(iOS);

        // Don't show if already installed
        if (isInStandalone) return;

        // Check if dismissed recently
        const lastDismissed = localStorage.getItem('pwa-prompt-dismissed');
        if (lastDismissed && Date.now() - parseInt(lastDismissed) < 7 * 24 * 60 * 60 * 1000) {
            return;
        }

        // Listen for beforeinstallprompt event (Android Chrome)
        const handler = (e: Event) => {
            e.preventDefault();
            setDeferredPrompt(e as BeforeInstallPromptEvent);
            setTimeout(() => setShowPrompt(true), 3000);
        };

        window.addEventListener('beforeinstallprompt', handler);

        // For iOS, show custom prompt after 3 seconds
        if (iOS && !isInStandalone) {
            setTimeout(() => setShowPrompt(true), 3000);
        }

        return () => window.removeEventListener('beforeinstallprompt', handler);
    }, []);

    const handleInstallClick = async () => {
        if (!deferredPrompt) return;
        await deferredPrompt.prompt();
        const { outcome } = await deferredPrompt.userChoice;
        console.log(`User ${outcome} the install prompt`);
        setDeferredPrompt(null);
        setShowPrompt(false);
    };

    const handleDismiss = () => {
        setShowPrompt(false);
        localStorage.setItem('pwa-prompt-dismissed', Date.now().toString());
    };

    if (isStandalone || !showPrompt) return null;

    return (
        <div className="fixed bottom-24 left-4 right-4 z-50 md:left-auto md:right-8 md:max-w-sm">
            <div className="bg-white dark:bg-[#141B41] rounded-2xl shadow-2xl border-2 border-[#FFC857] p-4">
                <div className="flex items-start gap-3">
                    <div className="flex-shrink-0 w-10 h-10 bg-[#FFC857] rounded-xl flex items-center justify-center">
                        <svg className="w-6 h-6 text-[#141B41]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
                        </svg>
                    </div>

                    <div className="flex-1 min-w-0">
                        <h3 className="text-sm font-semibold text-[#141B41] dark:text-white mb-1">
                            Install Project Pretzel
                        </h3>

                        {isIOS ? (
                            <p className="text-xs text-slate-600 dark:text-slate-300 mb-3">
                                Tap <span className="inline-flex items-center justify-center w-5 h-5 mx-1 border border-slate-400 rounded">
                                    <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 24 24">
                                        <path d="M16 13h-3v10h-2V13H8l4-4 4 4zM4 3v2h16V3H4z" />
                                    </svg>
                                </span> then "Add to Home Screen"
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