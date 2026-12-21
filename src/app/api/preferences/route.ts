import { NextResponse } from 'next/server';
import {
  PREFERENCES_COOKIE_NAME,
  mergePreferences,
  userPreferencesPatchSchema,
} from '@/lib/preferences';
import { getEffectivePreferences } from '@/lib/preferences-server';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  const prefs = await getEffectivePreferences();
  return NextResponse.json(prefs);
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const parsed = userPreferencesPatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid preferences' },
        { status: 400 }
      );
    }

    const current = await getEffectivePreferences();
    const updated = mergePreferences(current, parsed.data);

    // Persist to Supabase when user is authenticated
    const supabase = await createClient();
    if (supabase) {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (user) {
        try {
          await supabase.from('user_settings').upsert(
            {
              user_id: user.id,
              location_name: updated.locationName,
              latitude: updated.latitude,
              longitude: updated.longitude,
              timezone: updated.timezone,
              location_mode: updated.locationMode,
              electricity_include_vat: updated.electricityIncludeVat,
              electricity_vat_rate: updated.electricityVatRate,
              electricity_unit: updated.electricityUnit,
              training_dashboard_url: updated.trainingDashboardUrl || null,
              flap_notes_url: updated.flapNotesUrl || null,
              tasks_board_id: updated.tasksBoardId || null,
              show_markets: updated.showMarkets,
              watchlist_tickers: updated.watchlistTickers,
              news_topics: updated.newsTopics,
              news_sources: updated.newsSources,
            },
            { onConflict: 'user_id' }
          );
        } catch {
          // Keep cookie persistence intact even if remote schema is temporarily unavailable
        }
      }
    }

    const response = NextResponse.json(updated);
    let cookiePayload = encodeURIComponent(JSON.stringify(updated));
    if (cookiePayload.length > 3600) {
      const compact = { ...updated, newsSources: undefined };
      cookiePayload = encodeURIComponent(JSON.stringify(compact));
    }
    response.cookies.set(PREFERENCES_COOKIE_NAME, cookiePayload, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 60 * 24 * 365,
    });

    return response;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to save preferences';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
