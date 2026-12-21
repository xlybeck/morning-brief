import { z } from 'zod';
import {
  HELSINKI_TIMEZONE,
  getElectricityEnvDefaults,
  getIntegrationEnvDefaults,
  getWeatherEnvDefaults,
} from './config';
import type { TickerConfig, UserPreferences } from '@/types/briefing';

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
  };
}
