import 'server-only';
import { isModuleMock } from '@/lib/config';
import { formatMarketPrice, getMockMarketQuote } from '@/lib/mocks/morningData';
import type { MarketQuote, MarketsBriefing, TickerConfig, UserPreferences } from '@/types/briefing';

const CNBC_EXPLICIT_MAP: Record<string, string> = {
  '^OMXH25': '.OMXH25',
  OMXH25: '.OMXH25',
  '^OMXS30': '.OMXS30',
  OMXS30: '.OMXS30',
  '^STOXX': '.STOXX',
  STOXX600: '.STOXX',
  '^N225': '.N225',
  N225: '.N225',
  '^GSPC': '.SPX',
  SPX: '.SPX',
  '^GDAXI': '.GDAXI',
  DAX: '.GDAXI',
  '^FCHI': '.FCHI',
  CAC40: '.FCHI',
  '^FTSE': '.FTSE',
  FTSE100: '.FTSE',
  'NDA-FI.HE': 'NDAFI-FI',
  'IWDA.AS': 'IWDA^-NL',
  'VWRL.AS': 'VWRL^-NL',
  'ASML.AS': 'ASML-NL',
  'EURUSD=X': 'EUR=',
  'EUR/USD': 'EUR=',
  'BTC-USD': 'BTC.CM=',
};

const PASSTHROUGH_CNBC_RE =
  /^[A-Z0-9._^]+-(DE|FF|FI|SE|GB|NL|FR|IT|CH|DK|NO|JP)$/;

/**
 * Pure helper (exported for unit tests): maps a TickerConfig to a CNBC quote symbol.
 */
export function toCnbcSymbol(ticker: TickerConfig): string {
  const yahoo = ticker.yahooSymbol.trim().toUpperCase();
  const sym = ticker.symbol.trim().toUpperCase();

  if (CNBC_EXPLICIT_MAP[yahoo]) return CNBC_EXPLICIT_MAP[yahoo];
  if (CNBC_EXPLICIT_MAP[sym]) return CNBC_EXPLICIT_MAP[sym];

  if (
    PASSTHROUGH_CNBC_RE.test(yahoo) ||
    yahoo.startsWith('.') ||
    yahoo.endsWith('=')
  ) {
    return yahoo;
  }

  if (yahoo.startsWith('^')) {
    return `.${yahoo.slice(1)}`;
  }
  if (yahoo.endsWith('.HE')) {
    return `${yahoo.slice(0, -3).replace(/-/g, '')}-FI`;
  }
  if (yahoo.endsWith('.DE')) {
    return `${yahoo.slice(0, -3)}-DE`;
  }
  if (yahoo.endsWith('.AS')) {
    return `${yahoo.slice(0, -3)}-NL`;
  }
  if (yahoo.endsWith('.PA')) {
    return `${yahoo.slice(0, -3)}-FR`;
  }
  if (yahoo.endsWith('.MI')) {
    return `${yahoo.slice(0, -3)}^-IT`;
  }
  if (yahoo.endsWith('.SW')) {
    return `${yahoo.slice(0, -3)}-CH`;
  }
  if (yahoo.endsWith('.CO')) {
    return `${yahoo.slice(0, -3).replace(/-/g, '.')}-DK`;
  }
  if (yahoo.endsWith('.OL')) {
    return `${yahoo.slice(0, -3)}-NO`;
  }
  if (yahoo.endsWith('.ST')) {
    return `${yahoo.slice(0, -3).replace(/-/g, '.')}-SE`;
  }
  if (yahoo.endsWith('.L')) {
    return `${yahoo.slice(0, -2)}-GB`;
  }
  if (yahoo.endsWith('.T')) {
    return `${yahoo}-JP`;
  }
  return yahoo;
}

