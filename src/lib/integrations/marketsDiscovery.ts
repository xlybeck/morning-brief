import 'server-only';
import { GoogleGenAI } from '@google/genai';
import {
  fetchCnbcQuotesBySymbol,
  toCnbcSymbol,
} from '@/lib/integrations/markets';
import { extractJsonObject } from '@/lib/integrations/newsDiscovery';
import { formatMarketPrice } from '@/lib/mocks/morningData';
import type {
  DiscoveredMarketTicker,
  MarketDiscoveryResult,
} from '@/types/briefing';

interface RawTickerCandidate {
  symbol: string;
  lookupSymbol: string;
  name: string;
  exchange: string;
  description: string;
  instrumentType: 'ETF' | 'STOCK' | 'INDEX';
  europeRank: number;
}

const EUROPEAN_COUNTRIES: Record<string, { label: string; rank: number }> = {
  DE: { label: 'XETRA', rank: 10 },
  FI: { label: 'HEL', rank: 10 },
  NL: { label: 'AMS', rank: 9 },
  SE: { label: 'STO', rank: 9 },
  FR: { label: 'PAR', rank: 8 },
  GB: { label: 'LON', rank: 8 },
  IT: { label: 'MIL', rank: 7 },
  CH: { label: 'SWX', rank: 7 },
  DK: { label: 'CPH', rank: 7 },
  NO: { label: 'OSL', rank: 7 },
  BE: { label: 'BRU', rank: 6 },
  ES: { label: 'MAD', rank: 6 },
  AT: { label: 'VIE', rank: 6 },
  IE: { label: 'DUB', rank: 6 },
};

const EUROPEAN_EXCHANGE_SUFFIX: Record<string, string> = {
  DE: '.DE',
  FI: '.HE',
  NL: '.AS',
  SE: '.ST',
  FR: '.PA',
  GB: '.L',
  IT: '.MI',
  CH: '.SW',
  DK: '.CO',
  NO: '.OL',
};

