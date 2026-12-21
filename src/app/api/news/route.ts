import { NextResponse } from 'next/server';
import { fetchNewsBriefing } from '@/lib/integrations/news';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const data = await fetchNewsBriefing();
    return NextResponse.json(data);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to load news feeds';
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
