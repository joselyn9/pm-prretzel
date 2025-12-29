// app/api/weather/route.ts
import { NextRequest, NextResponse } from "next/server";

const BACKEND_BASE_URL =
    process.env.NEXT_PUBLIC_BACKEND_BASE_URL || "http://127.0.0.1:8000";

export async function GET(req: NextRequest) {
    const { searchParams } = new URL(req.url);

    const lat = searchParams.get("lat");
    const lon = searchParams.get("lon");
    const units = searchParams.get("units") || "imperial";

    if (!lat || !lon) {
        return NextResponse.json(
            { error: "lat and lon are required" },
            { status: 400 }
        );
    }

    const backendUrl = `${BACKEND_BASE_URL}/api/weather?lat=${encodeURIComponent(
        lat
    )}&lon=${encodeURIComponent(lon)}&units=${encodeURIComponent(units)}`;

    console.log("[Weather proxy] ->", backendUrl);

    try {
        const res = await fetch(backendUrl, {
            method: "GET",
            headers: { "Content-Type": "application/json" },
            // Add timeout to prevent hanging
            signal: AbortSignal.timeout(10000), // 10 second timeout
        });

        if (!res.ok) {
            const text = await res.text();
            console.error("[Weather proxy] backend error:", res.status, text);
            return NextResponse.json(
                { error: "Backend weather error", details: text, status: res.status },
                { status: res.status }
            );
        }

        const data = await res.json();

        // Add caching header
        return NextResponse.json(data, {
            status: 200,
            headers: {
                'Cache-Control': 'public, s-maxage=600', // Cache for 10 minutes
            },
        });
    } catch (err: any) {
        console.error("[Weather proxy] fetch failed:", err);

        // Better error messages
        if (err.name === 'AbortError') {
            return NextResponse.json(
                { error: "Weather service timeout" },
                { status: 504 }
            );
        }

        if (err.cause?.code === 'ECONNREFUSED') {
            return NextResponse.json(
                {
                    error: "Cannot connect to backend",
                    hint: "Is the backend running? Start with: uvicorn app.main:app --reload --port 8000"
                },
                { status: 503 }
            );
        }

        return NextResponse.json(
            { error: "Failed to reach backend weather", message: err.message },
            { status: 502 }
        );
    }
}