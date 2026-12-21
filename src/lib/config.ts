export const HELSINKI_TIMEZONE = 'Europe/Helsinki';

export function isMockMode(): boolean {
  const val = process.env.USE_MOCK_DATA?.trim().toLowerCase();
  if (val === 'true' || val === '1' || val === 'yes') return true;
  if (val === 'false' || val === '0' || val === 'no') return false;
  // Default safely to mock preview when Supabase isn't configured yet
  return !hasSupabaseConfig();
}

export type LiveModuleKey =
  | 'news'
  | 'weather'
  | 'todos'
  | 'training'
  | 'workspace'
  | 'markets'
  | 'electricity';

const DEFAULT_LIVE_MODULES: ReadonlySet<LiveModuleKey> = new Set([
  'news',
  'weather',
  'todos',
  'training',
  'workspace',
  'markets',
  'electricity',
]);

export function isModuleMock(module: LiveModuleKey): boolean {
  if (!isMockMode()) return false;
  const override = process.env.LIVE_MODULES;
  if (override !== undefined) {
    const enabled = new Set(
      override
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)
    );
    return !enabled.has(module);
  }
  return !DEFAULT_LIVE_MODULES.has(module);
}

export function hasSupabaseConfig(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return Boolean(url && key);
}

export function hasSupabaseAdminConfig(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
  );
}

export function getPublicSiteUrl(): string {
  return process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
}

const DEFAULT_WEATHER_USER_AGENT =
  'MorningEdition/1.0 (https://github.com/xlybeck/morning-brief)';

export function getWeatherEnvDefaults() {
  const lat = Number(process.env.WEATHER_LAT ?? 60.1699);
  const lon = Number(process.env.WEATHER_LON ?? 24.9384);
  const rawUa = process.env.WEATHER_USER_AGENT?.trim();
  const userAgent =
    rawUa && !/example\.com/i.test(rawUa) ? rawUa : DEFAULT_WEATHER_USER_AGENT;
  return {
    locationName: process.env.WEATHER_LOCATION_NAME?.trim() || 'Helsinki',
    latitude: Number.isFinite(lat) ? lat : 60.1699,
    longitude: Number.isFinite(lon) ? lon : 24.9384,
    userAgent,
  };
}

export function getElectricityEnvDefaults() {
  const includeVatRaw = process.env.NEXT_PUBLIC_ELECTRICITY_INCLUDE_VAT;
  const includeVat = includeVatRaw ? includeVatRaw.toLowerCase() !== 'false' : true;
  const vatRate = Number(process.env.ELECTRICITY_VAT_RATE ?? 0.255);
  return {
    includeVat,
    vatRate: Number.isFinite(vatRate) && vatRate >= 0 && vatRate <= 0.5 ? vatRate : 0.255,
    entsoeApiKey: process.env.ENTSOE_API_KEY?.trim() || '',
  };
}

export function getIntegrationEnvDefaults() {
  return {
    flapNotesApiUrl: process.env.FLAP_NOTES_API_URL?.trim() || '',
    flapNotesApiKey: process.env.FLAP_NOTES_API_KEY?.trim() || '',
    flapNotesPublicUrl: process.env.NEXT_PUBLIC_FLAP_NOTES_URL?.trim() || '',
    trainingDashboardUrl:
      process.env.NEXT_PUBLIC_TRAINING_DASHBOARD_URL?.trim() ||
      'https://training.example.com',
    trainingWebhookUrl: process.env.TRAINING_WEBHOOK_URL?.trim() || '',
    showMarkets:
      (process.env.NEXT_PUBLIC_SHOW_MARKETS ?? 'true').toLowerCase() !== 'false',
  };
}
