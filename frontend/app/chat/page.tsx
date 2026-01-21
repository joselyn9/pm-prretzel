"use client";

import { useEffect, useRef, useState } from "react";
import {
    LANGUAGE_OPTIONS,
    type LanguageCode,
} from "@/app/lib/apiClient";
import { API_BASE_URL } from '@/app/lib/config';

const shell3D =
    "relative rounded-[28px] border border-[#E2D7C8] dark:border-[#452103] " +
    "bg-white/90 dark:bg-[#141B41]/90 shadow-[0_18px_55px_rgba(20,27,65,0.18)] dark:shadow-[0_18px_55px_rgba(0,0,0,0.55)]";


const shellGlow =
    "before:absolute before:inset-[10px] before:pointer-events-none " +
    "before:bg-[radial-gradient(900px_circle_at_20%_10%,rgba(255,200,87,0.18),transparent_55%),radial-gradient(700px_circle_at_90%_30%,rgba(23,126,137,0.14),transparent_55%)] " +
    "after:absolute after:inset-[10px] after:pointer-events-none after:bg-[linear-gradient(180deg,rgba(255,255,255,0.55),transparent_40%)] dark:after:bg-[linear-gradient(180deg,rgba(255,255,255,0.08),transparent_35%)]";


const card3D =
    "rounded-2xl border border-[#E2D7C8] dark:border-[#452103] bg-white dark:bg-[#141B41] " +
    "shadow-[0_10px_25px_rgba(20,27,65,0.10)] dark:shadow-[0_10px_25px_rgba(0,0,0,0.45)] " +
    "transition-transform duration-200 ease-out hover:-translate-y-[2px] hover:shadow-[0_16px_35px_rgba(20,27,65,0.14)]";

const pressable =
    "active:translate-y-[1px] active:shadow-[0_8px_18px_rgba(20,27,65,0.10)]";

const pill =
    "inline-flex items-center gap-2 rounded-full px-3 py-1 text-[11px] " +
    "border border-[#E2D7C8] bg-white/70 backdrop-blur dark:border-[#452103] dark:bg-[#141B41]/60 " +
    "shadow-[inset_0_1px_0_rgba(255,255,255,0.6)]";

type ChatMessage = {
    id: string;
    role: "user" | "assistant";
    text: string;
    timestamp: string;
};

type ApiChatBody = {
    message: string;
    history: string[];
    projectId: string | null;
};


