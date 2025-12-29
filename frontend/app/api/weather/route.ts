export const dynamic = "force-static";

export async function GET() {
    return new Response(
        JSON.stringify({
            ok: false,
            message: "Weather API disabled on GitHub Pages demo build.",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
    );
}
