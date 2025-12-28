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

type PageProps = {
    params: { id: string };
};

export default function ProjectToolsPage({ params }: PageProps) {
    const projectId = params.id;
    const prettyName = projectId
        .replace(/-/g, " ")
        .replace(/\b\w/g, (c) => c.toUpperCase());

    // ---------- AI CHAT ----------
    const [messages, setMessages] = useState<AiMessage[]>([]);
    const [input, setInput] = useState("");
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // ---------- CALCULATOR ----------
    const [calcInputs, setCalcInputs] = useState<CalcInputs>({
        areaSqFt: "",
        wallLengthFt: "",
        studSpacingIn: "16",
    });
    const [calcResult, setCalcResult] = useState<CalcResult | null>(null);

    const [activeTab, setActiveTab] = useState<"tools" | "kb">("tools");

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
                    projectId,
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

    // ---- calculator logic ----
    const runCalculation = () => {
        const areaSqFt = parseFloat(calcInputs.areaSqFt);
        const wallLengthFt = parseFloat(calcInputs.wallLengthFt);
        const studSpacingIn = parseFloat(calcInputs.studSpacingIn);

        if (isNaN(areaSqFt) || areaSqFt <= 0) {
            setCalcResult(null);
            return;
        }

        const sheetsNeeded = Math.ceil(areaSqFt / 32); // 4x8 sheet

        let studsNeeded: number | null = null;
        if (
            !isNaN(wallLengthFt) &&
            wallLengthFt > 0 &&
            !isNaN(studSpacingIn) &&
            studSpacingIn > 0
        ) {
            const studs = Math.ceil((wallLengthFt * 12) / studSpacingIn) + 1;
            studsNeeded = studs;
        }

        setCalcResult({ sheetsNeeded, studsNeeded });
    };

    const handleCalcInputChange = (field: keyof CalcInputs, value: string) => {
        setCalcInputs((prev) => ({ ...prev, [field]: value }));
    };

    return (
        <div className="flex w-full justify-center px-3 md:px-8 py-6 md:py-8 bg-gradient-to-b from-[#141B41] via-slate-950 to-black text-slate-50">
            <div className="w-full max-w-6xl grid md:grid-cols-[1.5fr,1.1fr] gap-6">
                {/* LEFT: AI Assistant */}
                <section className="rounded-3xl bg-slate-950/90 border border-slate-800 shadow-xl flex flex-col overflow-hidden">
                    <header className="px-5 py-4 border-b border-slate-800 bg-slate-950/95 flex items-center justify-between">
                        <div>
                            <p className="text-[10px] uppercase tracking-[0.2em] text-slate-500">
                                AI Project Assistant
                            </p>
                            <h2 className="text-sm font-semibold text-slate-50">
                                {prettyName}
                            </h2>
                            <p className="text-[11px] text-slate-400">
                                Ask questions, calculate, and verify specs. The assistant is
                                scoped to this project.
                            </p>
                        </div>
                        <span className="hidden md:inline-flex text-[10px] px-2 py-1 rounded-full bg-slate-900/80 border border-[#177E89]/40 text-[#FFC857] font-mono">
                            Project ID: {projectId}
                        </span>
                    </header>

                    <div className="flex-1 px-4 md:px-5 py-4 space-y-3 overflow-y-auto bg-gradient-to-b from-slate-950/80 to-slate-950">
                        {messages.length === 0 && (
                            <div className="mt-8 text-center text-sm text-slate-500">
                                <p className="font-medium text-slate-200 mb-1">
                                    How can I help with this project?
                                </p>
                                <p>
                                    Ask about specs, materials, quantities, or timelines. The AI
                                    will use this project&apos;s knowledge base where available.
                                </p>
                                <p className="mt-1 text-[11px] text-slate-400">
                                    Try:{" "}
                                    <span className="text-[#FFC857]">
                                        “How many 4x8 sheets for 720 sq ft?”
                                    </span>{" "}
                                    or{" "}
                                    <span className="text-[#FFC857]">
                                        “What&apos;s the wall height spec for Lot 14?”
                                    </span>
                                </p>
                            </div>
                        )}

                        {messages.map((m, i) => (
                            <div
                                key={i}
                                className={`flex w-full ${m.role === "user" ? "justify-end" : "justify-start"
                                    }`}
                            >
                                <div
                                    className={`max-w-[80%] rounded-2xl px-4 py-2 text-sm leading-relaxed ${m.role === "user"
                                            ? "bg-[#177E89] text-slate-950 rounded-br-sm"
                                            : "bg-slate-800/80 text-slate-50 border border-slate-700 rounded-bl-sm"
                                        }`}
                                >
                                    {m.text}
                                </div>
                            </div>
                        ))}

                        {isLoading && (
                            <div className="flex justify-start">
                                <div className="px-3 py-2 rounded-2xl bg-slate-800/80 text-xs text-slate-300 border border-slate-700">
                                    Thinking…
                                </div>
                            </div>
                        )}

                        {error && <p className="text-xs text-rose-400">{error}</p>}
                    </div>

                    <footer className="px-4 md:px-5 py-3 border-t border-slate-800 bg-slate-950/95 flex gap-2 items-center">
                        <input
                            type="text"
                            className="flex-1 rounded-2xl bg-slate-900/80 border border-slate-700 px-4 py-2 text-sm text-slate-50 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#177E89]/70"
                            placeholder={`Ask the AI about ${prettyName}…`}
                            value={input}
                            onChange={(e) => setInput(e.target.value)}
                            onKeyDown={handleKeyDown}
                        />
                        <button
                            onClick={handleSend}
                            disabled={isLoading || !input.trim()}
                            className="inline-flex items-center justify-center rounded-2xl bg-[#177E89] text-slate-950 px-4 py-2 text-sm font-semibold shadow-md hover:bg-[#1d96a4] disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
                        >
                            Ask
                        </button>
                    </footer>
                </section>

                {/* RIGHT: Tools / KB */}
                <section className="rounded-3xl bg-slate-950/90 border border-slate-800 shadow-xl p-5 flex flex-col gap-4">
                    {/* Tabs */}
                    <div className="flex items-center gap-2 border-b border-slate-800 pb-2">
                        <button
                            onClick={() => setActiveTab("tools")}
                            className={`text-xs px-3 py-1.5 rounded-2xl ${activeTab === "tools"
                                    ? "bg-slate-900 text-slate-50 border border-[#177E89]/60"
                                    : "text-slate-400 hover:bg-slate-900/70"
                                }`}
                        >
                            Tools
                        </button>
                        <button
                            onClick={() => setActiveTab("kb")}
                            className={`text-xs px-3 py-1.5 rounded-2xl ${activeTab === "kb"
                                    ? "bg-slate-900 text-slate-50 border border-[#177E89]/60"
                                    : "text-slate-400 hover:bg-slate-900/70"
                                }`}
                        >
                            Knowledge Base (RAG)
                        </button>
                    </div>

                    {activeTab === "tools" && (
                        <div className="flex-1 flex flex-col gap-4 text-xs">
                            <div>
                                <h3 className="text-xs font-semibold text-slate-100 mb-1">
                                    Project Tools
                                </h3>
                                <p className="text-[11px] text-slate-400">
                                    Calculators and helpers for quick field decisions. The AI
                                    assistant can also call these tools for you.
                                </p>
                            </div>

                            {/* Sheet & Stud Calculator */}
                            <div className="rounded-2xl bg-slate-900/80 border border-slate-800 px-3 py-3 flex flex-col gap-3">
                                <p className="text-slate-100 font-medium text-xs">
                                    Sheet & Stud Calculator
                                </p>
                                <p className="text-slate-400 text-[11px]">
                                    For 4x8 sheets (32 sq ft). Enter wall/floor area and optional
                                    wall length to estimate studs.
                                </p>

                                <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                                    <div className="flex flex-col gap-1">
                                        <label className="text-[10px] text-slate-400">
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
                                            className="rounded-xl bg-slate-950/80 border border-slate-700 px-2 py-1.5 text-[11px] text-slate-50 focus:outline-none focus:ring-1 focus:ring-[#177E89]/70"
                                            placeholder="e.g. 720"
                                        />
                                    </div>

                                    <div className="flex flex-col gap-1">
                                        <label className="text-[10px] text-slate-400">
                                            Wall length (ft){" "}
                                            <span className="text-slate-500">(optional)</span>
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
                                            className="rounded-xl bg-slate-950/80 border border-slate-700 px-2 py-1.5 text-[11px] text-slate-50 focus:outline-none focus:ring-1 focus:ring-[#177E89]/70"
                                            placeholder="e.g. 20"
                                        />
                                    </div>

                                    <div className="flex flex-col gap-1">
                                        <label className="text-[10px] text-slate-400">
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
                                            className="rounded-xl bg-slate-950/80 border border-slate-700 px-2 py-1.5 text-[11px] text-slate-50 focus:outline-none focus:ring-1 focus:ring-[#177E89]/70"
                                            placeholder="e.g. 16"
                                        />
                                    </div>
                                </div>

                                <div className="flex items-center gap-2 mt-2">
                                    <button
                                        onClick={runCalculation}
                                        className="rounded-xl bg-[#177E89] text-slate-950 px-3 py-1.5 font-semibold text-[11px] shadow-md hover:bg-[#1d96a4] transition-colors"
                                    >
                                        Calculate
                                    </button>
                                    <p className="text-[10px] text-slate-500">
                                        Field-friendly estimate. Always confirm against plans.
                                    </p>
                                </div>

                                {calcResult && (
                                    <div className="mt-2 rounded-xl bg-slate-950/80 border border-slate-800 px-3 py-2 text-[11px] text-slate-200 space-y-1">
                                        <p>
                                            🧱 Sheets (4x8):{" "}
                                            <span className="font-semibold text-[#FFC857]">
                                                {calcResult.sheetsNeeded}{" "}
                                                {calcResult.sheetsNeeded === 1
                                                    ? "sheet"
                                                    : "sheets"}
                                            </span>
                                        </p>
                                        {calcResult.studsNeeded !== null && (
                                            <p>
                                                📏 Approx. studs:{" "}
                                                <span className="font-semibold text-[#FC814A]">
                                                    {calcResult.studsNeeded}
                                                </span>{" "}
                                                (spacing {calcInputs.studSpacingIn}&quot; on center)
                                            </p>
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {activeTab === "kb" && (
                        <div className="flex-1 flex flex-col gap-4 text-xs">
                            <div>
                                <h3 className="text-xs font-semibold text-slate-100 mb-1">
                                    Project Knowledge Base (RAG)
                                </h3>
                                <p className="text-[11px] text-slate-400">
                                    PMs upload specs, plans, scopes, and checklists here. The AI
                                    uses this as its source of truth for this project and to
                                    monitor message channels.
                                </p>
                            </div>

                            <div className="rounded-2xl bg-slate-900/80 border border-slate-800 px-3 py-3 flex flex-col gap-3">
                                <div className="flex flex-wrap gap-2">
                                    <button className="inline-flex rounded-xl bg-[#177E89] text-slate-950 px-3 py-1.5 font-semibold text-[11px] shadow-md hover:bg-[#1d96a4] transition-colors">
                                        Upload Documents
                                    </button>
                                    <button className="inline-flex rounded-xl bg-slate-900 text-[#FFC857] px-3 py-1.5 font-semibold text-[11px] border border-[#FFC857]/50 hover:bg-slate-800 transition-colors">
                                        View Indexed Docs
                                    </button>
                                </div>

                                <p className="text-[11px] text-slate-400">
                                    Recommended: scopes of work, finish schedules, product specs,
                                    architectural PDFs, and any custom instructions for this
                                    subdivision.
                                </p>
                            </div>

                            <div className="rounded-2xl bg-slate-900/80 border border-slate-800 px-3 py-3">
                                <p className="text-slate-100 font-medium text-xs mb-1">
                                    Example Indexed Docs
                                </p>
                                <ul className="text-[11px] text-slate-300 space-y-1">
                                    <li>• {prettyName} – Scope of Work.pdf</li>
                                    <li>• Wall Assemblies – Typical Details – Rev3.pdf</li>
                                    <li>• Electrical – Fixtures &amp; Rough-in Heights.xlsx</li>
                                    <li>• Punchlist – Closeout Checklist – Lots 10–20.docx</li>
                                </ul>
                                <p className="mt-2 text-[11px] text-slate-500">
                                    The AI will reference these when answering questions or
                                    monitoring channels for this project.
                                </p>
                            </div>
                        </div>
                    )}
                </section>
            </div>
        </div>
    );
}
