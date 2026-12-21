import 'server-only';
import { cookies, headers } from 'next/headers';
import { HELSINKI_TIMEZONE } from '@/lib/config';
import {
  PREFERENCES_COOKIE_NAME,
  getDefaultPreferences,
  mergePreferences,
  parsePreferencesCookie,
} from '@/lib/preferences';
import { createClient } from '@/lib/supabase/server';
import type { NewsSourceConfig, TickerConfig, UserPreferences } from '@/types/briefing';

function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function readVercelIpLocation(hdrs: Headers): Partial<UserPreferences> | null {
  const latRaw = hdrs.get('x-vercel-ip-latitude');
  const lonRaw = hdrs.get('x-vercel-ip-longitude');
  if (!latRaw || !lonRaw) return null;

  const lat = Number(latRaw);
  const lon = Number(lonRaw);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    lat < -90 ||
    lat > 90 ||
    lon < -180 ||
    lon > 180
  ) {
    return null;
  }

  let city = 'Local Area';
  const cityRaw = hdrs.get('x-vercel-ip-city');
  if (cityRaw) {
    try {
      const decoded = decodeURIComponent(cityRaw).trim();
      if (decoded) city = decoded;
    } catch {
      const trimmed = cityRaw.trim();
      if (trimmed) city = trimmed;
    }
  }

  const tzRaw = hdrs.get('x-vercel-ip-timezone')?.trim();
  const timezone = tzRaw && isValidTimeZone(tzRaw) ? tzRaw : HELSINKI_TIMEZONE;

  return {
    locationName: city,
    latitude: Math.round(lat * 10000) / 10000,
    longitude: Math.round(lon * 10000) / 10000,
    timezone,
    locationSource: 'ip',
  };
}

async function resolveLocation(
  base: UserPreferences,
  cookieOverride: Partial<UserPreferences> | null
): Promise<UserPreferences> {
  if (base.locationMode === 'manual') {
    return { ...base, locationSource: 'manual' };
  }

  if (
    cookieOverride?.locationSource === 'gps' &&
    typeof cookieOverride.latitude === 'number' &&
    typeof cookieOverride.longitude === 'number'
  ) {
    return {
      ...base,
      locationName: cookieOverride.locationName || base.locationName,
      latitude: cookieOverride.latitude,
      longitude: cookieOverride.longitude,
      timezone:
        cookieOverride.timezone && isValidTimeZone(cookieOverride.timezone)
          ? cookieOverride.timezone
          : base.timezone,
      locationSource: 'gps',
    };
  }

  let ipLoc: Partial<UserPreferences> | null = null;
  try {
    const hdrs = await headers();
    ipLoc = readVercelIpLocation(hdrs);
  } catch {
    ipLoc = null;
  }

  if (ipLoc) {
    return mergePreferences(base, ipLoc);
  }

  return { ...base, locationSource: 'default' };
}

export async function getEffectivePreferences(): Promise<UserPreferences> {
  const defaults = getDefaultPreferences();

  // 1. Check cookie override (instant continuity + GPS selection)
  const cookieStore = await cookies();
  const cookieOverride = parsePreferencesCookie(
    cookieStore.get(PREFERENCES_COOKIE_NAME)?.value
  );

  // 2. Check authenticated Supabase user_settings row
  const supabase = await createClient();
  if (!supabase) {
    const merged = mergePreferences(defaults, cookieOverride);
    return resolveLocation(merged, cookieOverride);
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    const merged = mergePreferences(defaults, cookieOverride);
    return resolveLocation(merged, cookieOverride);
  }

  const { data } = await supabase
    .from('user_settings')
    .select('*')
    .eq('user_id', user.id)
    .maybeSingle();

  if (!data) {
    const merged = mergePreferences(defaults, cookieOverride);
    return resolveLocation(merged, cookieOverride);
  }

  const dbPrefs: Partial<UserPreferences> = {
    locationName: data.location_name ?? defaults.locationName,
    latitude: Number(data.latitude ?? defaults.latitude),
    longitude: Number(data.longitude ?? defaults.longitude),
    timezone: data.timezone ?? defaults.timezone,
    locationMode: data.location_mode === 'manual' ? 'manual' : 'auto',
    electricityIncludeVat: Boolean(
      data.electricity_include_vat ?? defaults.electricityIncludeVat
    ),
    electricityVatRate: Number(data.electricity_vat_rate ?? defaults.electricityVatRate),
    electricityUnit: data.electricity_unit === 'EUR/kWh' ? 'EUR/kWh' : 'c/kWh',
    trainingDashboardUrl: data.training_dashboard_url ?? defaults.trainingDashboardUrl,
    flapNotesUrl: data.flap_notes_url ?? defaults.flapNotesUrl,
    tasksBoardId: data.tasks_board_id ?? defaults.tasksBoardId,
    showMarkets: Boolean(data.show_markets ?? defaults.showMarkets),
    watchlistTickers: Array.isArray(data.watchlist_tickers)
      ? (data.watchlist_tickers as TickerConfig[])
      : defaults.watchlistTickers,
    newsTopics:
      Array.isArray(data.news_topics) && data.news_topics.length > 0
        ? (data.news_topics as string[])
        : defaults.newsTopics,
    newsSources:
      Array.isArray(data.news_sources) && data.news_sources.length > 0
        ? (data.news_sources as NewsSourceConfig[])
        : defaults.newsSources,
  };

  const merged = mergePreferences(defaults, dbPrefs);
  return resolveLocation(merged, cookieOverride);
}
