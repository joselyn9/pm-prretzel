import { Suspense } from "react";
import BudgetingContent from "./budgeting-content";

export const dynamic = "force-static";

export default function BudgetingPage() {
    return (
        <Suspense fallback={
            <div className="min-h-screen flex items-center justify-center bg-gradient-to-b from-[#141B41] via-slate-950 to-black text-slate-50">
                <p className="text-sm text-slate-300">Loading budget...</p>
            </div>
        }>
            <BudgetingContent />
        </Suspense>
    );
}