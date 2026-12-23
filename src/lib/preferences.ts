import { z } from 'zod';
import {
  HELSINKI_TIMEZONE,
  getElectricityEnvDefaults,
  getIntegrationEnvDefaults,
  getWeatherEnvDefaults,
} from './config';
import type { NewsSourceConfig, TickerConfig, UserPreferences } from '@/types/briefing';

export const PREFERENCES_COOKIE_NAME = 'mb_preferences';

export const DEFAULT_TICKERS: TickerConfig[] = [
  { symbol: 'OMXH25', yahooSymbol: '^OMXH25', name: 'Helsinki 25', exchange: 'HEL', enabled: true },
  { symbol: 'STOXX600', yahooSymbol: '^STOXX', name: 'Europe Broad', exchange: 'EU', enabled: true },
  { symbol: 'N225', yahooSymbol: '^N225', name: 'Tokyo Prime', exchange: 'TYO', enabled: true },
  { symbol: 'SPX', yahooSymbol: '^GSPC', name: 'US Large Cap', exchange: 'US', enabled: true },
  { symbol: 'NOKIA.HE', yahooSymbol: 'NOKIA.HE', name: 'Nokia Oyj', exchange: 'EUR', enabled: false },
  { symbol: 'KNEBV.HE', yahooSymbol: 'KNEBV.HE', name: 'Kone Oyj', exchange: 'EUR', enabled: false },
  { symbol: 'NVDA', yahooSymbol: 'NVDA', name: 'NVIDIA Corp.', exchange: 'NASDAQ', enabled: false },
  { symbol: '7203.T', yahooSymbol: '7203.T', name: 'Toyota Motor', exchange: 'TYO', enabled: false },
];

export const PRESET_TICKER_CATALOG: TickerConfig[] = [
  ...DEFAULT_TICKERS,
  { symbol: 'EXSA.DE', yahooSymbol: 'EXSA-DE', name: 'iShares STOXX Europe 600', exchange: 'XETRA', enabled: false },
  { symbol: 'EUNL.DE', yahooSymbol: 'EUNL-DE', name: 'iShares MSCI World ETF', exchange: 'XETRA', enabled: false },
  { symbol: 'VWCE.DE', yahooSymbol: 'VWCE-DE', name: 'Vanguard FTSE All-World', exchange: 'XETRA', enabled: false },
  { symbol: 'SXR8.DE', yahooSymbol: 'SXR8-DE', name: 'iShares Core S&P 500', exchange: 'XETRA', enabled: false },
  { symbol: 'IS3N.DE', yahooSymbol: 'IS3N-DE', name: 'iShares MSCI EM IMI', exchange: 'XETRA', enabled: false },
  { symbol: 'SXRV.DE', yahooSymbol: 'SXRV-DE', name: 'iShares NASDAQ 100 EUR', exchange: 'XETRA', enabled: false },
  { symbol: 'QDVE.DE', yahooSymbol: 'QDVE-DE', name: 'iShares S&P 500 IT EUR', exchange: 'XETRA', enabled: false },
  { symbol: 'SAP.DE', yahooSymbol: 'SAP-DE', name: 'SAP SE', exchange: 'XETRA', enabled: false },
  { symbol: 'ASML.AS', yahooSymbol: 'ASML-NL', name: 'ASML Holding', exchange: 'AMS', enabled: false },
  { symbol: 'FORTUM.HE', yahooSymbol: 'FORTUM.HE', name: 'Fortum Oyj', exchange: 'HEL', enabled: false },
  { symbol: 'SAMPO.HE', yahooSymbol: 'SAMPO.HE', name: 'Sampo Oyj', exchange: 'HEL', enabled: false },
  { symbol: 'NESTE.HE', yahooSymbol: 'NESTE.HE', name: 'Neste Oyj', exchange: 'HEL', enabled: false },
  { symbol: 'NDA-FI.HE', yahooSymbol: 'NDA-FI.HE', name: 'Nordea Bank', exchange: 'HEL', enabled: false },
  { symbol: 'AAPL', yahooSymbol: 'AAPL', name: 'Apple Inc.', exchange: 'NASDAQ', enabled: false },
  { symbol: 'MSFT', yahooSymbol: 'MSFT', name: 'Microsoft', exchange: 'NASDAQ', enabled: false },
  { symbol: 'EUR/USD', yahooSymbol: 'EURUSD=X', name: 'Euro / US Dollar', exchange: 'FX', enabled: false },
  { symbol: 'BTC-USD', yahooSymbol: 'BTC-USD', name: 'Bitcoin', exchange: 'CRYPTO', enabled: false },
];

