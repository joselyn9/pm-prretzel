export const dynamic = "force-static";

export async function POST() {
    return new Response(
        JSON.stringify({
            reply:
                "Chat API is disabled on GitHub Pages. This is a static demo build.",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
    );
}
