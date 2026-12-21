import 'server-only';
import { HELSINKI_TIMEZONE, getElectricityEnvDefaults, isModuleMock } from '@/lib/config';
import { finalizeElectricityBriefing, getMockElectricity } from '@/lib/mocks/morningData';
import { floorToQuarterHour, formatLocalTime, getLocalDateParts } from '@/lib/time';
import { createAdminClient } from '@/lib/supabase/admin';
import type { ElectricityBriefing, ElectricitySlot, UserPreferences } from '@/types/briefing';

export interface RawQuarterPrice {
  slotStart: string;
  slotEnd: string;
  priceCentsNoVat: number;
  priceCentsInclVat: number;
}

/**
 * Pure helper (exported for unit tests): filters raw 15-min spot prices strictly
 * from the current floored 15-minute slot in `timeZone` through 23:45 local time.
 */
export function filterRemainingTodaySlots(
  rawPrices: RawQuarterPrice[],
  now: Date,
  timeZone: string = HELSINKI_TIMEZONE
): ElectricitySlot[] {
  const todayIso = getLocalDateParts(now, timeZone).isoDate;
  const currentSlotMs = floorToQuarterHour(now, timeZone).getTime();

  const seen = new Set<number>();
  const filtered: ElectricitySlot[] = [];

  for (const row of rawPrices) {
    const startDate = new Date(row.slotStart);
    const startMs = startDate.getTime();
    if (!Number.isFinite(startMs)) continue;
    if (seen.has(startMs)) continue;

    const rowDateIso = getLocalDateParts(startDate, timeZone).isoDate;
    if (rowDateIso !== todayIso) continue;
    if (startMs < currentSlotMs) continue;

    seen.add(startMs);
    const endDate = row.slotEnd ? new Date(row.slotEnd) : new Date(startMs + 15 * 60_000);
    filtered.push({
      slotStart: startDate.toISOString(),
      slotEnd: endDate.toISOString(),
      timeLabel: formatLocalTime(startDate, timeZone),
      endTimeLabel: formatLocalTime(endDate, timeZone),
      priceCentsNoVat: Math.round(row.priceCentsNoVat * 100) / 100,
      priceCentsInclVat: Math.round(row.priceCentsInclVat * 100) / 100,
      isCurrent: false,
      isLowest: false,
      isPeak: false,
      inLowestWindow: false,
    });
  }

  filtered.sort((a, b) => new Date(a.slotStart).getTime() - new Date(b.slotStart).getTime());
  return filtered;
}

async function fetchFromPorssisahkoV2(vatRate: number): Promise<RawQuarterPrice[]> {
  const res = await fetch('https://api.porssisahko.net/v2/latest-prices.json', {
    next: { revalidate: 900 },
    signal: AbortSignal.timeout(7000),
  });
  if (!res.ok) {
    throw new Error('Electricity spot prices are temporarily unavailable.');
  }
  const json = (await res.json()) as {
    prices?: Array<{ price: number; startDate: string; endDate?: string }>;
  };
  const prices = json.prices ?? [];
  if (prices.length === 0) {
    throw new Error('Electricity spot prices are temporarily unavailable.');
  }

  return prices.map((p) => {
    const startMs = new Date(p.startDate).getTime();
    const endIso = p.endDate || new Date(startMs + 15 * 60_000).toISOString();
    // Pörssisähkö returns snt/kWh incl. Finnish VAT (25.5%)
    const inclVat = Number(p.price);
    const noVat = inclVat / (1 + vatRate);
    return {
      slotStart: new Date(startMs).toISOString(),
      slotEnd: endIso,
      priceCentsNoVat: noVat,
      priceCentsInclVat: inclVat,
    };
  });
}

async function fetchFromSpotHinta(vatRate: number): Promise<RawQuarterPrice[]> {
  const res = await fetch(
    'https://api.spot-hinta.fi/TodayAndDayForward?priceResolution=15&region=FI',
    {
      next: { revalidate: 900 },
      signal: AbortSignal.timeout(7000),
    }
  );
  if (!res.ok) {
    throw new Error('Electricity spot prices are temporarily unavailable.');
  }
  const rows = (await res.json()) as Array<{
    DateTime: string;
    PriceNoTax: number; // EUR/kWh
    PriceWithTax: number; // EUR/kWh
  }>;
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error('Electricity spot prices are temporarily unavailable.');
  }

  return rows.map((r) => {
    const startMs = new Date(r.DateTime).getTime();
    const noVatCents = Number(r.PriceNoTax) * 100;
    const inclVatCents =
      typeof r.PriceWithTax === 'number'
        ? Number(r.PriceWithTax) * 100
        : noVatCents * (1 + vatRate);
    return {
      slotStart: new Date(startMs).toISOString(),
      slotEnd: new Date(startMs + 15 * 60_000).toISOString(),
      priceCentsNoVat: noVatCents,
      priceCentsInclVat: inclVatCents,
    };
  });
}

async function cachePricesInSupabase(rows: RawQuarterPrice[], source: string) {
  const admin = createAdminClient();
  if (!admin || rows.length === 0) return;

  try {
    await admin.from('electricity_prices_cache').upsert(
      rows.map((r) => ({
        slot_start: r.slotStart,
        slot_end: r.slotEnd,
        region: 'FI',
        price_cents_kwh_no_vat: r.priceCentsNoVat,
        price_cents_kwh_incl_vat: r.priceCentsInclVat,
        source,
        fetched_at: new Date().toISOString(),
      })),
      { onConflict: 'slot_start' }
    );
  } catch {
    // Non-blocking cache write
  }
}

export async function fetchElectricityBriefing(
  prefs: UserPreferences,
  now: Date = new Date()
): Promise<ElectricityBriefing> {
  if (isModuleMock('electricity')) {
    return getMockElectricity(prefs, now);
  }

  const env = getElectricityEnvDefaults();
  const vatRate = prefs.electricityVatRate ?? env.vatRate;
  const tz = prefs.timezone || HELSINKI_TIMEZONE;
  const todayIso = getLocalDateParts(now, tz).isoDate;

  let rawPrices: RawQuarterPrice[] = [];
  let source = 'Spot Market';

  try {
    rawPrices = await fetchFromPorssisahkoV2(vatRate);
  } catch {
    source = 'Spot Market';
    rawPrices = await fetchFromSpotHinta(vatRate);
  }

  // Persist opportunistically when Supabase admin is configured
  void cachePricesInSupabase(rawPrices, source);

  const slots = filterRemainingTodaySlots(rawPrices, now, tz);

  return finalizeElectricityBriefing(slots, {
    region: 'FI',
    source,
    dateLabel: todayIso,
    vatRate,
    includeVatDefault: prefs.electricityIncludeVat,
    unitDefault: prefs.electricityUnit,
    fetchedAt: now.toISOString(),
    isMock: false,
  });
}
