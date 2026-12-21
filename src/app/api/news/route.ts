import { NextResponse } from 'next/server';
import { fetchNewsBriefing } from '@/lib/integrations/news';
import { getEffectivePreferences } from '@/lib/preferences-server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const prefs = await getEffectivePreferences();
    const data = await fetchNewsBriefing(prefs);
    return NextResponse.json(data);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to load news feeds';
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