export const WEATHER_CITY_PRESETS = [
  { name: 'Helsinki', lat: 60.1699, lon: 24.9384 },
  { name: 'Espoo', lat: 60.2055, lon: 24.6559 },
  { name: 'Tampere', lat: 61.4978, lon: 23.761 },
  { name: 'Turku', lat: 60.4518, lon: 22.2666 },
  { name: 'Oulu', lat: 65.0121, lon: 25.4651 },
  { name: 'Tokyo', lat: 35.6762, lon: 139.6503 },
  { name: 'Stockholm', lat: 59.3293, lon: 18.0686 },
];

export const DEFAULT_NEWS_TOPICS: string[] = [
  'AI',
  'Tech & Innovation',
  'Semiconductors',
  'Robotics',
];

export const PRESET_NEWS_TOPICS: string[] = [
  'AI',
  'Tech & Innovation',
  'Semiconductors',
  'Robotics',
  'Energy & Climate',
  'Nordic Economy',
  'Finance & Markets',
  'Science & Space',
  'Endurance Sports',
  'Japan',
];

export const DEFAULT_NEWS_SOURCES: NewsSourceConfig[] = [
  // Lead Story (Tech, AI & Innovation)
  {
    id: 'mit-tech-review',
    name: 'MIT Technology Review',
    shortName: 'MIT Tech Review',
    url: 'https://www.technologyreview.com/feed/',
    placement: 'lead',
    enabled: true,
  },
  {
    id: 'ars-technica',
    name: 'Ars Technica',
    shortName: 'Ars Technica',
    url: 'https://feeds.arstechnica.com/arstechnica/technology-lab',
    placement: 'lead',
    enabled: true,
  },
  {
    id: 'techcrunch-ai',
    name: 'TechCrunch',
    shortName: 'TechCrunch',
    url: 'https://techcrunch.com/category/artificial-intelligence/feed/',
    placement: 'lead',
    enabled: true,
  },
  {
    id: 'the-verge',
    name: 'The Verge',
    shortName: 'The Verge',
    url: 'https://www.theverge.com/rss/index.xml',
    placement: 'lead',
    enabled: true,
  },
  {
    id: 'wired-lead',
    name: 'Wired',
    shortName: 'Wired',
    url: 'https://www.wired.com/feed/rss',
    placement: 'lead',
    enabled: true,
  },
  // Finland
  {
    id: 'yle-news',
    name: 'Yle News',
    shortName: 'Yle',
    url: 'https://feeds.yle.fi/uutiset/v1/recent.rss?publisherIds=YLE_NEWS',
    placement: 'finland',
    enabled: true,
  },
  {
    id: 'hs-fi',
    name: 'Helsingin Sanomat',
    shortName: 'HS',
    url: 'https://www.hs.fi/rss/teasers/etusivu.xml',
    placement: 'finland',
    enabled: true,
  },
  // Europe
  {
    id: 'politico-eu',
    name: 'Politico Europe',
    shortName: 'Politico',
    url: 'https://www.politico.eu/feed/',
    placement: 'europe',
    enabled: true,
  },
  {
    id: 'euronews',
    name: 'Euronews',
    shortName: 'Euronews',
    url: 'https://www.euronews.com/rss?level=theme&name=news',
    placement: 'europe',
    enabled: true,
  },
  {
    id: 'bbc-europe',
    name: 'BBC Europe',
    shortName: 'BBC',
    url: 'https://feeds.bbci.co.uk/news/world/europe/rss.xml',
    placement: 'europe',
    enabled: true,
  },
  // Japan
  {
    id: 'nhk-world',
    name: 'NHK World',
    shortName: 'NHK',
    url: 'https://news.google.com/rss/search?q=when:24h+site:nhk.or.jp/nhkworld&ceid=US:en&hl=en-US&gl=US',
    placement: 'japan',
    enabled: true,
  },
  {
    id: 'japan-times',
    name: 'The Japan Times',
    shortName: 'Japan Times',
    url: 'https://www.japantimes.co.jp/feed/',
    placement: 'japan',
    enabled: true,
  },
  // Worldwide
  {
    id: 'bbc-world',
    name: 'BBC World',
    shortName: 'BBC',
    url: 'https://feeds.bbci.co.uk/news/world/rss.xml',
    placement: 'world',
    enabled: true,
  },
  {
    id: 'associated-press',
    name: 'Associated Press',
    shortName: 'AP',
    url: 'https://news.google.com/rss/search?q=when:24h+site:apnews.com&ceid=US:en&hl=en-US&gl=US',
    placement: 'world',
    enabled: true,
  },
  {
    id: 'reuters-world',
    name: 'Reuters',
    shortName: 'Reuters',
    url: 'https://news.google.com/rss/search?q=when:24h+site:reuters.com&ceid=US:en&hl=en-US&gl=US',
    placement: 'world',
    enabled: true,
  },
];

