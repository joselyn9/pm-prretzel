"use client";

import { useState } from "react";

type AiMessage = {
    role: "user" | "assistant";
    text: string;
};

type CalcInputs = {
    areaSqFt: string;
    wallLengthFt: string;
    studSpacingIn: string;
};

type CalcResult = {
    sheetsNeeded: number;
    studsNeeded: number | null;
};

export default function ToolsPage() {
    // ---------- AI CHAT STATE ----------
    const [messages, setMessages] = useState<AiMessage[]>([]);
    const [input, setInput] = useState("");
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // ---------- CALCULATOR STATE ----------
    const [calcInputs, setCalcInputs] = useState<CalcInputs>({
        areaSqFt: "",
        wallLengthFt: "",
        studSpacingIn: "16",
    });
    const [calcResult, setCalcResult] = useState<CalcResult | null>(null);

    // ---------- RIGHT PANE TABS ----------
    const [activeTab, setActiveTab] = useState<"tools" | "kb">("tools");

    // ========== AI CHAT HANDLERS ==========
    const handleSend = async () => {
        if (!input.trim() || isLoading) return;

        const userText = input.trim();
        setInput("");
        setError(null);

        const historyAsStrings = messages.map((m) =>
            m.role === "user" ? `USER: ${m.text}` : `ASSISTANT: ${m.text}`
        );

        try {
            setIsLoading(true);

            const res = await fetch("/api/chat", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    message: userText,
                    history: historyAsStrings,
                }),
            });

            if (!res.ok) {
                throw new Error(`API error: ${res.status}`);
            }

            const data: { reply: string; messages: string[] } = await res.json();

            const newMessages: AiMessage[] = data.messages.map((msg) => {
                const isUser = msg.startsWith("USER:");
                return {
                    role: isUser ? "user" : "assistant",
                    text: msg.replace(/^USER:|^ASSISTANT:/, "").trim(),
                };
            });

            setMessages(newMessages);
        } catch (err: any) {
            console.error(err);
            setError("Something went wrong talking to the AI service.");

            setMessages((prev) => [
                ...prev,
                { role: "user", text: userText },
                {
                    role: "assistant",
                    text: "(temporary) Could not reach the AI service.",
                },
            ]);
        } finally {
            setIsLoading(false);
        }
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === "Enter") {
            e.preventDefault();
            handleSend();
        }
    };

    // ========== CALCULATOR LOGIC ==========
    const runCalculation = () => {
        const areaSqFt = parseFloat(calcInputs.areaSqFt);
        const wallLengthFt = parseFloat(calcInputs.wallLengthFt);
        const studSpacingIn = parseFloat(calcInputs.studSpacingIn);

        if (isNaN(areaSqFt) || areaSqFt <= 0) {
            setCalcResult(null);
            return;
        }

        // 4x8 sheet = 32 sq ft
        const sheetsNeeded = Math.ceil(areaSqFt / 32);

        let studsNeeded: number | null = null;
        if (
            !isNaN(wallLengthFt) &&
            wallLengthFt > 0 &&
            !isNaN(studSpacingIn) &&
            studSpacingIn > 0
        ) {
            // Simple stud count: spacing across wall + 1 for the starting stud
            const studs = Math.ceil((wallLengthFt * 12) / studSpacingIn) + 1;
            studsNeeded = studs;
        }

        setCalcResult({ sheetsNeeded, studsNeeded });
    };

    const handleCalcInputChange = (field: keyof CalcInputs, value: string) => {
        setCalcInputs((prev) => ({ ...prev, [field]: value }));
    };

    return (
        <div className="flex w-full justify-center px-3 md:px-8 py-6 md:py-8">
            <div className="w-full max-w-6xl">
                <section className="rounded-3xl bg-white border border-slate-200 shadow-md p-5 md:p-6 flex flex-col gap-4">
                    {/* Header */}
                    <header className="flex flex-col gap-1 mb-1">
                        <p className="text-[11px] uppercase tracking-[0.2em] text-slate-500">
                            Workspace Tools
                        </p>
                        <h1 className="text-base md:text-lg font-semibold text-slate-900">
                            Construction Utilities
                        </h1>
                        <p className="text-[12px] text-slate-600 max-w-2xl">
                            Run quick estimates, ask the AI for guidance, and use
                            workspace-level calculators. For project-scoped tools and RAG,
                            use the Tools view inside a specific project.
                        </p>
                    </header>

                    {/* Tabs */}
                    <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
                        <button
                            onClick={() => setActiveTab("tools")}
                            className={`text-xs px-3 py-1.5 rounded-2xl transition-colors ${activeTab === "tools"
                                ? "bg-teal-600 text-white"
                                : "text-slate-500 hover:bg-slate-100"
                                }`}
                        >
                            Tools
                        </button>
                        <button
                            onClick={() => setActiveTab("kb")}
                            className={`text-xs px-3 py-1.5 rounded-2xl transition-colors ${activeTab === "kb"
                                ? "bg-teal-600 text-white"
                                : "text-slate-500 hover:bg-slate-100"
                                }`}
                        >
                            Knowledge Base (RAG)
                        </button>
                    </div>

                    {/* TOOLS TAB */}
                    {activeTab === "tools" && (
                        <div className="flex flex-col lg:grid lg:grid-cols-[1.4fr,1fr] gap-4 lg:gap-6 mt-2 text-xs">
                            {/* LEFT: AI CONSTRUCTION COPILOT */}
                            <div className="rounded-2xl bg-slate-50 border border-slate-200 shadow-sm flex flex-col overflow-hidden">
                                <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
                                    <div>
                                        <p className="text-[10px] uppercase tracking-[0.18em] text-slate-500">
                                            AI Assistant
                                        </p>
                                        <h2 className="text-sm font-semibold text-slate-900">
                                            AI Construction Copilot
                                        </h2>
                                        <p className="text-[11px] text-slate-600">
                                            Ask questions, sanity-check assumptions, and get
                                            rough estimates. This assistant is workspace-level,
                                            not tied to a single project.
                                        </p>
                                    </div>
                                </div>

                                <div className="flex-1 px-4 py-3 space-y-3 overflow-y-auto bg-white">
                                    {messages.length === 0 && (
                                        <div className="mt-4 text-center text-sm text-slate-500">
                                            <p className="font-medium text-slate-700 mb-1">
                                                What do you want to check or estimate?
                                            </p>
                                            <p className="text-[12px]">
                                                Ask about specs, quantities, ballpark costs, or
                                                construction process questions.
                                            </p>
                                            <p className="mt-1 text-[11px] text-slate-500">
                                                Try: “Rough material list for a 2,000 sq ft
                                                slab-on-grade house” or “What should be in a
                                                framing punchlist?”
                                            </p>
                                        </div>
                                    )}

                                    {messages.map((m, i) => (
                                        <div
                                            key={i}
                                            className={`flex w-full ${m.role === "user"
                                                ? "justify-end"
                                                : "justify-start"
                                                }`}
                                        >
                                            <div
                                                className={`max-w-[80%] rounded-2xl px-4 py-2 text-sm leading-relaxed ${m.role === "user"
                                                    ? "bg-teal-600 text-white rounded-br-sm"
                                                    : "bg-slate-100 text-slate-900 border border-slate-200 rounded-bl-sm"
                                                    }`}
                                            >
                                                {m.text}
                                            </div>
                                        </div>
                                    ))}

                                    {isLoading && (
                                        <div className="flex justify-start">
                                            <div className="px-3 py-2 rounded-2xl bg-slate-100 text-xs text-slate-600 border border-slate-200 flex items-center gap-2">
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
                                        <p className="text-xs text-rose-500">{error}</p>
                                    )}
                                </div>

                                <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex gap-2 items-center">
                                    <input
                                        type="text"
                                        className="flex-1 rounded-2xl bg-white border border-slate-300 px-4 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500"
                                        placeholder="Ask the AI about methods, materials, or quick estimates…"
                                        value={input}
                                        onChange={(e) => setInput(e.target.value)}
                                        onKeyDown={handleKeyDown}
                                    />
                                    <button
                                        onClick={handleSend}
                                        disabled={isLoading || !input.trim()}
                                        className="inline-flex items-center justify-center rounded-2xl bg-teal-600 text-white px-4 py-2 text-sm font-semibold shadow-md hover:bg-teal-700 disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
                                    >
                                        Ask
                                    </button>
                                </div>
                            </div>

                            {/* RIGHT: SHEET & STUD CALCULATOR */}
                            <div className="flex flex-col gap-4 text-xs">
                                <div className="rounded-2xl bg-slate-50 border border-slate-200 px-3 py-3 flex flex-col gap-3 shadow-sm">
                                    <p className="text-slate-900 font-medium text-xs">
                                        Sheet & Stud Calculator
                                    </p>
                                    <p className="text-slate-600 text-[11px]">
                                        For 4x8 sheets (32 sq ft). Enter wall/floor area and
                                        optional wall length to estimate studs.
                                    </p>

                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                                        <div className="flex flex-col gap-1">
                                            <label className="text-[10px] text-slate-500">
                                                Area (sq ft)
                                            </label>
                                            <input
                                                type="number"
                                                min="0"
                                                value={calcInputs.areaSqFt}
                                                onChange={(e) =>
                                                    handleCalcInputChange(
                                                        "areaSqFt",
                                                        e.target.value
                                                    )
                                                }
                                                className="rounded-xl bg-white border border-slate-300 px-2 py-1.5 text-[11px] text-slate-900 focus:outline-none focus:ring-1 focus:ring-teal-500"
                                                placeholder="e.g. 720"
                                            />
                                        </div>

                                        <div className="flex flex-col gap-1">
                                            <label className="text-[10px] text-slate-500">
                                                Wall length (ft){" "}
                                                <span className="text-slate-400">(optional)</span>
                                            </label>
                                            <input
                                                type="number"
                                                min="0"
                                                value={calcInputs.wallLengthFt}
                                                onChange={(e) =>
                                                    handleCalcInputChange(
                                                        "wallLengthFt",
                                                        e.target.value
                                                    )
                                                }
                                                className="rounded-xl bg-white border border-slate-300 px-2 py-1.5 text-[11px] text-slate-900 focus:outline-none focus:ring-1 focus:ring-teal-500"
                                                placeholder="e.g. 20"
                                            />
                                        </div>

                                        <div className="flex flex-col gap-1">
                                            <label className="text-[10px] text-slate-500">
                                                Stud spacing (in)
                                            </label>
                                            <input
                                                type="number"
                                                min="1"
                                                value={calcInputs.studSpacingIn}
                                                onChange={(e) =>
                                                    handleCalcInputChange(
                                                        "studSpacingIn",
                                                        e.target.value
                                                    )
                                                }
                                                className="rounded-xl bg-white border border-slate-300 px-2 py-1.5 text-[11px] text-slate-900 focus:outline-none focus:ring-1 focus:ring-teal-500"
                                                placeholder="e.g. 16"
                                            />
                                        </div>
                                    </div>

                                    <div className="flex items-center gap-2 mt-2">
                                        <button
                                            onClick={runCalculation}
                                            className="rounded-xl bg-teal-600 text-white px-3 py-1.5 font-semibold text-[11px] shadow-md hover:bg-teal-700 transition-colors"
                                        >
                                            Calculate
                                        </button>
                                        <p className="text-[10px] text-slate-500">
                                            Field-friendly estimate. Always confirm against
                                            plans.
                                        </p>
                                    </div>

                                    {calcResult && (
                                        <div className="mt-2 rounded-xl bg-white border border-slate-200 px-3 py-2 text-[11px] text-slate-800 space-y-1">
                                            <p>
                                                🧱 Sheets (4x8):{" "}
                                                <span className="font-semibold">
                                                    {calcResult.sheetsNeeded}{" "}
                                                    {calcResult.sheetsNeeded === 1
                                                        ? "sheet"
                                                        : "sheets"}
                                                </span>
                                            </p>
                                            {calcResult.studsNeeded !== null && (
                                                <p>
                                                    📏 Approx. studs:{" "}
                                                    <span className="font-semibold">
                                                        {calcResult.studsNeeded}
                                                    </span>{" "}
                                                    (spacing {calcInputs.studSpacingIn}&quot; on
                                                    center)
                                                </p>
                                            )}
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    )}

                    {/* KNOWLEDGE BASE TAB */}
                    {activeTab === "kb" && (
                        <div className="flex flex-col gap-4 text-xs mt-2">
                            <div>
                                <h3 className="text-xs font-semibold text-slate-900 mb-1">
                                    Knowledge Base (RAG)
                                </h3>
                                <p className="text-[11px] text-slate-600">
                                    High-level templates and reference docs for your org. For
                                    project-specific uploads, use the Documents / Tools views
                                    inside each project.
                                </p>
                            </div>

                            <div className="rounded-2xl bg-slate-50 border border-slate-200 px-3 py-3 flex flex-col gap-3 shadow-sm">
                                <div className="flex flex-wrap gap-2">
                                    <button className="inline-flex rounded-xl bg-teal-600 text-white px-3 py-1.5 font-semibold text-[11px] shadow-md hover:bg-teal-700 transition-colors">
                                        Upload Documents
                                    </button>
                                    <button className="inline-flex rounded-xl bg-white text-teal-700 px-3 py-1.5 font-semibold text-[11px] border border-slate-300 hover:bg-slate-100 transition-colors">
                                        View Indexed Docs
                                    </button>
                                </div>

                                <p className="text-[11px] text-slate-600">
                                    Recommended: safety manuals, standard scopes, finish
                                    standards, checklists, and training guides your teams use
                                    across projects.
                                </p>
                            </div>

                            <div className="rounded-2xl bg-slate-50 border border-slate-200 px-3 py-3 shadow-sm">
                                <p className="text-slate-900 font-medium text-xs mb-1">
                                    Example Workspace Docs
                                </p>
                                <ul className="text-[11px] text-slate-700 space-y-1">
                                    <li>• Standard Scopes – Single Family – Rev5.pdf</li>
                                    <li>• Framing QA Checklist – Company Wide.docx</li>
                                    <li>• Safety – Fall Protection Field Guide.pdf</li>
                                    <li>• Trade Onboarding – Electrical & Plumbing.pdf</li>
                                </ul>
                                <p className="mt-2 text-[11px] text-slate-500">
                                    The AI will reference these for general answers, then layer
                                    project-specific docs when you&apos;re in a project context.
                                </p>
                            </div>
                        </div>
                    )}
                </section>
            </div>
        </div>
    );
}
