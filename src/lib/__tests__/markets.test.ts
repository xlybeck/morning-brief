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
    // European ETFs, indices, and exchanges
    expect(toCnbcSymbol(mk('EUNL.DE', 'EUNL.DE', 'XETRA'))).toBe('EUNL-DE');
    expect(toCnbcSymbol(mk('VWCE.DE', 'VWCE.DE', 'XETRA'))).toBe('VWCE-DE');
    expect(toCnbcSymbol(mk('EXSA.DE', 'EXSA.DE', 'XETRA'))).toBe('EXSA-DE');
    expect(toCnbcSymbol(mk('IWDA.AS', 'IWDA.AS', 'AMS'))).toBe('IWDA^-NL');
    expect(toCnbcSymbol(mk('IWDA.AS', 'IWDA^-NL', 'AMS'))).toBe('IWDA^-NL');
    expect(toCnbcSymbol(mk('CSPX.L', 'CSPX.L', 'LON'))).toBe('CSPX-GB');
    expect(toCnbcSymbol(mk('MC.PA', 'MC.PA', 'PAR'))).toBe('MC-FR');
    expect(toCnbcSymbol(mk('INVE-B.ST', 'INVE-B.ST', 'STO'))).toBe('INVE.B-SE');
    expect(toCnbcSymbol(mk('DAX', '^GDAXI', 'XETRA'))).toBe('.GDAXI');
  });
});
