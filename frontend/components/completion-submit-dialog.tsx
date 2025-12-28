// frontend/app/components/completion-submit-dialog.tsx
"use client";

import { useState } from "react";
import { X, AlertTriangle, Calendar } from "lucide-react";

interface CompletionSubmitDialogProps {
    isOpen: boolean;
    onClose: () => void;
    onSubmit: (endDate: string) => Promise<void>;
    activityName: string;
    scheduledEndDate: string | null;
}

export default function CompletionSubmitDialog({
    isOpen,
    onClose,
    onSubmit,
    activityName,
    scheduledEndDate,
}: CompletionSubmitDialogProps) {
    const [endDate, setEndDate] = useState(
        scheduledEndDate || new Date().toISOString().split("T")[0]
    );
    const [showWarning, setShowWarning] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    if (!isOpen) return null;

    const handleContinue = () => {
        setShowWarning(true);
    };

    const handleCancel = () => {
        setShowWarning(false);
        setEndDate(scheduledEndDate || new Date().toISOString().split("T")[0]);
        setError(null);
        onClose();
    };

    const handleSubmit = async () => {
        setLoading(true);
        setError(null);

        try {
            await onSubmit(endDate);
            setShowWarning(false);
            onClose();
        } catch (err: any) {
            setError(err.message || "Failed to submit completion");
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
            <div className="bg-white rounded-lg shadow-xl max-w-md w-full mx-4">
                {!showWarning ? (
                    // Step 1: Date Selection
                    <>
                        <div className="flex items-center justify-between p-6 border-b border-gray-200">
                            <h2 className="text-xl font-semibold text-gray-900">
                                Submit Completion
                            </h2>
                            <button
                                onClick={handleCancel}
                                className="text-gray-400 hover:text-gray-600"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <div className="p-6 space-y-4">
                            <div>
                                <p className="text-sm text-gray-600 mb-4">
                                    You're about to submit your completion for:
                                </p>
                                <p className="text-base font-semibold text-gray-900 mb-6">
                                    {activityName}
                                </p>

                                <label className="block text-sm font-medium text-gray-700 mb-2">
                                    Actual End Date
                                </label>
                                <div className="relative">
                                    <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                                    <input
                                        type="date"
                                        value={endDate}
                                        onChange={(e) => setEndDate(e.target.value)}
                                        max={new Date().toISOString().split("T")[0]}
                                        className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                                    />
                                </div>
                                <p className="text-xs text-gray-500 mt-2">
                                    Select the date you completed your work on this activity
                                </p>
                            </div>

                            {error && (
                                <div className="p-3 bg-red-50 border border-red-200 rounded-md">
                                    <p className="text-sm text-red-800">{error}</p>
                                </div>
                            )}
                        </div>

                        <div className="flex gap-3 p-6 border-t border-gray-200">
                            <button
                                onClick={handleCancel}
                                className="flex-1 px-4 py-2 border border-gray-300 rounded-lg text-gray-700 font-medium hover:bg-gray-50"
                            >
                                Cancel
                            </button>
                            <button
                                onClick={handleContinue}
                                disabled={!endDate}
                                className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                Continue
                            </button>
                        </div>
                    </>
                ) : (
                    // Step 2: Warning & Confirmation
                    <>
                        <div className="flex items-center justify-between p-6 border-b border-gray-200">
                            <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-full bg-amber-100 flex items-center justify-center">
                                    <AlertTriangle className="w-5 h-5 text-amber-600" />
                                </div>
                                <h2 className="text-xl font-semibold text-gray-900">
                                    Confirm Submission
                                </h2>
                            </div>
                            <button
                                onClick={handleCancel}
                                className="text-gray-400 hover:text-gray-600"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <div className="p-6 space-y-4">
                            <div className="bg-amber-50 border border-amber-200 rounded-lg p-4">
                                <p className="text-sm font-medium text-amber-900 mb-2">
                                    ⚠️ Important Notice
                                </p>
                                <p className="text-sm text-amber-800">
                                    Only add your End Date when you are{" "}
                                    <strong>completely finished</strong> with your work on this
                                    activity. Once submitted, your completion will be sent to the
                                    project owner for review.
                                </p>
                            </div>

                            <div className="space-y-2">
                                <div className="flex justify-between text-sm">
                                    <span className="text-gray-600">Activity:</span>
                                    <span className="font-medium text-gray-900">
                                        {activityName}
                                    </span>
                                </div>
                                <div className="flex justify-between text-sm">
                                    <span className="text-gray-600">End Date:</span>
                                    <span className="font-medium text-gray-900">
                                        {new Date(endDate).toLocaleDateString()}
                                    </span>
                                </div>
                            </div>

                            {error && (
                                <div className="p-3 bg-red-50 border border-red-200 rounded-md">
                                    <p className="text-sm text-red-800">{error}</p>
                                </div>
                            )}
                        </div>

                        <div className="flex gap-3 p-6 border-t border-gray-200">
                            <button
                                onClick={() => setShowWarning(false)}
                                disabled={loading}
                                className="flex-1 px-4 py-2 border border-gray-300 rounded-lg text-gray-700 font-medium hover:bg-gray-50 disabled:opacity-50"
                            >
                                Go Back
                            </button>
                            <button
                                onClick={handleSubmit}
                                disabled={loading}
                                className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 disabled:opacity-50"
                            >
                                {loading ? "Submitting..." : "Submit Completion"}
                            </button>
                        </div>
                    </>
                )}
            </div>
        </div>
    );
}