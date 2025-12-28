// app/api/projects/[id]/messages/with-attachments/route.ts
import { NextRequest, NextResponse } from 'next/server';

export async function POST(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }  // ← Changed to Promise
) {
    try {
        const { id } = await params;  // ← Added await

        const authHeader = request.headers.get('Authorization');

        // ⭐ ADD THIS DEBUG:
        console.log('🔑 API Route received:');
        console.log('  - Project ID:', id);
        console.log('  - Auth header exists?', !!authHeader);
        console.log('  - Auth header value:', authHeader?.substring(0, 30) + '...');
        if (!authHeader) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const body = await request.json();

        const backendUrl = process.env.NEXT_PUBLIC_BACKEND_BASE_URL || 'http://127.0.0.1:8000';
        const response = await fetch(
            `${backendUrl}/api/projects/${id}/messages/with-attachments`,
            {
                method: 'POST',
                headers: {
                    'Authorization': authHeader,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(body),
            }
        );

        if (!response.ok) {
            const errorText = await response.text();
            console.error('[with-attachments] Backend error:', errorText);
            return NextResponse.json(
                { error: 'Failed to send message', details: errorText },
                { status: response.status }
            );
        }

        const data = await response.json();
        return NextResponse.json(data);

    } catch (error: any) {
        console.error('[with-attachments] Error:', error);
        return NextResponse.json(
            { error: 'Failed to send message', message: error.message },
            { status: 500 }
        );
    }
}