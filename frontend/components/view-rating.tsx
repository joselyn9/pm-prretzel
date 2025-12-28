// frontend/app/components/ViewRating.tsx
"use client";

import { Star, Trophy, Clock, Heart, Users, Briefcase } from "lucide-react";

interface ViewRatingProps {
    rating: {
        id: string;
        ontime_rating: number;
        respectful_rating: number;
        easy_to_work_with_rating: number;
        work_quality_rating: number;
        overall_score: number;
        review_text: string | null;
        created_at: string;
    };
    activityName: string;
}

const CATEGORY_CONFIG = [
    {
        key: "ontime_rating" as const,
        label: "On Time",
        icon: Clock,
        color: "blue",
    },
    {
        key: "respectful_rating" as const,
        label: "Respectful",
        icon: Heart,
        color: "pink",
    },
    {
        key: "easy_to_work_with_rating" as const,
        label: "Easy to Work With",
        icon: Users,
        color: "purple",
    },
    {
        key: "work_quality_rating" as const,
        label: "Work Quality",
        icon: Briefcase,
        color: "green",
    },
];

export default function ViewRating({ rating, activityName }: ViewRatingProps) {
    const getStars = (count: number) => {
        return Array.from({ length: 5 }, (_, i) => (
            <Star
                key={i}
                className={`w-4 h-4 ${i < count
                    ? "fill-yellow-400 text-yellow-400"
                    : "text-gray-300"
                    }`}
            />
        ));
    };

    const getColorClasses = (color: string) => {
        const colors = {
            blue: "bg-blue-50 text-blue-700 border-blue-200",
            pink: "bg-pink-50 text-pink-700 border-pink-200",
            purple: "bg-purple-50 text-purple-700 border-purple-200",
            green: "bg-green-50 text-green-700 border-green-200",
        };
        return colors[color as keyof typeof colors] || colors.blue;
    };

    return (
        <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
            {/* Header */}
            <div className="bg-gradient-to-r from-blue-600 to-blue-700 p-6 text-white">
                <div className="flex items-center gap-3 mb-2">
                    <div className="w-12 h-12 rounded-full bg-white/20 flex items-center justify-center">
                        <Trophy className="w-6 h-6" />
                    </div>
                    <div>
                        <h3 className="text-xl font-semibold">Your Performance Rating</h3>
                        <p className="text-sm text-blue-100">For: {activityName}</p>
                    </div>
                </div>

                {/* Overall Score */}
                <div className="mt-6 flex items-end gap-3">
                    <div className="text-6xl font-bold">{rating.overall_score}</div>
                    <div className="pb-2">
                        <div className="flex gap-1">{getStars(Math.round(rating.overall_score))}</div>
                        <p className="text-xs text-blue-100 mt-1">Overall Score</p>
                    </div>
                </div>
            </div>

            {/* Category Breakdown */}
            <div className="p-6 space-y-3">
                <h4 className="text-sm font-semibold text-gray-700 mb-4">
                    Category Breakdown
                </h4>

                {CATEGORY_CONFIG.map((category) => {
                    const Icon = category.icon;
                    const value = rating[category.key];

                    return (
                        <div
                            key={category.key}
                            className={`flex items-center justify-between p-3 rounded-lg border ${getColorClasses(
                                category.color
                            )}`}
                        >
                            <div className="flex items-center gap-3">
                                <div className="w-8 h-8 rounded-full bg-white flex items-center justify-center">
                                    <Icon className="w-4 h-4" />
                                </div>
                                <span className="text-sm font-medium">
                                    {category.label}
                                </span>
                            </div>
                            <div className="flex items-center gap-3">
                                <span className="text-lg font-bold">{value}</span>
                                <div className="flex gap-0.5">{getStars(value)}</div>
                            </div>
                        </div>
                    );
                })}
            </div>

            {/* Review Text */}
            {rating.review_text && (
                <div className="px-6 pb-6">
                    <h4 className="text-sm font-semibold text-gray-700 mb-2">
                        Written Review
                    </h4>
                    <div className="bg-gray-50 rounded-lg p-4 border border-gray-200">
                        <p className="text-sm text-gray-700 leading-relaxed">
                            {rating.review_text}
                        </p>
                    </div>
                </div>
            )}

            {/* Footer */}
            <div className="px-6 py-4 bg-gray-50 border-t border-gray-200">
                <p className="text-xs text-gray-500">
                    Rated on {new Date(rating.created_at).toLocaleDateString()}
                </p>
            </div>
        </div>
    );
}