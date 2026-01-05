import { NextResponse } from "next/server";

export async function GET(req: Request) {
    const { searchParams } = new URL(req.url);
    const lat = searchParams.get("lat");
    const lon = searchParams.get("lon");
    const units = searchParams.get("units") ?? "imperial";

    if (!lat || !lon) {
        return NextResponse.json({ error: "lat and lon are required" }, { status: 400 });
    }

    const backend = process.env.BACKEND_URL; // Railway base URL
    if (!backend) {
        return NextResponse.json({ error: "BACKEND_URL is not set" }, { status: 500 });
    }

    const upstream = `${backend}/api/weather?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(
        lon
    )}&units=${encodeURIComponent(units)}`;

    const res = await fetch(upstream, { cache: "no-store" });
    const text = await res.text();

    return new NextResponse(text, {
        status: res.status,
        headers: { "Content-Type": res.headers.get("content-type") ?? "application/json" },
    });
}