function parseCnbcNumber(val?: string | number | null): number | null {
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  if (typeof val !== 'string') return null;
  const trimmed = val.trim().toUpperCase();
  if (trimmed === 'UNCH' || trimmed === 'UNCHANGED') return 0;
  const cleaned = trimmed.replace(/[,+%$\s€¥£]/g, '');
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

interface CnbcFormattedQuote {
  symbol?: string;
  code?: string | number;
  last?: string;
  change_pct?: string;
  open?: string;
  high?: string;
  low?: string;
  previous_day_closing?: string;
  currencyCode?: string;
}

export interface CnbcParsedQuote {
  cnbcSymbol: string;
  price: number;
  changePercent: number;
  currencyCode: string;
  name?: string;
  fallbackSeries: number[];
}

export async function fetchCnbcQuotesBySymbol(
  cnbcSymbols: string[]
): Promise<Map<string, CnbcParsedQuote>> {
  const out = new Map<string, CnbcParsedQuote>();
  const unique = Array.from(new Set(cnbcSymbols.map((s) => s.trim().toUpperCase()).filter(Boolean)));
  if (unique.length === 0) return out;

  const url = `https://quote.cnbc.com/quote-html-webservice/restQuote/symbolType/symbol?symbols=${encodeURIComponent(
    unique.join('|')
  )}&requestMethod=itv&noform=1&partnerId=2&fund=1&exthrs=1&output=json`;

  const res = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; MorningEdition/1.0)',
      Accept: 'application/json',
    },
    next: { revalidate: 300 },
    signal: AbortSignal.timeout(6000),
  });

  if (!res.ok) {
    throw new Error('Market quotes are temporarily unavailable.');
  }

  const json = (await res.json()) as {
    FormattedQuoteResult?: {
      FormattedQuote?: Array<CnbcFormattedQuote & { name?: string }> | (CnbcFormattedQuote & { name?: string });
    };
  };

  const rawList = json.FormattedQuoteResult?.FormattedQuote;
  const list = Array.isArray(rawList) ? rawList : rawList ? [rawList] : [];

  for (const row of list) {
    const ok = row.code === 0 || row.code === '0';
    const price = parseCnbcNumber(row.last);
    if (!ok || !row.symbol || price === null) continue;

    const changePercent =
      Math.round((parseCnbcNumber(row.change_pct) ?? 0) * 100) / 100;
    const prev = parseCnbcNumber(row.previous_day_closing);
    const open = parseCnbcNumber(row.open);
    const low = parseCnbcNumber(row.low);
    const high = parseCnbcNumber(row.high);
    const fallbackSeries = [prev, open, low, high, price].filter(
      (n): n is number => typeof n === 'number' && Number.isFinite(n)
    );

    out.set(row.symbol.toUpperCase(), {
      cnbcSymbol: row.symbol.toUpperCase(),
      price,
      changePercent,
      currencyCode: row.currencyCode || '',
      name: row.name,
      fallbackSeries:
        fallbackSeries.length >= 2 ? fallbackSeries : [price, price],
    });
  }

  return out;
}

async function fetchCnbcBatchQuotes(
  tickers: TickerConfig[]
): Promise<Map<string, CnbcParsedQuote>> {
  return fetchCnbcQuotesBySymbol(tickers.map(toCnbcSymbol));
}

function downsample(values: number[], target: number = 16): number[] {
  if (values.length <= target) return values;
  const result: number[] = [];
  for (let i = 0; i < target; i++) {
    const idx = Math.round((i / (target - 1)) * (values.length - 1));
    result.push(values[idx]);
  }
  return result;
}

async function fetchCnbcSparkline(cnbcSymbol: string): Promise<number[] | null> {
  try {
    const url = `https://ts-api.cnbc.com/harmony/app/charts/1D.json?symbol=${encodeURIComponent(
      cnbcSymbol
    )}`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; MorningEdition/1.0)',
        Accept: 'application/json',
      },
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;

    const json = (await res.json()) as {
      barData?: { priceBars?: Array<{ close?: string }> };
    };
    const closes = (json.barData?.priceBars ?? [])
      .map((bar) => parseCnbcNumber(bar.close))
      .filter((n): n is number => typeof n === 'number' && Number.isFinite(n));

    if (closes.length < 2) return null;
    return downsample(closes, 16);
  } catch {
    return null;
  }
}

