// frontend/components/project-weather-badge.tsx
"use client";

import { useEffect, useState } from "react";

type WeatherData = {
    temp: number;
    condition: string;
    description: string;
    icon?: string | null;
};

type Props = {
    lat?: number | null;
    lon?: number | null;
    className?: string;
};

export function ProjectWeatherBadge({ lat, lon, className }: Props) {
    const [weather, setWeather] = useState<WeatherData | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (lat == null || lon == null) return;

        let cancelled = false;

        async function fetchWeather() {
            try {
                setLoading(true);
                setError(null);

                const params = new URLSearchParams({
                    lat: String(lat),
                    lon: String(lon),
                    units: "imperial",
                });

                const res = await fetch(`/api/weather?${params.toString()}`);
                if (!res.ok) {
                    throw new Error(`Weather error: ${res.status}`);
                }

                const data = await res.json();
                if (!cancelled) {
                    setWeather({
                        temp: data.temp,
                        condition: data.condition,
                        description: data.description,
                        icon: data.icon,
                    });
                }
            } catch (err: any) {
                console.error("Weather fetch failed:", err);
                if (!cancelled) setError("Weather unavailable");
            } finally {
                if (!cancelled) setLoading(false);
            }
        }

        // initial fetch
        fetchWeather();

        // refresh every 10 minutes
        const intervalId = setInterval(fetchWeather, 10 * 60 * 1000);

        return () => {
            cancelled = true;
            clearInterval(intervalId);
        };
    }, [lat, lon]);

    if (lat == null || lon == null) return null;

    if (loading && !weather) {
        return (
            <span className={`text-xs text-teal-700 ${className ?? ""}`}>
                Loading…
            </span>
        );
    }

    if (error && !weather) {
        return (
            <span className={`text-xs text-Teal-700 ${className ?? ""}`}>
                {error}
            </span>
        );
    }

    if (!weather) return null;

    // You can swap in emojis later if you want: ☀️ 🌤 🌧 ❄️
    return (
        <div
            className={`flex items-center gap-1 text-xs text-teal-600 ${className ?? ""}`}
            title={weather.description}
        >
            <span className="font-medium">
                {Math.round(weather.temp)}°F – {weather.condition}
            </span>
        </div>
    );
}
