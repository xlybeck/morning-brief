import { NextResponse } from 'next/server';
import { fetchWorkspaceBriefing } from '@/lib/integrations/googleWorkspace';
import { getEffectivePreferences } from '@/lib/preferences-server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const prefs = await getEffectivePreferences();
    const data = await fetchWorkspaceBriefing({ timezone: prefs.timezone });
    return NextResponse.json(data);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unable to load schedule and mail';
    return NextResponse.json(
      {
        calendar: { status: 'error', meetings: [], errorMessage: message },
        gmail: { status: 'error', threads: [], errorMessage: message },
        health: 'disconnected',
      },
      { status: 502 }
    );
  }
}