async function fetchYahooQuote(ticker: TickerConfig): Promise<MarketQuote> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
    ticker.yahooSymbol
  )}?range=1d&interval=30m`;

  const res = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; MorningEdition/1.0)',
      Accept: 'application/json',
    },
    next: { revalidate: 300 },
    signal: AbortSignal.timeout(5500),
  });

  if (!res.ok) {
    throw new Error('Market quote unavailable.');
  }

  const json = (await res.json()) as {
    chart?: {
      result?: Array<{
        meta?: {
          regularMarketPrice?: number;
          chartPreviousClose?: number;
          currency?: string;
        };
        indicators?: {
          quote?: Array<{ close?: Array<number | null> }>;
        };
      }>;
    };
  };

  const result = json.chart?.result?.[0];
  const price = result?.meta?.regularMarketPrice;
  const prevClose = result?.meta?.chartPreviousClose ?? price;
  if (typeof price !== 'number' || !Number.isFinite(price)) {
    throw new Error('Missing market price.');
  }

  const rawCurrency = result?.meta?.currency || '';
  const isIndex = ticker.yahooSymbol.startsWith('^') || ticker.exchange === 'FX';
  const currency = isIndex ? '' : rawCurrency;

  const changePercent =
    prevClose && prevClose > 0
      ? Math.round(((price - prevClose) / prevClose) * 10000) / 100
      : 0;

  const closes = (result?.indicators?.quote?.[0]?.close ?? []).filter(
    (n): n is number => typeof n === 'number' && Number.isFinite(n)
  );
  const sparkline = closes.length >= 2 ? closes.slice(-12) : [prevClose || price, price];

  return {
    symbol: ticker.symbol,
    yahooSymbol: ticker.yahooSymbol,
    name: ticker.name,
    exchange: ticker.exchange,
    price,
    currency,
    formattedPrice: formatMarketPrice(price, currency),
    changePercent,
    sparkline,
    isPositive: changePercent >= 0,
    isMock: false,
  };
}

export async function fetchMarketsBriefing(
  prefs: UserPreferences,
  now: Date = new Date()
): Promise<MarketsBriefing> {
  const activeTickers = prefs.watchlistTickers.filter((t) => t.enabled);

  if (!prefs.showMarkets || activeTickers.length === 0) {
    return {
      quotes: [],
      allTickers: prefs.watchlistTickers,
      showMarkets: prefs.showMarkets,
      fetchedAt: now.toISOString(),
      isMock: isModuleMock('markets'),
    };
  }

  if (isModuleMock('markets')) {
    return {
      quotes: activeTickers.map((t) => getMockMarketQuote(t)),
      allTickers: prefs.watchlistTickers,
      showMarkets: prefs.showMarkets,
      fetchedAt: now.toISOString(),
      isMock: true,
    };
  }

  let cnbcQuotes = new Map<string, CnbcParsedQuote>();
  try {
    cnbcQuotes = await fetchCnbcBatchQuotes(activeTickers);
  } catch {
    cnbcQuotes = new Map();
  }

  const results = await Promise.allSettled(
    activeTickers.map(async (ticker): Promise<MarketQuote> => {
      const cnbcSym = toCnbcSymbol(ticker).toUpperCase();
      const hit = cnbcQuotes.get(cnbcSym);
      if (hit) {
        const spark = await fetchCnbcSparkline(cnbcSym);
        const isIndex = ticker.yahooSymbol.startsWith('^') || ticker.exchange === 'FX';
        const currency = isIndex ? '' : hit.currencyCode;
        return {
          symbol: ticker.symbol,
          yahooSymbol: ticker.yahooSymbol,
          name: ticker.name,
          exchange: ticker.exchange,
          price: hit.price,
          currency,
          formattedPrice: formatMarketPrice(hit.price, currency),
          changePercent: hit.changePercent,
          sparkline: spark ?? hit.fallbackSeries,
          isPositive: hit.changePercent >= 0,
          isMock: false,
        };
      }

      return fetchYahooQuote(ticker);
    })
  );

  const quotes = results
    .filter((r): r is PromiseFulfilledResult<MarketQuote> => r.status === 'fulfilled')
    .map((r) => r.value);

  return {
    quotes,
    allTickers: prefs.watchlistTickers,
    showMarkets: prefs.showMarkets,
    fetchedAt: now.toISOString(),
    isMock: false,
  };
}
