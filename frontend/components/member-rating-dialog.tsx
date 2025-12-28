// frontend/app/components/member-rating-dialog.tsx
"use client";

import { useState } from "react";
import { X, Star, Send } from "lucide-react";

interface MemberRatingDialogProps {
    isOpen: boolean;
    onClose: () => void;
    onSubmit: (rating: RatingData) => Promise<void>;
    memberName: string;
    activityName: string;
}

interface RatingData {
    ontime_rating: number;
    respectful_rating: number;
    easy_to_work_with_rating: number;
    work_quality_rating: number;
    review_text: string;
}

interface RatingCategory {
    key: keyof Omit<RatingData, "review_text">;
    label: string;
    description: string;
}

const RATING_CATEGORIES: RatingCategory[] = [
    {
        key: "ontime_rating",
        label: "On Time",
        description: "Arrived on time and met deadlines",
    },
    {
        key: "respectful_rating",
        label: "Respectful",
        description: "Showed respect to team and clients",
    },
    {
        key: "easy_to_work_with_rating",
        label: "Easy to Work With",
        description: "Collaborative and communicative",
    },
    {
        key: "work_quality_rating",
        label: "Work Quality",
        description: "Quality of work delivered",
    },
];

export default function MemberRatingDialog({
    isOpen,
    onClose,
    onSubmit,
    memberName,
    activityName,
}: MemberRatingDialogProps) {
    const [ratings, setRatings] = useState<Omit<RatingData, "review_text">>({
        ontime_rating: 0,
        respectful_rating: 0,
        easy_to_work_with_rating: 0,
        work_quality_rating: 0,
    });
    const [reviewText, setReviewText] = useState("");
    const [hoveredRating, setHoveredRating] = useState<{
        category: string;
        value: number;
    } | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    if (!isOpen) return null;

    const handleRatingChange = (
        category: keyof Omit<RatingData, "review_text">,
        value: number
    ) => {
        setRatings((prev) => ({ ...prev, [category]: value }));
    };

    const handleSubmit = async () => {
        // Validate all ratings are set
        const allRated = Object.values(ratings).every((r) => r > 0);
        if (!allRated) {
            setError("Please rate all categories");
            return;
        }

        setLoading(true);
        setError(null);

        try {
            await onSubmit({ ...ratings, review_text: reviewText });
            // Reset form
            setRatings({
                ontime_rating: 0,
                respectful_rating: 0,
                easy_to_work_with_rating: 0,
                work_quality_rating: 0,
            });
            setReviewText("");
            onClose();
        } catch (err: any) {
            setError(err.message || "Failed to submit rating");
        } finally {
            setLoading(false);
        }
    };

    const handleCancel = () => {
        setRatings({
            ontime_rating: 0,
            respectful_rating: 0,
            easy_to_work_with_rating: 0,
            work_quality_rating: 0,
        });
        setReviewText("");
        setError(null);
        onClose();
    };

    // Calculate average rating
    const averageRating =
        Object.values(ratings).every((r) => r > 0)
            ? (Object.values(ratings).reduce((a, b) => a + b, 0) / 4).toFixed(2)
            : null;

    const StarRating = ({
        category,
        value,
        onChange,
    }: {
        category: keyof Omit<RatingData, "review_text">;
        value: number;
        onChange: (value: number) => void;
    }) => {
        return (
            <div className="flex gap-1">
                {[1, 2, 3, 4, 5].map((star) => {
                    const isHovered =
                        hoveredRating?.category === category &&
                        star <= hoveredRating.value;
                    const isSelected = star <= value;
                    const isActive = isHovered || isSelected;

                    return (
                        <button
                            key={star}
                            type="button"
                            onClick={() => onChange(star)}
                            onMouseEnter={() =>
                                setHoveredRating({ category, value: star })
                            }
                            onMouseLeave={() => setHoveredRating(null)}
                            className="transition-transform hover:scale-110 focus:outline-none"
                        >
                            <Star
                                className={`w-6 h-6 ${isActive
                                        ? "fill-yellow-400 text-yellow-400"
                                        : "text-gray-300"
                                    }`}
                            />
                        </button>
                    );
                })}
            </div>
        );
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
            <div className="bg-white rounded-lg shadow-xl max-w-lg w-full mx-4 max-h-[90vh] overflow-y-auto">
                <div className="sticky top-0 bg-white flex items-center justify-between p-6 border-b border-gray-200">
                    <h2 className="text-xl font-semibold text-gray-900">
                        Rate Team Member
                    </h2>
                    <button
                        onClick={handleCancel}
                        className="text-gray-400 hover:text-gray-600"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                <div className="p-6 space-y-6">
                    {/* Member & Activity Info */}
                    <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                        <p className="text-sm text-blue-900">
                            <span className="font-semibold">{memberName}</span> completed{" "}
                            <span className="font-semibold">{activityName}</span>
                        </p>
                    </div>

                    {/* Rating Categories */}
                    <div className="space-y-5">
                        {RATING_CATEGORIES.map((category) => (
                            <div key={category.key} className="space-y-2">
                                <div className="flex items-start justify-between">
                                    <div>
                                        <p className="text-sm font-medium text-gray-900">
                                            {category.label}
                                        </p>
                                        <p className="text-xs text-gray-500">
                                            {category.description}
                                        </p>
                                    </div>
                                    <StarRating
                                        category={category.key}
                                        value={ratings[category.key]}
                                        onChange={(value) =>
                                            handleRatingChange(category.key, value)
                                        }
                                    />
                                </div>
                                {ratings[category.key] > 0 && (
                                    <p className="text-xs text-gray-600 text-right">
                                        {ratings[category.key]} out of 5
                                    </p>
                                )}
                            </div>
                        ))}
                    </div>

                    {/* Overall Score Preview */}
                    {averageRating && (
                        <div className="bg-green-50 border border-green-200 rounded-lg p-4">
                            <div className="flex items-center justify-between">
                                <span className="text-sm font-medium text-green-900">
                                    Overall Score
                                </span>
                                <span className="text-2xl font-bold text-green-700">
                                    {averageRating}
                                </span>
                            </div>
                        </div>
                    )}

                    {/* Review Text */}
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                            Written Review
                        </label>
                        <textarea
                            value={reviewText}
                            onChange={(e) => setReviewText(e.target.value)}
                            placeholder="Share your thoughts about working with this team member..."
                            rows={4}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                        />
                        <p className="text-xs text-gray-500 mt-1">
                            This review will be shared with the team member
                        </p>
                    </div>

                    {error && (
                        <div className="p-3 bg-red-50 border border-red-200 rounded-md">
                            <p className="text-sm text-red-800">{error}</p>
                        </div>
                    )}
                </div>

                <div className="sticky bottom-0 bg-white flex gap-3 p-6 border-t border-gray-200">
                    <button
                        onClick={handleCancel}
                        disabled={loading}
                        className="flex-1 px-4 py-2 border border-gray-300 rounded-lg text-gray-700 font-medium hover:bg-gray-50 disabled:opacity-50"
                    >
                        Cancel
                    </button>
                    <button
                        onClick={handleSubmit}
                        disabled={loading || !averageRating}
                        className="flex-1 flex items-center justify-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 disabled:opacity-50"
                    >
                        <Send className="w-4 h-4" />
                        {loading ? "Submitting..." : "Submit Rating"}
                    </button>
                </div>
            </div>
        </div>
    );
}