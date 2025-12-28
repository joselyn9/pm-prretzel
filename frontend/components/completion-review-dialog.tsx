// frontend/app/components/completion-review-dialog.tsx
"use client";

import { useState } from "react";
import { X, CheckCircle, XCircle, Calendar, User } from "lucide-react";

interface CompletionReviewDialogProps {
    isOpen: boolean;
    onClose: () => void;
    onApprove: () => Promise<void>;
    onDecline: (reason: string) => Promise<void>;
    completion: {
        activity_name: string;
        member_name: string;
        submitted_actual_end_date: string;
        submitted_at: string;
    };
}

export default function CompletionReviewDialog({
    isOpen,
    onClose,
    onApprove,
    onDecline,
    completion,
}: CompletionReviewDialogProps) {
    const [action, setAction] = useState<"approve" | "decline" | null>(null);
    const [declineReason, setDeclineReason] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    if (!isOpen) return null;

    const handleApprove = async () => {
        setLoading(true);
        setError(null);

        try {
            await onApprove();
            onClose();
            // Reset state
            setAction(null);
        } catch (err: any) {
            setError(err.message || "Failed to approve completion");
        } finally {
            setLoading(false);
        }
    };

    const handleDecline = async () => {
        if (!declineReason.trim()) {
            setError("Please provide a reason for declining");
            return;
        }

        setLoading(true);
        setError(null);

        try {
            await onDecline(declineReason);
            onClose();
            // Reset state
            setAction(null);
            setDeclineReason("");
        } catch (err: any) {
            setError(err.message || "Failed to decline completion");
        } finally {
            setLoading(false);
        }
    };

    const handleCancel = () => {
        setAction(null);
        setDeclineReason("");
        setError(null);
        onClose();
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
            <div className="bg-white rounded-lg shadow-xl max-w-md w-full mx-4">
                <div className="flex items-center justify-between p-6 border-b border-gray-200">
                    <h2 className="text-xl font-semibold text-gray-900">
                        Review Completion
                    </h2>
                    <button
                        onClick={handleCancel}
                        className="text-gray-400 hover:text-gray-600"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                <div className="p-6 space-y-4">
                    {!action ? (
                        // Initial View - Completion Details
                        <>
                            <p className="text-sm text-gray-600">
                                A team member has submitted their completion for review.
                            </p>

                            <div className="bg-gray-50 rounded-lg p-4 space-y-3">
                                <div className="flex items-start gap-3">
                                    <User className="w-5 h-5 text-gray-400 mt-0.5" />
                                    <div className="flex-1">
                                        <p className="text-xs text-gray-500">Team Member</p>
                                        <p className="text-sm font-medium text-gray-900">
                                            {completion.member_name}
                                        </p>
                                    </div>
                                </div>

                                <div className="flex items-start gap-3">
                                    <Calendar className="w-5 h-5 text-gray-400 mt-0.5" />
                                    <div className="flex-1">
                                        <p className="text-xs text-gray-500">Activity</p>
                                        <p className="text-sm font-medium text-gray-900">
                                            {completion.activity_name}
                                        </p>
                                    </div>
                                </div>

                                <div className="flex items-start gap-3">
                                    <Calendar className="w-5 h-5 text-gray-400 mt-0.5" />
                                    <div className="flex-1">
                                        <p className="text-xs text-gray-500">
                                            Submitted End Date
                                        </p>
                                        <p className="text-sm font-medium text-gray-900">
                                            {new Date(
                                                completion.submitted_actual_end_date
                                            ).toLocaleDateString()}
                                        </p>
                                    </div>
                                </div>

                                <div className="flex items-start gap-3">
                                    <Calendar className="w-5 h-5 text-gray-400 mt-0.5" />
                                    <div className="flex-1">
                                        <p className="text-xs text-gray-500">Submitted At</p>
                                        <p className="text-sm font-medium text-gray-900">
                                            {new Date(
                                                completion.submitted_at
                                            ).toLocaleString()}
                                        </p>
                                    </div>
                                </div>
                            </div>

                            <div className="pt-4">
                                <p className="text-sm font-medium text-gray-900 mb-3">
                                    Do you want to approve or decline this completion?
                                </p>

                                <div className="flex gap-3">
                                    <button
                                        onClick={() => setAction("decline")}
                                        className="flex-1 flex items-center justify-center gap-2 px-4 py-3 border border-red-300 text-red-700 rounded-lg font-medium hover:bg-red-50"
                                    >
                                        <XCircle className="w-4 h-4" />
                                        Decline
                                    </button>
                                    <button
                                        onClick={() => setAction("approve")}
                                        className="flex-1 flex items-center justify-center gap-2 px-4 py-3 bg-green-600 text-white rounded-lg font-medium hover:bg-green-700"
                                    >
                                        <CheckCircle className="w-4 h-4" />
                                        Approve
                                    </button>
                                </div>
                            </div>
                        </>
                    ) : action === "approve" ? (
                        // Approve Confirmation
                        <>
                            <div className="bg-green-50 border border-green-200 rounded-lg p-4">
                                <div className="flex items-start gap-3">
                                    <CheckCircle className="w-5 h-5 text-green-600 mt-0.5" />
                                    <div>
                                        <p className="text-sm font-medium text-green-900">
                                            Approve Completion
                                        </p>
                                        <p className="text-sm text-green-800 mt-1">
                                            This will mark the activity as completed and you'll
                                            be able to rate the team member's work.
                                        </p>
                                    </div>
                                </div>
                            </div>

                            {error && (
                                <div className="p-3 bg-red-50 border border-red-200 rounded-md">
                                    <p className="text-sm text-red-800">{error}</p>
                                </div>
                            )}

                            <div className="flex gap-3 pt-4">
                                <button
                                    onClick={() => setAction(null)}
                                    disabled={loading}
                                    className="flex-1 px-4 py-2 border border-gray-300 rounded-lg text-gray-700 font-medium hover:bg-gray-50 disabled:opacity-50"
                                >
                                    Go Back
                                </button>
                                <button
                                    onClick={handleApprove}
                                    disabled={loading}
                                    className="flex-1 px-4 py-2 bg-green-600 text-white rounded-lg font-medium hover:bg-green-700 disabled:opacity-50"
                                >
                                    {loading ? "Approving..." : "Confirm Approval"}
                                </button>
                            </div>
                        </>
                    ) : (
                        // Decline with Reason
                        <>
                            <div className="bg-red-50 border border-red-200 rounded-lg p-4">
                                <div className="flex items-start gap-3">
                                    <XCircle className="w-5 h-5 text-red-600 mt-0.5" />
                                    <div>
                                        <p className="text-sm font-medium text-red-900">
                                            Decline Completion
                                        </p>
                                        <p className="text-sm text-red-800 mt-1">
                                            This will return the activity to "In Progress"
                                            status and notify the team member.
                                        </p>
                                    </div>
                                </div>
                            </div>

                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-2">
                                    Reason for Declining{" "}
                                    <span className="text-red-500">*</span>
                                </label>
                                <textarea
                                    value={declineReason}
                                    onChange={(e) => setDeclineReason(e.target.value)}
                                    placeholder="Explain why you're declining this completion..."
                                    rows={4}
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500 focus:border-red-500"
                                />
                                <p className="text-xs text-gray-500 mt-1">
                                    This message will be sent to the team member
                                </p>
                            </div>

                            {error && (
                                <div className="p-3 bg-red-50 border border-red-200 rounded-md">
                                    <p className="text-sm text-red-800">{error}</p>
                                </div>
                            )}

                            <div className="flex gap-3 pt-4">
                                <button
                                    onClick={() => setAction(null)}
                                    disabled={loading}
                                    className="flex-1 px-4 py-2 border border-gray-300 rounded-lg text-gray-700 font-medium hover:bg-gray-50 disabled:opacity-50"
                                >
                                    Go Back
                                </button>
                                <button
                                    onClick={handleDecline}
                                    disabled={loading || !declineReason.trim()}
                                    className="flex-1 px-4 py-2 bg-red-600 text-white rounded-lg font-medium hover:bg-red-700 disabled:opacity-50"
                                >
                                    {loading ? "Declining..." : "Confirm Decline"}
                                </button>
                            </div>
                        </>
                    )}
                </div>
            </div>
        </div>
    );
}