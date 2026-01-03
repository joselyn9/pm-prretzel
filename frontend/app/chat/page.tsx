"use client";

import { useEffect, useRef, useState } from "react";
import {
    LANGUAGE_OPTIONS,
    type LanguageCode,
} from "@/app/lib/apiClient";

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

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL;
if (!API_BASE_URL) throw new Error("NEXT_PUBLIC_API_BASE_URL not set!");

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
        <div className="flex w-full justify-center px-3 md:px-8 py-6 md:py-8 bg-[#FDFBF7] dark:bg-[#141B41]">
            <div
                className="
          w-full max-w-5xl flex flex-col overflow-hidden shadow-xl
          rounded-3xl border bg-white
          border-[#E2D7C8]
          dark:border-[#452103] dark:bg-[#141B41]/95
        "
            >
                {/* Header */}
                <header
                    className="
            px-5 py-4 flex items-center justify-between
            border-b border-[#E2D7C8] bg-white/95
            dark:border-[#452103] dark:bg-[#141B41]
          "
                >
                    <div>
                        <p className="text-[10px] uppercase tracking-[0.2em] text-[#452103]/80 dark:text-[#FFC857]/80">
                            AI Assistant
                        </p>
                        <h1 className="text-sm font-semibold text-[#141B41] dark:text-slate-50">
                            Company & Project Copilot
                        </h1>
                        <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1">
                            Ask high-level questions across all projects: risks, summaries,
                            materials, timelines, and more. Use project views for
                            job-specific channels and tools.
                        </p>
                    </div>
                    <div className="flex items-center gap-2">
                        <label className="text-[11px] text-slate-600 dark:text-slate-300">
                            Translate to
                        </label>
                        <select
                            className="
                                rounded-lg border border-[#E2D7C8] bg-white px-2 py-1 text-xs
                                dark:border-[#452103] dark:bg-[#141B41] dark:text-slate-50
                            "
                            value={targetLanguage}
                            onChange={(e) =>
                                setTargetLanguage(e.target.value as LanguageCode)
                            }
                        >
                            {LANGUAGE_OPTIONS.map((lang) => (
                                <option key={lang.code} value={lang.code}>
                                    {lang.label}
                                </option>
                            ))}
                        </select>
                    </div>
                </header>

                {/* Messages */}
                <div
                    ref={scrollRef}
                    className="
            flex-1 px-4 md:px-5 py-4 space-y-3 overflow-y-auto
            bg-[#FDFBF7] 
            dark:bg-gradient-to-b dark:from-[#141B41] dark:to-[#141B41]
          "
                >
                    {messages.length === 0 && (
                        <div className="mt-8 text-center text-sm text-slate-600 dark:text-slate-400">
                            <p className="font-medium text-[#141B41] dark:text-slate-100 mb-1">
                                How can I help at the portfolio level?
                            </p>
                            <p>
                                Ask about project statuses, risk hot spots, material usage, or
                                where to focus next.
                            </p>
                            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                                Examples: “Which projects look at risk?” • “Summarize today&apos;s
                                updates per subdivision.” • “What inspections are coming up
                                soon?”
                            </p>
                        </div>
                    )}

                    {messages.map((m) => (
                        <div
                            key={m.id}
                            className={`flex w-full ${m.role === "user" ? "justify-end" : "justify-start"
                                }`}
                        >
                            <div
                                className={`max-w-[80%] rounded-2xl px-4 py-2 text-sm leading-relaxed ${m.role === "user"
                                    ? `
                      bg-[#177E89] text-white rounded-br-sm
                    `
                                    : `
                      bg-white text-[#141B41] rounded-bl-sm
                      border border-[#E2D7C8]
                      dark:bg-[#141B41] dark:text-slate-50 dark:border-[#452103]
                    `
                                    }`}
                            >
                                <div className="whitespace-pre-wrap">{m.text}</div>
                                <div className="mt-1 text-[0.65rem] text-right text-slate-600 dark:text-slate-400">
                                    {m.timestamp}
                                </div>
                                {m.role === "assistant" && (
                                    <div className="mt-2 flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                                        <button
                                            type="button"
                                            className="rounded-lg border border-[#E2D7C8] px-2 py-1 text-[11px] dark:border-[#452103]"
                                            onClick={() => handleTranslate(m)}
                                            disabled={translatingId === m.id}
                                        >
                                            {translatingId === m.id ? "Translating…" : "Translate"}
                                        </button>
                                        {translations[m.id] && (
                                            <span className="text-[10px] text-[#177E89] dark:text-[#FFC857]">
                                                Ready
                                            </span>
                                        )}
                                    </div>
                                )}
                                {translations[m.id] && (
                                    <div className="mt-2 rounded-xl bg-slate-50 p-3 text-sm text-[#141B41] border border-[#E2D7C8] dark:bg-[#141B41] dark:text-slate-50 dark:border-[#452103]">
                                        <div className="text-[10px] uppercase tracking-[0.08em] text-slate-500 dark:text-slate-400">
                                            Translated
                                        </div>
                                        <div className="whitespace-pre-wrap mt-1">
                                            {translations[m.id]}
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    ))}

                    {isLoading && (
                        <div className="flex justify-start">
                            <div
                                className="
                  px-3 py-2 rounded-2xl text-xs flex items-center gap-2
                  bg-white border border-[#E2D7C8] text-slate-600
                  dark:bg-[#141B41] dark:border-[#452103] dark:text-slate-300
                "
                            >
                                <span>Thinking…</span>
                                <span className="inline-flex gap-1">
                                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400" />
                                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-500 [animation-delay:80ms]" />
                                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-600 [animation-delay:160ms]" />
                                </span>
                            </div>
                        </div>
                    )}

                    {error && (
                        <p className="text-xs text-[#FC814A] mt-2">{error}</p>
                    )}
                </div>

                {/* Input */}
                <footer
                    className="
            px-4 md:px-5 py-3 flex gap-2 items-center
            border-t border-[#E2D7C8] bg-white/95
            dark:border-[#452103] dark:bg-[#141B41]
          "
                >
                    <input
                        type="text"
                        className="
              flex-1 rounded-2xl px-4 py-2 text-sm
              border border-[#E2D7C8] bg-white text-[#141B41] placeholder:text-slate-400
              focus:outline-none focus:ring-2 focus:ring-[#177E89]/40
              dark:border-[#452103] dark:bg-[#141B41] dark:text-slate-100 dark:placeholder:text-slate-500
            "
                        placeholder="Ask the AI about your projects, portfolio, risks, or priorities…"
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        onKeyDown={handleKeyDown}
                    />
                    <button
                        onClick={handleSend}
                        disabled={isLoading || !input.trim()}
                        className="
              inline-flex items-center justify-center rounded-2xl px-4 py-2 text-sm font-semibold shadow-md
              bg-[#FFC857] text-[#141B41] hover:bg-[#FC814A]
              disabled:opacity-60 disabled:cursor-not-allowed
              transition-colors
            "
                    >
                        Ask
                    </button>
                </footer>
            </div>
        </div>
    );
}

