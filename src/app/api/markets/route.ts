import { NextResponse } from 'next/server';
import { fetchMarketsBriefing } from '@/lib/integrations/markets';
import { getEffectivePreferences } from '@/lib/preferences-server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const prefs = await getEffectivePreferences();
    const data = await fetchMarketsBriefing(prefs);
    return NextResponse.json(data);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to load markets';
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
