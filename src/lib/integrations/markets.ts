import 'server-only';
import { isMockMode } from '@/lib/config';
import { formatMarketPrice, getMockMarketQuote } from '@/lib/mocks/morningData';
import type { MarketQuote, MarketsBriefing, TickerConfig, UserPreferences } from '@/types/briefing';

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
    throw new Error(`Yahoo Finance HTTP ${res.status} for ${ticker.symbol}`);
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
    throw new Error(`Missing price for ${ticker.symbol}`);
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
      isMock: isMockMode(),
    };
  }

  if (isMockMode()) {
    return {
      quotes: activeTickers.map((t) => getMockMarketQuote(t)),
      allTickers: prefs.watchlistTickers,
      showMarkets: prefs.showMarkets,
      fetchedAt: now.toISOString(),
      isMock: true,
    };
  }

  const results = await Promise.allSettled(
    activeTickers.map((ticker) => fetchYahooQuote(ticker))
  );

  const quotes = results.map((res, idx) =>
    res.status === 'fulfilled' ? res.value : getMockMarketQuote(activeTickers[idx])
  );

  return {
    quotes,
    allTickers: prefs.watchlistTickers,
    showMarkets: prefs.showMarkets,
    fetchedAt: now.toISOString(),
    isMock: false,
  };
}
