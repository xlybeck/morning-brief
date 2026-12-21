import { NextResponse } from 'next/server';
import { fetchTodayCalendar } from '@/lib/integrations/googleWorkspace';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const data = await fetchTodayCalendar();
    return NextResponse.json(data);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to load calendar';
    return NextResponse.json({ status: 'error', meetings: [], errorMessage: message }, { status: 502 });
  }
}
