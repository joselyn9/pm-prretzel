export const dynamic = "force-static";

function resp() {
    return new Response("Streaming disabled on GitHub Pages demo build.", {
        status: 200,
        headers: { "Content-Type": "text/plain" },
    });
}

export async function GET() {
    return resp();
}

export async function POST() {
    return resp();
}