export const PRESET_NEWS_SOURCES: NewsSourceConfig[] = [
  {
    id: 'kauppalehti-fi',
    name: 'Kauppalehti',
    shortName: 'KL',
    url: 'https://news.google.com/rss/search?q=when:24h+site:kauppalehti.fi&ceid=FI:fi&hl=fi&gl=FI',
    placement: 'finland',
    enabled: true,
  },
  {
    id: 'ilta-sanomat',
    name: 'Ilta-Sanomat',
    shortName: 'IS',
    url: 'https://www.is.fi/rss/tuoreimmat.xml',
    placement: 'finland',
    enabled: true,
  },
  {
    id: 'financial-times',
    name: 'Financial Times',
    shortName: 'FT',
    url: 'https://www.ft.com/rss/home',
    placement: 'europe',
    enabled: true,
  },
  {
    id: 'the-economist',
    name: 'The Economist',
    shortName: 'Economist',
    url: 'https://www.economist.com/latest/rss.xml',
    placement: 'world',
    enabled: true,
  },
  {
    id: 'hacker-news',
    name: 'Hacker News',
    shortName: 'HN',
    url: 'https://hnrss.org/frontpage?points=100',
    placement: 'lead',
    enabled: true,
  },
  {
    id: 'bloomberg-world',
    name: 'Bloomberg',
    shortName: 'Bloomberg',
    url: 'https://news.google.com/rss/search?q=when:24h+site:bloomberg.com&ceid=US:en&hl=en-US&gl=US',
    placement: 'world',
    enabled: true,
  },
  {
    id: 'nikkei-asia',
    name: 'Nikkei Asia',
    shortName: 'Nikkei Asia',
    url: 'https://news.google.com/rss/search?q=when:24h+site:asia.nikkei.com&ceid=US:en&hl=en-US&gl=US',
    placement: 'japan',
    enabled: true,
  },
];

/**
 * Pure helper: validates that a URL uses http(s) and does not point to a
 * loopback, link-local, or private network host.
 */
