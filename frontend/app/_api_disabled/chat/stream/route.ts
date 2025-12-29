import { NextRequest } from "next/server";

export async function POST(req: NextRequest) {
    const body = await req.json();

    const upstream = await fetch("http://127.0.0.1:8000/chat/stream", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
    });

    if (!upstream.ok || !upstream.body) {
        const text = await upstream.text().catch(() => "");
        return new Response(
            text || "Upstream /chat/stream error",
            { status: upstream.status || 500 },
        );
    }

    const stream = new ReadableStream({
        start(controller) {
            const reader = upstream.body!.getReader();

            function push() {
                reader
                    .read()
                    .then(({ done, value }) => {
                        if (done) {
                            controller.close();
                            return;
                        }
                        controller.enqueue(value);
                        push();
                    })
                    .catch((err) => {
                        console.error("Error reading upstream stream:", err);
                        controller.error(err);
                    });
            }

            push();
        },
    });

    return new Response(stream, {
        headers: {
            "Content-Type": "text/plain; charset=utf-8",
        },
    });
}
