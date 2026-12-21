import 'server-only';
import { cookies } from 'next/headers';
import {
  PREFERENCES_COOKIE_NAME,
  getDefaultPreferences,
  mergePreferences,
  parsePreferencesCookie,
} from '@/lib/preferences';
import { createClient } from '@/lib/supabase/server';
import type { TickerConfig, UserPreferences } from '@/types/briefing';

export async function getEffectivePreferences(): Promise<UserPreferences> {
  const defaults = getDefaultPreferences();

  // 1. Check cookie override (instant mock-mode & SSR continuity)
  const cookieStore = await cookies();
  const cookieOverride = parsePreferencesCookie(
    cookieStore.get(PREFERENCES_COOKIE_NAME)?.value
  );

  // 2. Check authenticated Supabase user_settings row
  const supabase = await createClient();
  if (!supabase) {
    return mergePreferences(defaults, cookieOverride);
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return mergePreferences(defaults, cookieOverride);
  }

  const { data } = await supabase
    .from('user_settings')
    .select('*')
    .eq('user_id', user.id)
    .maybeSingle();

  if (!data) {
    return mergePreferences(defaults, cookieOverride);
  }

  const dbPrefs: Partial<UserPreferences> = {
    locationName: data.location_name ?? defaults.locationName,
    latitude: Number(data.latitude ?? defaults.latitude),
    longitude: Number(data.longitude ?? defaults.longitude),
    timezone: data.timezone ?? defaults.timezone,
    electricityIncludeVat: Boolean(
      data.electricity_include_vat ?? defaults.electricityIncludeVat
    ),
    electricityVatRate: Number(data.electricity_vat_rate ?? defaults.electricityVatRate),
    electricityUnit: data.electricity_unit === 'EUR/kWh' ? 'EUR/kWh' : 'c/kWh',
    trainingDashboardUrl: data.training_dashboard_url ?? defaults.trainingDashboardUrl,
    flapNotesUrl: data.flap_notes_url ?? defaults.flapNotesUrl,
    showMarkets: Boolean(data.show_markets ?? defaults.showMarkets),
    watchlistTickers: Array.isArray(data.watchlist_tickers)
      ? (data.watchlist_tickers as TickerConfig[])
      : defaults.watchlistTickers,
  };

  return mergePreferences(defaults, dbPrefs);
}
