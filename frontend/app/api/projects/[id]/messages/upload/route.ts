// app/api/projects/[id]/messages/upload/route.ts
import { NextRequest, NextResponse } from 'next/server';

export async function POST(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }  // ← Changed to Promise
) {
    try {
        const { id } = await params;  // ← Added await

        const authHeader = request.headers.get('Authorization');
        if (!authHeader) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const formData = await request.formData();

        const backendUrl = process.env.NEXT_PUBLIC_BACKEND_BASE_URL || 'http://127.0.0.1:8000';
        const response = await fetch(
            `${backendUrl}/api/projects/${id}/messages/upload`,
            {
                method: 'POST',
                headers: {
                    'Authorization': authHeader,
                },
                body: formData,
            }
        );

        if (!response.ok) {
            const errorText = await response.text();
            console.error('[upload] Backend error:', errorText);
            return NextResponse.json(
                { error: 'Upload failed', details: errorText },
                { status: response.status }
            );
        }

        const data = await response.json();
        return NextResponse.json(data);

    } catch (error: any) {
        console.error('[upload] Error:', error);
        return NextResponse.json(
            { error: 'Upload failed', message: error.message },
            { status: 500 }
        );
    }
}