import { NextResponse } from 'next/server';
import { fetchPriorityGmail } from '@/lib/integrations/googleWorkspace';
import { getEffectivePreferences } from '@/lib/preferences-server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const prefs = await getEffectivePreferences();
    const data = await fetchPriorityGmail(prefs.timezone);
    return NextResponse.json(data);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to load Gmail';
    return NextResponse.json({ status: 'error', threads: [], errorMessage: message }, { status: 502 });
  }
}
