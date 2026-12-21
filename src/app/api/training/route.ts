import { NextResponse } from 'next/server';
import { fetchTrainingBriefing } from '@/lib/integrations/training';
import { getEffectivePreferences } from '@/lib/preferences-server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const prefs = await getEffectivePreferences();
    const data = await fetchTrainingBriefing(prefs);
    return NextResponse.json(data);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to load training';
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
