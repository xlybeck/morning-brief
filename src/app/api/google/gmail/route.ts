import { NextResponse } from 'next/server';
import { fetchPriorityGmail } from '@/lib/integrations/googleWorkspace';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const data = await fetchPriorityGmail();
    return NextResponse.json(data);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to load Gmail';
    return NextResponse.json({ status: 'error', threads: [], errorMessage: message }, { status: 502 });
  }
}
