import { NextResponse } from 'next/server';
import { fetchWeatherBriefing } from '@/lib/integrations/weather';
import { getEffectivePreferences } from '@/lib/preferences-server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const prefs = await getEffectivePreferences();
    const data = await fetchWeatherBriefing(prefs);
    return NextResponse.json(data);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to load weather';
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
