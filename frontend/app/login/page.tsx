// frontend/app/login/page.tsx

"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import {
    GoogleOAuthProvider,
    GoogleLogin,
    CredentialResponse,
} from "@react-oauth/google";
import {
    login,
    googleLogin,
} from "@/app/lib/apiClient";

const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? "";

// Local type just for this form
type LoginPayload = {
    identifier: string;
    password: string;
};

function LoginPageInner() {
    const router = useRouter();

    const [form, setForm] = useState<LoginPayload>({
        identifier: "",
        password: "",
    });

    const [isSubmitting, setIsSubmitting] = useState(false);
    const [isGoogleSubmitting, setIsGoogleSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    function updateField<K extends keyof LoginPayload>(key: K, value: string) {
        setForm((prev) => ({ ...prev, [key]: value }));
    }

    // Email / phone + password
    async function handleSubmit(e: FormEvent) {
        e.preventDefault();

        const identifier = form.identifier.trim();
        const password = form.password;

        if (!identifier || !password.trim()) {
            setError("Please enter your email/phone and password.");
            return;
        }

        setIsSubmitting(true);
        setError(null);

        try {
            // Uses apiClient.login which saves the token for you
            await login(identifier, password);

            // Land them on projects (or dashboard if you prefer)
            router.push("/projects");
        } catch (err: any) {
            console.error(err);
            setError(err?.message ?? "Failed to sign in.");
        } finally {
            setIsSubmitting(false);
        }
    }

    // Google
    const handleGoogleSuccess = async (credentialResponse: CredentialResponse) => {
        try {
            setError(null);
            setIsGoogleSubmitting(true);

            const idToken = credentialResponse.credential;
            if (!idToken) {
                setError("No Google token received.");
                return;
            }

            // googleLogin already saves the token internally
            await googleLogin(idToken);

            router.push("/projects");
        } catch (err: any) {
            console.error(err);
            setError(err?.message ?? "Unexpected error during Google sign-in.");
        } finally {
            setIsGoogleSubmitting(false);
        }
    };

    const handleGoogleError = () => {
        setError("Google sign-in was cancelled or failed.");
    };

    return (
        <div
            className="
                min-h-screen flex items-center justify-center px-4
                bg-[#FDFBF7] text-[#141B41]
                dark:bg-[#141B41] dark:text-slate-50
            "
        >
            <div
                className="
                    w-full max-w-md rounded-3xl
                    border border-[#E2D7C8] bg-white shadow-xl
                    dark:border-[#452103] dark:bg-[#141B41]/95
                    p-6
                "
            >
                <div className="mb-6 text-center">
                    <p
                        className="
                            text-[10px] uppercase tracking-[0.25em]
                            text-[#452103]
                            dark:text-[#FFC857]
                        "
                    >
                        Project Pretzel
                    </p>
                    <h1 className="text-lg font-semibold mt-1">Sign in</h1>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                        Use your email or phone plus password to access your projects.
                    </p>
                </div>

                <form onSubmit={handleSubmit} className="space-y-4">
                    <div className="space-y-1">
                        <label className="text-xs text-slate-700 dark:text-slate-300">
                            Email or phone
                        </label>
                        <input
                            type="text"
                            className="
                                w-full rounded-xl px-3 py-2 text-sm
                                bg-white border border-[#E2D7C8] text-[#141B41]
                                placeholder:text-slate-400
                                focus:outline-none focus:ring-2 focus:ring-[#177E89]
                                dark:bg-[#141B41] dark:border-slate-700 dark:text-slate-50
                                dark:placeholder:text-slate-500 dark:focus:ring-[#FFC857]
                            "
                            placeholder="you@example.com or 555-123-4567"
                            value={form.identifier}
                            onChange={(e) => updateField("identifier", e.target.value)}
                        />
                    </div>

                    <div className="space-y-1">
                        <label className="text-xs text-slate-700 dark:text-slate-300">
                            Password
                        </label>
                        <input
                            type="password"
                            className="
                                w-full rounded-xl px-3 py-2 text-sm
                                bg-white border border-[#E2D7C8] text-[#141B41]
                                placeholder:text-slate-400
                                focus:outline-none focus:ring-2 focus:ring-[#177E89]
                                dark:bg-[#141B41] dark:border-slate-700 dark:text-slate-50
                                dark:placeholder:text-slate-500 dark:focus:ring-[#FFC857]
                            "
                            placeholder="••••••••"
                            value={form.password}
                            onChange={(e) => updateField("password", e.target.value)}
                        />
                    </div>

                    {error && (
                        <p className="text-xs text-[#FC814A] dark:text-[#FC814A]">
                            {error}
                        </p>
                    )}

                    <button
                        type="submit"
                        disabled={isSubmitting}
                        className="
                            w-full rounded-xl text-sm font-semibold py-2 mt-2 shadow
                            bg-[#FFC857] text-[#141B41] hover:bg-[#FC814A]
                            disabled:opacity-60 disabled:cursor-not-allowed
                        "
                    >
                        {isSubmitting ? "Signing in…" : "Sign in"}
                    </button>
                </form>

                {/* Divider */}
                <div className="flex items-center gap-3 my-4">
                    <div className="h-px flex-1 bg-[#E2D7C8] dark:bg-slate-700" />
                    <span className="text-[10px] uppercase tracking-[0.25em] text-slate-500">
                        or
                    </span>
                    <div className="h-px flex-1 bg-[#E2D7C8] dark:bg-slate-700" />
                </div>

                {/* Google Sign-in */}
                <div className="mt-2 flex flex-col items-center gap-2">
                    {GOOGLE_CLIENT_ID ? (
                        <>
                            <GoogleLogin
                                onSuccess={handleGoogleSuccess}
                                onError={handleGoogleError}
                                useOneTap
                            />
                            {isGoogleSubmitting && (
                                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                    Connecting to Google…
                                </p>
                            )}
                        </>
                    ) : (
                        <p className="text-xs text-[#FC814A]">
                            Google Sign-In is not configured. Set
                            NEXT_PUBLIC_GOOGLE_CLIENT_ID.
                        </p>
                    )}
                </div>

                <div className="mt-4 text-center">
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                        Don&apos;t have an account?{" "}
                        <button
                            type="button"
                            onClick={() => router.push("/register")}
                            className="
                                font-medium
                                text-[#177E89] hover:text-[#FC814A]
                                dark:text-[#FFC857] dark:hover:text-[#FC814A]
                                underline underline-offset-2
                            "
                        >
                            Create one
                        </button>
                    </p>
                </div>
            </div>
        </div>
    );
}

export default function LoginPage() {
    return (
        <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID}>
            <LoginPageInner />
        </GoogleOAuthProvider>
    );
}