const SEED_GROUPS: Array<{ matches: RegExp; candidates: RawTickerCandidate[] }> = [
  {
    matches: /\b(stoxx|europe|euro|eu)\b/i,
    candidates: [
      {
        symbol: 'EXSA.DE',
        lookupSymbol: 'EXSA-DE',
        name: 'iShares STOXX Europe 600',
        exchange: 'XETRA',
        description: 'Tracks 600 large, mid, and small cap European equities in EUR.',
        instrumentType: 'ETF',
        europeRank: 12,
      },
      {
        symbol: 'EUN1.DE',
        lookupSymbol: 'EUN1-DE',
        name: 'iShares STOXX Europe 50',
        exchange: 'XETRA',
        description: 'Blue-chip European 50 leader index UCITS ETF traded in EUR.',
        instrumentType: 'ETF',
        europeRank: 11,
      },
      {
        symbol: 'STOXX600',
        lookupSymbol: '.STOXX',
        name: 'STOXX Europe 600 Index',
        exchange: 'EU',
        description: 'Broad European equity benchmark index.',
        instrumentType: 'INDEX',
        europeRank: 11,
      },
      {
        symbol: 'DAX',
        lookupSymbol: '.GDAXI',
        name: 'Germany DAX Index',
        exchange: 'XETRA',
        description: '40 largest German blue-chip companies on Frankfurt XETRA.',
        instrumentType: 'INDEX',
        europeRank: 10,
      },
      {
        symbol: 'CAC40',
        lookupSymbol: '.FCHI',
        name: 'France CAC 40 Index',
        exchange: 'PAR',
        description: 'Benchmark French equity index on Euronext Paris.',
        instrumentType: 'INDEX',
        europeRank: 9,
      },
      {
        symbol: 'FTSE100',
        lookupSymbol: '.FTSE',
        name: 'UK FTSE 100 Index',
        exchange: 'LON',
        description: 'Largest 100 companies listed on the London Stock Exchange.',
        instrumentType: 'INDEX',
        europeRank: 9,
      },
    ],
  },
  {
    matches: /\b(world|all-?world|global|msci|etf|ucits)\b/i,
    candidates: [
      {
        symbol: 'EUNL.DE',
        lookupSymbol: 'EUNL-DE',
        name: 'iShares MSCI World ETF',
        exchange: 'XETRA',
        description: 'Accumulating global developed-markets UCITS ETF in EUR.',
        instrumentType: 'ETF',
        europeRank: 12,
      },
      {
        symbol: 'VWCE.DE',
        lookupSymbol: 'VWCE-DE',
        name: 'Vanguard FTSE All-World',
        exchange: 'XETRA',
        description: 'Accumulating developed + emerging markets ETF in EUR.',
        instrumentType: 'ETF',
        europeRank: 12,
      },
      {
        symbol: 'IWDA.AS',
        lookupSymbol: 'IWDA^-NL',
        name: 'iShares MSCI World (AMS)',
        exchange: 'AMS',
        description: 'Accumulating MSCI World UCITS ETF on Euronext Amsterdam.',
        instrumentType: 'ETF',
        europeRank: 11,
      },
      {
        symbol: 'SXR8.DE',
        lookupSymbol: 'SXR8-DE',
        name: 'iShares Core S&P 500',
        exchange: 'XETRA',
        description: 'Accumulating S&P 500 UCITS ETF traded in EUR on XETRA.',
        instrumentType: 'ETF',
        europeRank: 11,
      },
      {
        symbol: 'IS3N.DE',
        lookupSymbol: 'IS3N-DE',
        name: 'iShares MSCI EM IMI',
        exchange: 'XETRA',
        description: 'Accumulating emerging markets UCITS ETF in EUR.',
        instrumentType: 'ETF',
        europeRank: 10,
      },
      {
        symbol: 'EXSA.DE',
        lookupSymbol: 'EXSA-DE',
        name: 'iShares STOXX Europe 600',
        exchange: 'XETRA',
        description: 'Tracks 600 European equities in EUR on XETRA.',
        instrumentType: 'ETF',
        europeRank: 10,
      },
    ],
  },
  {
    matches: /\b(s&p|sp500|spx|nasdaq|tech|semiconductor|ai)\b/i,
    candidates: [
      {
        symbol: 'SXR8.DE',
        lookupSymbol: 'SXR8-DE',
        name: 'iShares Core S&P 500',
        exchange: 'XETRA',
        description: 'Accumulating S&P 500 UCITS ETF traded in EUR on XETRA.',
        instrumentType: 'ETF',
        europeRank: 12,
      },
      {
        symbol: 'SXRV.DE',
        lookupSymbol: 'SXRV-DE',
        name: 'iShares NASDAQ 100 EUR',
        exchange: 'XETRA',
        description: 'Accumulating NASDAQ 100 UCITS ETF in EUR on XETRA.',
        instrumentType: 'ETF',
        europeRank: 11,
      },
      {
        symbol: 'QDVE.DE',
        lookupSymbol: 'QDVE-DE',
        name: 'iShares S&P 500 IT EUR',
        exchange: 'XETRA',
        description: 'US information technology sector UCITS ETF in EUR.',
        instrumentType: 'ETF',
        europeRank: 11,
      },
      {
        symbol: 'EQQQ.DE',
        lookupSymbol: 'EQQQ-DE',
        name: 'Invesco EQQQ NASDAQ-100',
        exchange: 'XETRA',
        description: 'Distributing NASDAQ-100 UCITS ETF listed on XETRA.',
        instrumentType: 'ETF',
        europeRank: 10,
      },
      {
        symbol: 'ASML.AS',
        lookupSymbol: 'ASML-NL',
        name: 'ASML Holding',
        exchange: 'AMS',
        description: 'European lithography leader listed on Euronext Amsterdam.',
        instrumentType: 'STOCK',
        europeRank: 10,
      },
      {
        symbol: 'SAP.DE',
        lookupSymbol: 'SAP-DE',
        name: 'SAP SE',
        exchange: 'XETRA',
        description: 'Enterprise software leader listed on Frankfurt XETRA.',
        instrumentType: 'STOCK',
        europeRank: 9,
      },
    ],
  },
  {
    matches: /\b(nordic|finland|helsinki|sweden|stockholm|omx)\b/i,
    candidates: [
      {
        symbol: 'OMXH25',
        lookupSymbol: '.OMXH25',
        name: 'OMX Helsinki 25',
        exchange: 'HEL',
        description: 'Top 25 most-traded stocks on Nasdaq Helsinki.',
        instrumentType: 'INDEX',
        europeRank: 12,
      },
      {
        symbol: 'OMXS30',
        lookupSymbol: '.OMXS30',
        name: 'OMX Stockholm 30',
        exchange: 'STO',
        description: 'Benchmark index of the 30 largest Swedish stocks.',
        instrumentType: 'INDEX',
        europeRank: 11,
      },
      {
        symbol: 'NOKIA.HE',
        lookupSymbol: 'NOKIA-FI',
        name: 'Nokia Oyj',
        exchange: 'HEL',
        description: 'Finnish network infrastructure company on Nasdaq Helsinki.',
        instrumentType: 'STOCK',
        europeRank: 10,
      },
      {
        symbol: 'FORTUM.HE',
        lookupSymbol: 'FORTUM-FI',
        name: 'Fortum Oyj',
        exchange: 'HEL',
        description: 'Nordic clean energy producer on Nasdaq Helsinki.',
        instrumentType: 'STOCK',
        europeRank: 10,
      },
      {
        symbol: 'INVE-B.ST',
        lookupSymbol: 'INVE.B-SE',
        name: 'Investor AB (B)',
        exchange: 'STO',
        description: 'Swedish industrial holding company on Nasdaq Stockholm.',
        instrumentType: 'STOCK',
        europeRank: 10,
      },
      {
        symbol: 'EVO.ST',
        lookupSymbol: 'EVO-SE',
        name: 'Evolution AB',
        exchange: 'STO',
        description: 'Swedish gaming technology firm on Nasdaq Stockholm.',
        instrumentType: 'STOCK',
        europeRank: 9,
      },
    ],
  },
];

