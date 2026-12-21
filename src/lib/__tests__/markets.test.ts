import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { toCnbcSymbol } from '@/lib/integrations/markets';

describe('toCnbcSymbol', () => {
  it('maps major indices, Nordic, Japanese, FX, crypto, and US tickers accurately', () => {
    const mk = (symbol: string, yahooSymbol: string, exchange = 'MKT') => ({
      symbol,
      yahooSymbol,
      name: symbol,
      exchange,
      enabled: true,
    });

    expect(toCnbcSymbol(mk('OMXH25', '^OMXH25', 'HEL'))).toBe('.OMXH25');
    expect(toCnbcSymbol(mk('STOXX600', '^STOXX', 'EU'))).toBe('.STOXX');
    expect(toCnbcSymbol(mk('N225', '^N225', 'TYO'))).toBe('.N225');
    expect(toCnbcSymbol(mk('SPX', '^GSPC', 'US'))).toBe('.SPX');
    expect(toCnbcSymbol(mk('NOKIA.HE', 'NOKIA.HE', 'EUR'))).toBe('NOKIA-FI');
    expect(toCnbcSymbol(mk('NDA-FI.HE', 'NDA-FI.HE', 'HEL'))).toBe('NDAFI-FI');
    expect(toCnbcSymbol(mk('7203.T', '7203.T', 'TYO'))).toBe('7203.T-JP');
    expect(toCnbcSymbol(mk('EUR/USD', 'EURUSD=X', 'FX'))).toBe('EUR=');
    expect(toCnbcSymbol(mk('BTC-USD', 'BTC-USD', 'CRYPTO'))).toBe('BTC.CM=');
    expect(toCnbcSymbol(mk('NVDA', 'NVDA', 'NASDAQ'))).toBe('NVDA');
  });
});