export function isSafePublicUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (!host || !host.includes('.')) return false;
    if (
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return false;
    }
    const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (ipv4) {
      const a = Number(ipv4[1]);
      const b = Number(ipv4[2]);
      if (a === 127 || a === 10 || a === 0) return false;
      if (a === 169 && b === 254) return false;
      if (a === 192 && b === 168) return false;
      if (a === 172 && b >= 16 && b <= 31) return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Pure helper: accepts either a direct RSS/Atom feed URL or a bare domain/homepage
 * (e.g. "kauppalehti.fi" or "https://www.economist.com") and normalizes it into
 * a safe live feed URL.
 */
export function normalizeNewsSourceUrl(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  if (!isSafePublicUrl(candidate)) return null;

  const parsed = new URL(candidate);
  const pathLower = parsed.pathname.toLowerCase();
  const isLikelyFeed =
    /rss|feed|atom|\.xml|\.json/i.test(pathLower) ||
    /rss|feed|atom/i.test(parsed.search) ||
    parsed.hostname.includes('hnrss.org') ||
    parsed.hostname.includes('news.google.com');

  if (isLikelyFeed) {
    return parsed.toString();
  }

  const host = parsed.hostname.replace(/^www\./i, '');
  if (!host || !host.includes('.')) return null;
  return `https://news.google.com/rss/search?q=when:24h+site:${encodeURIComponent(host)}&ceid=US:en&hl=en-US&gl=US`;
}

export const newsSourceConfigSchema = z.object({
  id: z.string().trim().min(1).max(64),
  name: z.string().trim().min(1, 'Source name is required').max(40),
  shortName: z.string().trim().min(1).max(20),
  url: z
    .string()
    .trim()
    .min(1)
    .max(500)
    .refine((v) => isSafePublicUrl(v), 'Enter a valid public feed URL or domain'),
  placement: z.enum(['lead', 'finland', 'europe', 'japan', 'world']),
  enabled: z.boolean(),
  priority: z.enum(['high', 'normal', 'low']).optional(),
});

export const tickerConfigSchema = z.object({
  symbol: z
    .string()
    .trim()
    .min(1, 'Symbol is required')
    .max(20, 'Symbol is too long')
    .regex(/^[A-Za-z0-9.^=/-]+$/, 'Use letters, numbers, dots, hyphens, /, ^, or ='),
  yahooSymbol: z
    .string()
    .trim()
    .min(1)
    .max(24)
    .regex(/^[A-Za-z0-9.^=/-]+$/),
  name: z.string().trim().min(1, 'Display name is required').max(40),
  exchange: z.string().trim().min(1, 'Exchange is required').max(12),
  enabled: z.boolean(),
});

export const userPreferencesSchema = z.object({
  locationName: z.string().trim().min(1).max(60),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  timezone: z.string().trim().min(1).max(60).default(HELSINKI_TIMEZONE),
  locationMode: z.enum(['auto', 'manual']).default('auto'),
  locationSource: z.enum(['gps', 'ip', 'manual', 'default']).optional(),
  electricityIncludeVat: z.boolean(),
  electricityVatRate: z.number().min(0).max(0.5),
  electricityUnit: z.enum(['c/kWh', 'EUR/kWh']),
  trainingDashboardUrl: z.string().trim().max(300).refine(
    (v) => v === '' || /^https?:\/\//i.test(v),
    'Must start with http:// or https://'
  ),
  flapNotesUrl: z.string().trim().max(300).refine(
    (v) => v === '' || /^https?:\/\//i.test(v),
    'Must start with http:// or https://'
  ),
  tasksBoardId: z.string().trim().max(64).default(''),
  showMarkets: z.boolean(),
  watchlistTickers: z.array(tickerConfigSchema).max(24),
  newsTopics: z.array(z.string().trim().min(1).max(40)).max(20),
  newsSources: z.array(newsSourceConfigSchema).max(30),
});

export const userPreferencesPatchSchema = userPreferencesSchema.partial();

export function getDefaultPreferences(): UserPreferences {
  const weather = getWeatherEnvDefaults();
  const elec = getElectricityEnvDefaults();
  const integ = getIntegrationEnvDefaults();

  return {
    locationName: weather.locationName,
    latitude: weather.latitude,
    longitude: weather.longitude,
    timezone: HELSINKI_TIMEZONE,
    locationMode: 'auto',
    locationSource: 'default',
    electricityIncludeVat: elec.includeVat,
    electricityVatRate: elec.vatRate,
    electricityUnit: 'c/kWh',
    trainingDashboardUrl: integ.trainingDashboardUrl,
    flapNotesUrl: integ.flapNotesPublicUrl,
    tasksBoardId: '',
    showMarkets: integ.showMarkets,
    watchlistTickers: DEFAULT_TICKERS.map((t) => ({ ...t })),
    newsTopics: [...DEFAULT_NEWS_TOPICS],
    newsSources: DEFAULT_NEWS_SOURCES.map((s) => ({ ...s })),
  };
}

export function parsePreferencesCookie(raw: string | undefined): Partial<UserPreferences> | null {
  if (!raw) return null;
  try {
    const decoded = decodeURIComponent(raw);
    const parsed = JSON.parse(decoded);
    const result = userPreferencesPatchSchema.safeParse(parsed);
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

export function mergePreferences(
  base: UserPreferences,
  override?: Partial<UserPreferences> | null
): UserPreferences {
  if (!override) return base;
  return {
    ...base,
    ...override,
    watchlistTickers: Array.isArray(override.watchlistTickers)
      ? override.watchlistTickers
      : base.watchlistTickers,
    newsTopics: Array.isArray(override.newsTopics)
      ? override.newsTopics
      : base.newsTopics,
    newsSources: Array.isArray(override.newsSources)
      ? override.newsSources
      : base.newsSources,
  };
}