const TICKER_DISCOVERY_SCHEMA = {
  type: 'object',
  properties: {
    tickers: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          symbol: { type: 'string', description: 'Display ticker e.g. EXSA.DE or VWCE.DE' },
          lookupSymbol: { type: 'string', description: 'Exchange-qualified ticker e.g. EXSA.DE, ASML.AS, CSPX.L' },
          name: { type: 'string', description: 'Short display name under 38 chars' },
          exchange: { type: 'string', description: 'Short exchange label e.g. XETRA, AMS, HEL, STO, LON, PAR' },
          instrumentType: { type: 'string', enum: ['ETF', 'STOCK', 'INDEX'] },
          description: { type: 'string', description: 'One concise sentence without em-dashes' },
        },
        required: ['symbol', 'name', 'exchange', 'description'],
      },
    },
  },
  required: ['tickers'],
};

/**
 * Pure helper (exported for unit tests): shortens verbose UCITS ETF fund names
 * so they fit cleanly in card titles and satisfy tickerConfigSchema max(40).
 */
export function shortenInstrumentName(raw: string): string {
  const cleaned = raw
    .replace(/UCITS ETF USD \(Acc\)/gi, 'ETF (Acc)')
    .replace(/UCITS ETF EUR \(Acc\)/gi, 'ETF (Acc)')
    .replace(/UCITS ETF USD \(Dist\)/gi, 'ETF (Dist)')
    .replace(/UCITS ETF EUR \(Dist\)/gi, 'ETF (Dist)')
    .replace(/UCITS ETF USD Accumulation/gi, 'ETF (Acc)')
    .replace(/UCITS ETF EUR Accumulation/gi, 'ETF (Acc)')
    .replace(/UCITS ETF \(DE\) EUR \(Dist\)/gi, 'ETF (Dist)')
    .replace(/UCITS ETF \(DE\) EUR \(Acc\)/gi, 'ETF (Acc)')
    .replace(/UCITS ETF/gi, 'ETF')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned.length <= 38) return cleaned;
  const sliced = cleaned.slice(0, 38);
  const lastSpace = sliced.lastIndexOf(' ');
  return (lastSpace > 18 ? sliced.slice(0, lastSpace) : sliced).trim();
}

function normalizeDisplayFromCnbc(symbolName: string, countryCode: string): string {
  const clean = symbolName.replace(/\^/, '');
  const parts = clean.split('-');
  if (parts.length === 2) {
    const suffix = EUROPEAN_EXCHANGE_SUFFIX[countryCode] || '';
    if (suffix && !parts[0].endsWith(suffix)) {
      return `${parts[0]}${suffix}`;
    }
  }
  return clean;
}

function mapIssueType(raw?: string): 'ETF' | 'STOCK' | 'INDEX' {
  const upper = (raw || '').toUpperCase();
  if (upper.includes('ETF') || upper.includes('FUND')) return 'ETF';
  if (upper.includes('INDEX')) return 'INDEX';
  return 'STOCK';
}

function mapExchangeLabel(exchangeName?: string, countryCode?: string): string {
  const ex = (exchangeName || '').toUpperCase();
  if (ex.includes('XETRA')) return 'XETRA';
  if (ex.includes('FRANKFURT')) return 'FRA';
  if (ex.includes('HELSINKI')) return 'HEL';
  if (ex.includes('AMSTERDAM')) return 'AMS';
  if (ex.includes('PARIS')) return 'PAR';
  if (ex.includes('STOCKHOLM')) return 'STO';
  if (ex.includes('LONDON')) return 'LON';
  if (ex.includes('MILAN')) return 'MIL';
  if (countryCode && EUROPEAN_COUNTRIES[countryCode]) {
    return EUROPEAN_COUNTRIES[countryCode].label;
  }
  return ex.slice(0, 6) || 'MKT';
}

