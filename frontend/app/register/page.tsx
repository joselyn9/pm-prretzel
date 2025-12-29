import { Suspense } from "react";
import RegisterContent from "./register-content";

export default function RegisterPage() {
    return (
        <Suspense fallback={
            <div className="min-h-screen flex items-center justify-center bg-gradient-to-b from-[#E2D7C8] via-[#141B41] to-black">
                <p className="text-sm text-slate-300">Loading...</p>
            </div>
        }>
            <RegisterContent />
        </Suspense>
    );
}