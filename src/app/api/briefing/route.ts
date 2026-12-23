import { NextResponse } from 'next/server';
import { getOrGenerateDailyBriefing } from '@/lib/integrations/dailyBriefing';
import { fetchMarketsBriefing } from '@/lib/integrations/markets';
import { fetchNewsBriefing } from '@/lib/integrations/news';
import { getEffectivePreferences } from '@/lib/preferences-server';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET() {
  try {
    const prefs = await getEffectivePreferences();
    const [news, markets] = await Promise.all([
      fetchNewsBriefing(prefs),
      fetchMarketsBriefing(prefs).catch(() => null),
    ]);
    const briefing = await getOrGenerateDailyBriefing(news, markets, prefs, {
      forceRefresh: false,
    });
    return NextResponse.json(briefing, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unable to load daily briefing';
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

export async function POST() {
  try {
    const prefs = await getEffectivePreferences();
    const [news, markets] = await Promise.all([
      fetchNewsBriefing(prefs, new Date(), { forceRefresh: true }),
      fetchMarketsBriefing(prefs).catch(() => null),
    ]);
    const briefing = await getOrGenerateDailyBriefing(news, markets, prefs, {
      forceRefresh: true,
    });
    return NextResponse.json(briefing, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unable to regenerate daily briefing';
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
