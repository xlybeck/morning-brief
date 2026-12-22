import { NextResponse } from 'next/server';
import { fetchTodayCalendar } from '@/lib/integrations/googleWorkspace';
import { getEffectivePreferences } from '@/lib/preferences-server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const prefs = await getEffectivePreferences();
    const data = await fetchTodayCalendar(new Date(), prefs.timezone);
    return NextResponse.json(data);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to load calendar';
    return NextResponse.json({ status: 'error', meetings: [], errorMessage: message }, { status: 502 });
  }
}
