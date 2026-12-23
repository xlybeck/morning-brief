import { NextResponse } from 'next/server';
import { fetchNewsBriefing } from '@/lib/integrations/news';
import { getEffectivePreferences } from '@/lib/preferences-server';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const forceRefresh = new URL(request.url).searchParams.get('refresh') === '1';
    const prefs = await getEffectivePreferences();
    const data = await fetchNewsBriefing(prefs, new Date(), { forceRefresh });
    return NextResponse.json(data, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to load news feeds';
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
