import { NextResponse } from 'next/server';
import { fetchElectricityBriefing } from '@/lib/integrations/electricity';
import { getEffectivePreferences } from '@/lib/preferences-server';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const prefs = await getEffectivePreferences();

    const vatParam = searchParams.get('vat');
    const unitParam = searchParams.get('unit');
    const effective = {
      ...prefs,
      electricityIncludeVat:
        vatParam === 'true' ? true : vatParam === 'false' ? false : prefs.electricityIncludeVat,
      electricityUnit:
        unitParam === 'EUR/kWh' || unitParam === 'eur'
          ? ('EUR/kWh' as const)
          : unitParam === 'c/kWh' || unitParam === 'cents'
            ? ('c/kWh' as const)
            : prefs.electricityUnit,
    };

    const data = await fetchElectricityBriefing(effective);
    return NextResponse.json(data);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to load electricity prices';
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