function formatTime(d: Date) {
    return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

export default function GlobalAssistantPage() {
    const [messages, setMessages] = useState<ChatMessage[]>([]);
    const [history, setHistory] = useState<string[]>([]);
    const [input, setInput] = useState("");
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [accessToken, setAccessToken] = useState<string | null>(null);
    const [targetLanguage, setTargetLanguage] = useState<LanguageCode>("en");
    const [translations, setTranslations] = useState<Record<string, string>>({});
    const [translatingId, setTranslatingId] = useState<string | null>(null);

    const scrollRef = useRef<HTMLDivElement | null>(null);

    // 🔑 Load token from localStorage (or wherever you store it)
    useEffect(() => {
        if (typeof window === "undefined") return;

        // 👉 adjust this key name to whatever you actually use
        const token = localStorage.getItem("pretzel_access_token");
        setAccessToken(token);
    }, []);

    // Auto-scroll
    useEffect(() => {
        if (scrollRef.current) {
            scrollRef.current.scrollTo({
                top: scrollRef.current.scrollHeight,
                behavior: "smooth",
            });
        }
    }, [messages, isLoading]);

    const handleSend = async () => {
        if (!input.trim() || isLoading) return;

        if (!accessToken) {
            setError("You are not logged in - access token missing.");
            return;
        }

        const userText = input.trim();
        setInput("");
        setError(null);
        setIsLoading(true);

        const now = new Date();

        const userMessage: ChatMessage = {
            id: crypto.randomUUID(),
            role: "user",
            text: userText,
            timestamp: formatTime(now),
        };

        setMessages((prev) => [...prev, userMessage]);

        const historyAsStrings = [...history, `USER: ${userText}`];
        setHistory(historyAsStrings);

        try {
            const body: ApiChatBody = {
                message: userText,
                history: historyAsStrings,
                projectId: null, // global assistant
            };

            const res = await fetch(`${API_BASE_URL}/assistant/chat`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${accessToken}`, // ⭐️ important
                },
                body: JSON.stringify(body),
            });

            if (!res.ok) {
                let detail: string | undefined;
                try {
                    const text = await res.text();
                    detail = text;
                } catch {
                    detail = undefined;
                }
                throw new Error(detail || `Chat error: ${res.status}`);
            }

            const data = await res.json();

            const assistantId = crypto.randomUUID();
            const assistantTimestamp = formatTime(new Date());

            setMessages((prev) => [
                ...prev,
                {
                    id: assistantId,
                    role: "assistant",
                    text: data.reply ?? "",
                    timestamp: assistantTimestamp,
                },
            ]);

            setHistory(data.messages ?? historyAsStrings);
        } catch (err: any) {
            console.error(err);
            setError(err?.message || "Something went wrong talking to the AI service.");
            setMessages((prev) => [
                ...prev,
                {
                    id: crypto.randomUUID(),
                    role: "assistant",
                    text: "(temporary) Could not reach the AI service.",
                    timestamp: formatTime(new Date()),
                },
            ]);
        } finally {
            setIsLoading(false);
        }
    };

    const handleTranslate = async (message: ChatMessage) => {
        if (!accessToken) {
            setError("You are not logged in - access token missing.");
            return;
        }
        setTranslatingId(message.id);
        setError(null);

        try {
            const res = await fetch(`${API_BASE_URL}/assistant/translate`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${accessToken}`,
                },
                body: JSON.stringify({
                    text: message.text,
                    target_language: targetLanguage,
                }),
            });

            if (!res.ok) {
                throw new Error(`Translate error: ${res.status}`);
            }

            const data = await res.json();
            setTranslations((prev) => ({
                ...prev,
                [message.id]: data.translated_text ?? "",
            }));
        } catch (err: any) {
            console.error(err);
            setError(err?.message || "Could not translate this message.");
        } finally {
            setTranslatingId(null);
        }
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === "Enter") {
            e.preventDefault();
            void handleSend();
        }
    };

    return (
        <div className="
  flex w-full justify-center px-3 md:px-8 py-8 md:py-10
  bg-[radial-gradient(900px_circle_at_20%_10%,rgba(255,200,87,0.12),transparent_60%),radial-gradient(900px_circle_at_90%_30%,rgba(23,126,137,0.10),transparent_60%),linear-gradient(180deg,#FDFBF7,rgba(253,251,247,0.65))]
  dark:bg-[#141B41]
">
            {/* SHELL (border + glow lives here) */}
            <div className={`${shell3D} ${shellGlow} w-full max-w-5xl`}>
                {/* CONTENT CLIPPER (clips content, not the glow) */}
                <div className="overflow-hidden rounded-[28px] flex flex-col min-h-[calc(100vh-5rem)]">
                    {/* Header */}
                    <header className="relative z-10 px-5 py-4 border-b border-[#E2D7C8]/70 bg-white/90 backdrop-blur dark:border-[#452103]/70 dark:bg-[#141B41]/75">
                        {/* Keep vertical space where AI ASSISTANT was */}
                        <div className="h-3" />

                        {/* Title and Translate on same line */}
                        <div className="flex items-center justify-between mb-2">
                            <h1 className="text-sm font-semibold text-[#141B41] dark:text-white">
                                Project Copilot
                            </h1>

                            <div className="flex items-center gap-2">
                                <select
                                    className="
                                        rounded-full border border-[#E2D7C8] bg-white/85 px-3 py-1 text-xs
                                        text-[#141B41]
                                        backdrop-blur
                                        dark:border-[#452103] dark:bg-[#141B41]/70 dark:text-slate-50
                                        focus:outline-none focus:ring-2 focus:ring-[#FC814A]/40
                                    "
                                    value={targetLanguage}
                                    onChange={(e) => setTargetLanguage(e.target.value as LanguageCode)}
                                >
                                    {LANGUAGE_OPTIONS.map((lang) => (
                                        <option key={lang.code} value={lang.code}>
                                            {lang.label}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        {/* Description spans full width */}
                        <p className="text-[11px] text-slate-700 dark:text-slate-300">
                            Ask high-level questions across all projects: risks, summaries, materials,
                            timelines, and more.
                        </p>
                    </header>

                    {/* Messages */}
                    <div
                        ref={scrollRef}
                        className="
    flex-1 min-h-0 px-0 pt-4 pb-6
    space-y-3 overflow-y-auto bg-transparent
  "
                    >

                        {messages.length === 0 && (
                            <div className="flex items-center justify-center min-h-[420px]">
                                <div className="max-w-lg mx-auto px-2 sm:px-6">
                                    {/* Main prompt card */}
                                    <div className={`${card3D} p-6 mb-6`}>
                                        <h2 className="text-lg font-semibold text-[#141B41] dark:text-slate-100 mb-3">
                                            How can I help at the portfolio level?
                                        </h2>
                                        <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                                            Ask about project statuses, risk hot spots, material usage, or
                                            where to focus next.
                                        </p>
                                    </div>

                                    {/* Examples section */}
                                    <div className="space-y-2">
                                        <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-[0.14em] mb-3">
                                            Example Questions
                                        </p>

                                        <div className="space-y-2">
                                            {[
                                                `"Which projects look at risk?"`,
                                                `"Summarize today's updates per project."`,
                                                `"Was there any team members on site today?"`,
                                            ].map((ex) => (
                                                <div
                                                    key={ex}
                                                    className={`
                        ${card3D}
                        p-3 text-xs text-slate-800 dark:text-slate-200
                        hover:-translate-y-0
                      `}
                                                >
                                                    {ex}
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}

                        {messages.map((m) => (
                            <div
                                key={m.id}
                                className={`px-4 md:px-5 flex w-full ${m.role === "user" ? "justify-end" : "justify-start"}`}
                            >
                                <div
                                    className={`
                max-w-[82%] rounded-2xl px-4 py-2 text-sm leading-relaxed
                ${m.role === "user"
                                            ? `
                      bg-[#177E89] text-white rounded-br-sm
                      shadow-[0_10px_25px_rgba(23,126,137,0.18)]
                    `
                                            : `
                      ${card3D}
                      rounded-bl-sm
                      px-4 py-2
                    `
                                        }
              `}
                                >
                                    <div className="whitespace-pre-wrap">{m.text}</div>

                                    <div
                                        className={`
                  mt-1 text-[0.65rem] text-right
                  ${m.role === "user" ? "text-white/80" : "text-slate-600 dark:text-slate-400"}
                `}
                                    >
                                        {m.timestamp}
                                    </div>

                                    {m.role === "assistant" && (
                                        <div className="mt-2 flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                                            <button
                                                type="button"
                                                className={`
                      ${pressable}
                      rounded-full border border-[#E2D7C8] px-3 py-1 text-[11px]
                      bg-white/70 backdrop-blur
                      hover:border-[#FC814A]/60
                      dark:border-[#452103] dark:bg-[#141B41]/60
                    `}
                                                onClick={() => handleTranslate(m)}
                                                disabled={translatingId === m.id}
                                            >
                                                {translatingId === m.id ? "Translating…" : "Translate"}
                                            </button>

                                            {translations[m.id] && (
                                                <span className={`${pill} text-[#177E89] dark:text-[#FFC857]`}>
                                                    Ready
                                                </span>
                                            )}
                                        </div>
                                    )}

                                    {translations[m.id] && (
                                        <div className={`${card3D} mt-2 p-3 text-sm`}>
                                            <div className="text-[10px] uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
                                                Translated
                                            </div>
                                            <div className="whitespace-pre-wrap mt-1 text-[#141B41] dark:text-slate-50">
                                                {translations[m.id]}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        ))}

                        {isLoading && (
                            <div className="flex justify-start">
                                <div className={`${card3D} px-3 py-2 rounded-2xl text-xs flex items-center gap-2`}>
                                    <span className="text-slate-700 dark:text-slate-300">Thinking…</span>
                                    <span className="inline-flex gap-1">
                                        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400" />
                                        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-500 [animation-delay:80ms]" />
                                        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-600 [animation-delay:160ms]" />
                                    </span>
                                </div>
                            </div>
                        )}

                        {error && <p className="text-xs text-[#FC814A] mt-2">{error}</p>}
                    </div>

                    {/* Input */}
                    <footer
                        className="
                    relative z-10
                    px-4 md:px-5 pt-3 pb-20 md:pb-3 flex gap-2 items-center
                    border-t border-[#E2D7C8]/70 bg-white/90 backdrop-blur
                    dark:border-[#452103]/70 dark:bg-[#141B41]/75
                    "
                    >
                        <input
                            type="text"
                            className="
                            flex-1 rounded-2xl px-4 py-4 text-sm
                            border border-[#E2D7C8] bg-white/85 backdrop-blur
                            text-[#141B41] placeholder:text-slate-400
                            focus:outline-none focus:ring-2 focus:ring-[#FC814A]/40
                            dark:border-[#452103] dark:bg-[#141B41]/70 dark:text-slate-100 dark:placeholder:text-slate-500
                        "
                            placeholder="Ask your AI Assistant"
                            value={input}
                            onChange={(e) => setInput(e.target.value)}
                            onKeyDown={handleKeyDown}
                        />

                        <button
                            onClick={handleSend}
                            disabled={isLoading || !input.trim()}
                            className={`
                        ${pressable}
                        inline-flex items-center justify-center rounded-2xl px-4 py-4 text-sm font-semibold
                        bg-[#FFC857] text-[#141B41]
                        shadow-[0_10px_25px_rgba(255,200,87,0.22)]
                        hover:bg-[#FC814A] hover:shadow-[0_12px_28px_rgba(252,129,74,0.28)]
                        disabled:opacity-60 disabled:cursor-not-allowed
                        transition-colors transition-shadow
                    `}
                        >
                            Ask
                        </button>
                    </footer>
                </div>
            </div>
        </div>
    );
}