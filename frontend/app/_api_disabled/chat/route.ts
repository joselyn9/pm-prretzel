import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest) {
    try {
        const body = await req.json();
        const { message, history, projectId } = body;

        // Forward Authorization header (Bearer token) from the client to FastAPI
        const authorization = req.headers.get("authorization");

        const apiRes = await fetch("http://127.0.0.1:8000/chat", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                ...(authorization ? { Authorization: authorization } : {}),
            },
            body: JSON.stringify({
                message,
                history,
                projectId, // pass through to backend so LangGraph can be project-aware
            }),
        });

        if (!apiRes.ok) {
            const errorText = await apiRes.text().catch(() => null);

            return NextResponse.json(
                {
                    error: "Upstream AI error",
                    status: apiRes.status,
                    detail: errorText || null,
                },
                { status: apiRes.status }
            );
        }

        const data = await apiRes.json();
        return NextResponse.json(data);
    } catch (err: any) {
        return NextResponse.json(
            {
                error: "Failed to call AI backend",
                detail: err?.message ?? String(err),
            },
            { status: 500 }
        );
    }
}

