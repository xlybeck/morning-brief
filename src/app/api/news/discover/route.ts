import { NextResponse } from 'next/server';
import { z } from 'zod';
import { discoverNewsSources } from '@/lib/integrations/newsDiscovery';

export const dynamic = 'force-dynamic';

const discoverSchema = z.object({
  query: z
    .string()
    .trim()
    .min(2, 'Enter at least 2 characters to search')
    .max(80, 'Keep your search under 80 characters'),
  placement: z
    .enum(['lead', 'finland', 'europe', 'japan', 'world'])
    .default('lead'),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = discoverSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Enter a topic to search.' },
        { status: 400 }
      );
    }

    const result = await discoverNewsSources(
      parsed.data.query,
      parsed.data.placement
    );
    return NextResponse.json(result);
  } catch {
    return NextResponse.json(
      { error: 'Unable to find sources right now. Try a different topic.' },
      { status: 502 }
    );
  }
}
