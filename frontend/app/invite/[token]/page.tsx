"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
    fetchInviteInfo,
    acceptInvite,
    InviteInfo,
    InviteAcceptPayload,
} from "../../lib/apiClient";

export default function InvitePage() {
    const params = useParams();
    const router = useRouter();
    const token = params?.token as string;

    const [info, setInfo] = useState<InviteInfo | null>(null);
    const [loading, setLoading] = useState(true);
    const [accepting, setAccepting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [message, setMessage] = useState<string | null>(null);

    const [email, setEmail] = useState("");
    const [phoneNumber, setPhoneNumber] = useState("");
    const [fullName, setFullName] = useState("");
    const [companyName, setCompanyName] = useState("");
    const [password, setPassword] = useState("");

    useEffect(() => {
        if (!token) return;

        const load = async () => {
            try {
                const data = await fetchInviteInfo(token);
                setInfo(data);
            } catch (err: any) {
                setError(err.message || "Failed to load invite.");
            } finally {
                setLoading(false);
            }
        };

        load();
    }, [token]);

    const handleAccept = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);
        setMessage(null);
        setAccepting(true);

        try {
            const payload: InviteAcceptPayload = {
                email: email || undefined,
                phone_number: phoneNumber || undefined,
                password: password || undefined,
                full_name: fullName || undefined,
                company_name: companyName || undefined,
            };

            const resp = await acceptInvite(token, payload);
            setMessage(resp.message);
        } catch (err: any) {
            setError(err.message || "Failed to accept invite.");
        } finally {
            setAccepting(false);
        }
    };

    const handleGoToLogin = () => {
        router.push("/login");
    };

    // ---------- LOADING STATE ----------
    if (loading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-gradient-to-b from-[#141B41] via-slate-950 to-black text-slate-50">
                <p className="text-sm text-slate-300">Loading invite…</p>
            </div>
        );
    }

    // ---------- ERROR / MISSING INVITE ----------
    if (error || !info) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-gradient-to-b from-[#141B41] via-slate-950 to-black text-slate-50 px-4">
                <div className="w-full max-w-md rounded-3xl border border-slate-800 bg-slate-950/90 p-6 shadow-xl text-center">
                    <p className="text-sm text-rose-300 mb-4">
                        {error || "This invite could not be found or is no longer valid."}
                    </p>
                    <button
                        onClick={handleGoToLogin}
                        className="inline-flex items-center justify-center text-xs px-4 py-2 rounded-2xl border border-slate-700 bg-slate-900/80 text-slate-100 hover:bg-slate-800 transition-colors"
                    >
                        Go to login
                    </button>
                </div>
            </div>
        );
    }

    // ---------- SUCCESS STATE ----------
    if (message) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-gradient-to-b from-[#141B41] via-slate-950 to-black text-slate-50 px-4">
                <div className="w-full max-w-md bg-slate-950/90 border border-slate-800 rounded-3xl p-6 shadow-xl text-center">
                    <p className="text-[10px] uppercase tracking-[0.25em] text-slate-500 mb-1">
                        Project Pretzel
                    </p>
                    <h1 className="text-lg font-semibold mb-2">
                        You&apos;re in for{" "}
                        <span className="text-[#FFC857]">{info.project_name}</span>
                    </h1>
                    <p className="text-sm text-slate-300 mb-5">{message}</p>
                    <button
                        onClick={handleGoToLogin}
                        className="inline-flex items-center justify-center text-xs px-4 py-2 rounded-2xl bg-[#177E89] text-slate-950 font-semibold hover:bg-[#1d96a4] transition-colors"
                    >
                        Continue to login
                    </button>
                </div>
            </div>
        );
    }

    // ---------- MAIN INVITE FORM ----------
    return (
        <div className="min-h-screen flex items-center justify-center bg-gradient-to-b from-[#141B41] via-slate-950 to-black text-slate-50 px-4">
            <div className="w-full max-w-md bg-slate-950/90 border border-slate-800 rounded-3xl p-6 shadow-xl">
                <div className="mb-4">
                    <p className="text-[10px] uppercase tracking-[0.25em] text-slate-500 mb-1">
                        Project Invite
                    </p>
                    <h1 className="text-lg font-semibold mb-1">
                        Join{" "}
                        <span className="text-[#FFC857]">
                            {info.project_name}
                        </span>
                    </h1>
                    <p className="text-xs text-slate-400">
                        You&apos;ve been invited to collaborate on this project. Accepting
                        will create your account (if needed) and notify the Project Manager.
                    </p>
                </div>

                {error && (
                    <div className="mb-3 rounded-xl border border-rose-500/60 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                        {error}
                    </div>
                )}

                <form onSubmit={handleAccept} className="space-y-3">
                    <div>
                        <label className="block text-xs mb-1 text-slate-300">
                            Full name
                        </label>
                        <input
                            type="text"
                            value={fullName}
                            onChange={(e) => setFullName(e.target.value)}
                            className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-50 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#177E89]/70"
                            placeholder="Your name"
                        />
                    </div>

                    <div>
                        <label className="block text-xs mb-1 text-slate-300">
                            Email
                        </label>
                        <input
                            type="email"
                            value={email || info.invitee_email || ""}
                            onChange={(e) => setEmail(e.target.value)}
                            className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-50 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#177E89]/70"
                            placeholder={info.invitee_email || "you@example.com"}
                        />
                    </div>

                    <div>
                        <label className="block text-xs mb-1 text-slate-300">
                            Phone number
                        </label>
                        <input
                            type="tel"
                            value={phoneNumber || info.invitee_phone || ""}
                            onChange={(e) => setPhoneNumber(e.target.value)}
                            className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-50 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#177E89]/70"
                            placeholder={info.invitee_phone || "+14045551234"}
                        />
                    </div>

                    <div>
                        <label className="block text-xs mb-1 text-slate-300">
                            Company (optional)
                        </label>
                        <input
                            type="text"
                            value={companyName}
                            onChange={(e) => setCompanyName(e.target.value)}
                            className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-50 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#177E89]/70"
                            placeholder="Your company"
                        />
                    </div>

                    <div>
                        <label className="block text-xs mb-1 text-slate-300">
                            Password
                        </label>
                        <input
                            type="password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-50 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#177E89]/70"
                            placeholder="Set a password"
                            required
                        />
                    </div>

                    <button
                        type="submit"
                        disabled={accepting}
                        className="w-full mt-3 rounded-2xl bg-[#177E89] text-slate-950 font-semibold py-2 text-sm hover:bg-[#1d96a4] transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                        {accepting ? "Accepting invite…" : "Accept invite"}
                    </button>

                    <p className="mt-2 text-[10px] text-slate-500 text-center">
                        By joining, you agree to follow this project&apos;s site and
                        communication guidelines.
                    </p>
                </form>
            </div>
        </div>
    );
}