async function discoverTickersWithGemini(query: string): Promise<RawTickerCandidate[] | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;

  const client = new GoogleGenAI({ apiKey });
  const prompt = [
    `Find the 5 to 6 best European-listed tickers (UCITS ETFs, stocks, or benchmark indices) matching: "${query}".`,
    `Strongly prioritize European exchanges (especially Xetra .DE in EUR, Euronext Amsterdam .AS, Paris .PA, Helsinki .HE, Stockholm .ST, London .L) suitable for a European investor portfolio.`,
    `For example, for "stoxx" include EXSA.DE (iShares STOXX Europe 600), EUN1.DE (iShares STOXX Europe 50), and ^STOXX. For "msci world" include EUNL.DE, VWCE.DE, IWDA.AS.`,
    `Return strict JSON matching { "tickers": [{ "symbol", "lookupSymbol", "name", "exchange", "instrumentType", "description" }] }. Keep descriptions under 100 characters without em-dashes.`,
  ].join('\n');

  const parsePayload = (raw: unknown): RawTickerCandidate[] | null => {
    if (!raw || typeof raw !== 'object') return null;
    const arr = (raw as { tickers?: unknown }).tickers;
    if (!Array.isArray(arr)) return null;
    const out: RawTickerCandidate[] = [];
    for (const item of arr) {
      if (!item || typeof item !== 'object') continue;
      const t = item as Record<string, unknown>;
      const symbol = typeof t.symbol === 'string' ? t.symbol.trim().toUpperCase() : '';
      const name = typeof t.name === 'string' ? shortenInstrumentName(t.name) : '';
      if (!symbol || !name) continue;
      const rawLookup =
        typeof t.lookupSymbol === 'string' && t.lookupSymbol.trim()
          ? t.lookupSymbol.trim().toUpperCase()
          : symbol;
      const exchange =
        typeof t.exchange === 'string' && t.exchange.trim()
          ? t.exchange.trim().toUpperCase().slice(0, 8)
          : 'EU';
      const lookupSymbol = toCnbcSymbol({
        symbol,
        yahooSymbol: rawLookup,
        name,
        exchange,
        enabled: true,
      });
      out.push({
        symbol,
        lookupSymbol,
        name,
        exchange,
        description:
          typeof t.description === 'string'
            ? t.description.replace(/\u2014/g, '-').trim().slice(0, 110)
            : `${exchange} listed ${symbol}`,
        instrumentType: mapIssueType(typeof t.instrumentType === 'string' ? t.instrumentType : 'ETF'),
        europeRank: 12,
      });
    }
    return out.length > 0 ? out : null;
  };

  try {
    const interaction = await client.interactions.create({
      model: 'gemini-4-hydrogen',
      input: prompt,
      tools: [{ type: 'google_search' }],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: TICKER_DISCOVERY_SCHEMA,
      },
      store: false,
    });
    const parsed = parsePayload(extractJsonObject(interaction.output_text || ''));
    if (parsed) return parsed;
  } catch {
    // Retry once without strict response_format combined with search tool
  }

  try {
    const interaction = await client.interactions.create({
      model: 'gemini-4-hydrogen',
      input: `${prompt}\nRespond ONLY with valid JSON.`,
      tools: [{ type: 'google_search' }],
      store: false,
    });
    return parsePayload(extractJsonObject(interaction.output_text || ''));
  } catch {
    return null;
  }
}

