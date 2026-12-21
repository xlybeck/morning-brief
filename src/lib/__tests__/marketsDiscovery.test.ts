import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import {
  discoverMarketTickers,
  shortenInstrumentName,
} from '@/lib/integrations/marketsDiscovery';

const originalFetch = global.fetch;
const originalGeminiKey = process.env.GEMINI_API_KEY;

afterEach(() => {
  global.fetch = originalFetch;
  if (originalGeminiKey === undefined) {
    delete process.env.GEMINI_API_KEY;
  } else {
    process.env.GEMINI_API_KEY = originalGeminiKey;
  }
});

describe('marketsDiscovery', () => {
  it('shortens verbose UCITS ETF fund names cleanly under 38 characters', () => {
    expect(
      shortenInstrumentName('iShares Core MSCI World UCITS ETF USD (Acc)')
    ).toBe('iShares Core MSCI World ETF (Acc)');
    expect(
      shortenInstrumentName('Vanguard FTSE All-World UCITS ETF USD Accumulation')
    ).toBe('Vanguard FTSE All-World ETF (Acc)');
    expect(
      shortenInstrumentName('iShares STOXX Europe 600 UCITS ETF (DE) EUR (Dist)')
    ).toBe('iShares STOXX Europe 600 ETF (Dist)');
    expect(
      shortenInstrumentName(
        'Very Long European Equity Growth Screened Opportunity UCITS ETF USD (Acc)'
      ).length
    ).toBeLessThanOrEqual(38);
  });

  it('discovers and live-verifies European STOXX ETFs and indices', async () => {
    delete process.env.GEMINI_API_KEY;

    global.fetch = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('quote.cnbc.com')) {
        return new Response(
          JSON.stringify({
            FormattedQuoteResult: {
              FormattedQuote: [
                {
                  symbol: 'EXSA-DE',
                  code: '0',
                  last: '64.16',
                  change_pct: '+0.74%',
                  currencyCode: 'EUR',
                },
                {
                  symbol: 'EUN1-DE',
                  code: '0',
                  last: '58.40',
                  change_pct: '+0.52%',
                  currencyCode: 'EUR',
                },
                {
                  symbol: '.STOXX',
                  code: '0',
                  last: '645.66',
                  change_pct: '+0.30%',
                  currencyCode: 'EUR',
                },
              ],
            },
          }),
          { status: 200 }
        );
      }
      if (url.includes('symlookup.cnbc.com')) {
        return new Response(JSON.stringify([{ TotalMatchAvailable: '0' }]), {
          status: 200,
        });
      }
      return new Response(JSON.stringify({ quotes: [] }), { status: 200 });
    }) as typeof fetch;

    const result = await discoverMarketTickers('stoxx');
    expect(result.usedAi).toBe(false);
    expect(result.tickers.map((t) => t.symbol)).toEqual([
      'EXSA.DE',
      'EUN1.DE',
      'STOXX600',
    ]);
    expect(result.tickers[0].formattedPrice).toBe('€64.16');
    expect(result.tickers[0].isPositive).toBe(true);
    expect(result.tickers[0].instrumentType).toBe('ETF');
  });
});
