// app/estimate/page.tsx

export default function EstimatePage() {
    return (
        <div className="min-h-screen flex items-center justify-center bg-gradient-to-b from-[#141B41] via-slate-950 to-black text-slate-50 px-4">
            <div className="w-full max-w-xs rounded-3xl bg-slate-950/90 border border-slate-800 shadow-2xl p-5 flex flex-col gap-4">
                {/* Header */}
                <header className="flex items-center justify-between text-[11px] text-slate-300">
                    <div className="flex flex-col">
                        <span className="uppercase tracking-[0.2em] text-[9px] text-slate-500">
                            Project Pretzel
                        </span>
                        <span className="mt-1 font-medium text-slate-100">
                            Quick Estimate
                        </span>
                    </div>
                    <div className="text-right">
                        <span className="block text-[10px] text-slate-500">
                            Effort Model
                        </span>
                        <span className="text-[11px] text-slate-300">
                            120 hrs × $75/hr
                        </span>
                    </div>
                </header>

                {/* Total */}
                <div className="mt-1">
                    <div className="text-[11px] text-slate-400 text-right">
                        Estimated total
                    </div>
                    <div className="text-3xl font-bold text-[#FFC857] text-right mt-1">
                        $9,000
                    </div>
                    <p className="mt-1 text-[10px] text-slate-500 text-right">
                        Quick, high-level estimate. Fine-tune in your project tasks.
                    </p>
                </div>

                {/* Mode pills */}
                <div className="grid grid-cols-3 gap-2 text-xs mt-1">
                    <button className="rounded-xl bg-slate-900/90 border border-slate-800 text-slate-200 py-1.5 hover:bg-slate-900 transition-colors">
                        C
                    </button>
                    <button className="rounded-xl bg-slate-900/90 border border-slate-800 text-slate-200 py-1.5 hover:bg-slate-900 transition-colors">
                        Hours
                    </button>
                    <button className="rounded-xl bg-slate-900/90 border border-slate-800 text-slate-200 py-1.5 hover:bg-slate-900 transition-colors">
                        Days
                    </button>
                </div>

                {/* Keypad */}
                <div className="grid grid-cols-4 gap-2 mt-2 text-lg font-medium">
                    {["7", "8", "9", "×", "4", "5", "6", "-", "1", "2", "3", "+", "0", ".", "$", "="].map(
                        (key) => (
                            <button
                                key={key}
                                className={`h-11 rounded-xl flex items-center justify-center text-sm md:text-base transition-colors
                                    ${key === "="
                                        ? "bg-[#177E89] text-slate-950 font-semibold shadow-md hover:bg-[#1d96a4]"
                                        : key === "$"
                                            ? "bg-slate-900 text-[#FFC857] border border-slate-700 hover:bg-slate-900/80"
                                            : "bg-slate-900 text-slate-100 border border-slate-800 hover:bg-slate-900/80"
                                    }`}
                            >
                                {key}
                            </button>
                        )
                    )}
                </div>

                {/* CTA */}
                <button className="mt-3 w-full rounded-2xl bg-[#177E89] text-slate-950 text-xs font-semibold py-2 shadow-md hover:bg-[#1d96a4] transition-colors">
                    Save estimate to task
                </button>

                <p className="mt-1 text-[10px] text-slate-500 text-center">
                    Later, this can sync with project tasks and actuals for variance tracking.
                </p>
            </div>
        </div>
    );
}