async function lookupCnbcSymbols(query: string): Promise<RawTickerCandidate[]> {
  try {
    const url = `https://symlookup.cnbc.com/symlookup.do?output=json&prefix=${encodeURIComponent(query)}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as Array<Record<string, string>>;
    if (!Array.isArray(data) || data.length < 2) return [];

    const out: RawTickerCandidate[] = [];
    for (const row of data.slice(1, 16)) {
      const symbolName = row.symbolName?.trim();
      const companyName = row.companyName?.trim();
      const countryCode = (row.countryCode || '').toUpperCase();
      if (!symbolName || !companyName) continue;

      const euroInfo = EUROPEAN_COUNTRIES[countryCode];
      const isXetra = (row.exchangeName || '').toUpperCase().includes('XETRA');
      const europeRank = euroInfo ? euroInfo.rank + (isXetra ? 2 : 0) : 1;
      const exchange = mapExchangeLabel(row.exchangeName, countryCode);
      const instrumentType = mapIssueType(row.issueType);

      out.push({
        symbol: normalizeDisplayFromCnbc(symbolName, countryCode),
        lookupSymbol: symbolName.toUpperCase(),
        name: shortenInstrumentName(companyName),
        exchange,
        description: `${row.exchangeName || exchange} listed ${instrumentType.toLowerCase()}.`,
        instrumentType,
        europeRank,
      });
    }
    return out;
  } catch {
    return [];
  }
}

async function lookupYahooEuropeanSymbols(query: string): Promise<RawTickerCandidate[]> {
  try {
    const url = `https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(
      query
    )}&quotesCount=10&newsCount=0`;
    const res = await fetch(url, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return [];
    const json = (await res.json()) as {
      quotes?: Array<{
        symbol?: string;
        shortname?: string;
        longname?: string;
        quoteType?: string;
        exchDisp?: string;
      }>;
    };

    const out: RawTickerCandidate[] = [];
    for (const q of json.quotes ?? []) {
      const sym = q.symbol?.trim().toUpperCase();
      const nameRaw = q.longname || q.shortname || '';
      if (!sym || !nameRaw) continue;

      const isEuro = /\.(DE|HE|AS|PA|ST|L|MI|SW|CO|OL)$/.test(sym) || sym.startsWith('^');
      const exchange = (q.exchDisp || 'MKT').toUpperCase().slice(0, 6);
      const name = shortenInstrumentName(nameRaw);
      const lookupSymbol = toCnbcSymbol({
        symbol: sym,
        yahooSymbol: sym,
        name,
        exchange,
        enabled: true,
      });

      out.push({
        symbol: sym,
        lookupSymbol,
        name,
        exchange,
        description: `${q.exchDisp || exchange} listed ${mapIssueType(q.quoteType).toLowerCase()}.`,
        instrumentType: mapIssueType(q.quoteType),
        europeRank: isEuro ? (sym.endsWith('.DE') || sym.endsWith('.HE') ? 10 : 8) : 1,
      });
    }
    return out;
  } catch {
    return [];
  }
}

export async function discoverMarketTickers(query: string): Promise<MarketDiscoveryResult> {
  const cleanQuery = query.trim();
  let usedAi = false;
  let candidates: RawTickerCandidate[] = [];

  const aiCandidates = await discoverTickersWithGemini(cleanQuery);
  if (aiCandidates && aiCandidates.length > 0) {
    usedAi = true;
    candidates = [...aiCandidates];
  }

  // Always check curated European seeds & live symbol lookup to supplement/backfill
  if (candidates.length < 4) {
    const matchedSeed = SEED_GROUPS.find((g) => g.matches.test(cleanQuery));
    if (matchedSeed) {
      candidates.push(...matchedSeed.candidates);
    }
    const [cnbcHits, yahooHits] = await Promise.all([
      lookupCnbcSymbols(cleanQuery),
      lookupYahooEuropeanSymbols(cleanQuery),
    ]);
    candidates.push(...cnbcHits, ...yahooHits);
  }

  // Sort European listings first and deduplicate by lookupSymbol
  candidates.sort((a, b) => b.europeRank - a.europeRank);
  const seen = new Set<string>();
  const unique: RawTickerCandidate[] = [];
  for (const c of candidates) {
    const key = c.lookupSymbol.toUpperCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    unique.push(c);
    if (unique.length >= 12) break;
  }

  // Live-verify every candidate against CNBC quotes in one batched call
  let liveQuotes = new Map<
    string,
    {
      price: number;
      changePercent: number;
      currencyCode: string;
    }
  >();
  try {
    liveQuotes = await fetchCnbcQuotesBySymbol(unique.map((c) => c.lookupSymbol));
  } catch {
    liveQuotes = new Map();
  }

  const verified: DiscoveredMarketTicker[] = [];
  for (const c of unique) {
    const q = liveQuotes.get(c.lookupSymbol.toUpperCase());
    if (!q) continue;
    const isIndex = c.instrumentType === 'INDEX' || c.lookupSymbol.startsWith('.');
    const currency = isIndex ? '' : q.currencyCode;
    verified.push({
      symbol: c.symbol,
      yahooSymbol: c.lookupSymbol,
      name: c.name,
      exchange: c.exchange,
      currency,
      formattedPrice: formatMarketPrice(q.price, currency),
      changePercent: q.changePercent,
      isPositive: q.changePercent >= 0,
      description: c.description,
      instrumentType: c.instrumentType,
    });
    if (verified.length >= 6) break;
  }

  return {
    query: cleanQuery,
    tickers: verified,
    usedAi,
  };
}
