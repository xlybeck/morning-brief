import { NextResponse } from 'next/server';
import { z } from 'zod';
import { discoverMarketTickers } from '@/lib/integrations/marketsDiscovery';

export const dynamic = 'force-dynamic';

const discoverTickerSchema = z.object({
  query: z
    .string()
    .trim()
    .min(2, 'Enter at least 2 characters to search')
    .max(80, 'Keep your search under 80 characters'),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = discoverTickerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Enter a ticker or theme to search.' },
        { status: 400 }
      );
    }

    const result = await discoverMarketTickers(parsed.data.query);
    return NextResponse.json(result);
  } catch {
    return NextResponse.json(
      { error: 'Unable to find tickers right now. Try a different search.' },
      { status: 502 }
    );
  }
}
