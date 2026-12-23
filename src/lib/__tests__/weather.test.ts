import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import {
  buildTomorrowForecast,
  type MetTimeseriesEntry,
} from '@/lib/integrations/weather';

function makeEntry(
  isoTime: string,
  tempC: number,
  options?: {
    windMs?: number;
    windDir?: number;
    humidity?: number;
    symbol1h?: string;
    precip1h?: number;
    symbol6h?: string;
    precip6h?: number;
  }
): MetTimeseriesEntry {
  return {
    time: isoTime,
    data: {
      instant: {
        details: {
          air_temperature: tempC,
          wind_speed: options?.windMs ?? 3.5,
          wind_from_direction: options?.windDir ?? 180,
          relative_humidity: options?.humidity ?? 75,
        },
      },
      ...(options?.symbol1h || options?.precip1h !== undefined
        ? {
            next_1_hours: {
              summary: options.symbol1h ? { symbol_code: options.symbol1h } : undefined,
              details:
                options.precip1h !== undefined
                  ? { precipitation_amount: options.precip1h }
                  : undefined,
            },
          }
        : {}),
      ...(options?.symbol6h || options?.precip6h !== undefined
        ? {
            next_6_hours: {
              summary: options.symbol6h ? { symbol_code: options.symbol6h } : undefined,
              details:
                options.precip6h !== undefined
                  ? { precipitation_amount: options.precip6h }
                  : undefined,
            },
          }
        : {}),
    },
  };
}

describe('buildTomorrowForecast', () => {
  it('filters tomorrow entries in Europe/Helsinki and computes min/max/midday/slots/summary', () => {
    // 2026-12-23 06:45Z = 2026-12-23 08:45 Europe/Helsinki (UTC+2)
    const now = new Date('2026-12-23T06:45:00Z');
    const series: MetTimeseriesEntry[] = [
      // Today (must be excluded)
      makeEntry('2026-12-23T10:00:00Z', -10, { symbol1h: 'snow', precip1h: 5.0 }),
      makeEntry('2026-12-23T21:00:00Z', -8, { symbol1h: 'cloudy', precip1h: 2.0 }),
      // Tomorrow: 2026-12-24 in Europe/Helsinki (starts 2026-12-23T22:00:00Z)
      makeEntry('2026-12-24T04:00:00Z', -4, { symbol1h: 'partlycloudy_day', precip1h: 0.0 }), // 06:00 local
      makeEntry('2026-12-24T07:00:00Z', -2, { symbol1h: 'partlycloudy_day', precip1h: 0.2 }), // 09:00 local
      makeEntry('2026-12-24T10:00:00Z', 1, {
        windMs: 4.2,
        windDir: 225,
        symbol1h: 'clearsky_day',
        precip1h: 0.0,
        symbol6h: 'clearsky_day',
        precip6h: 0.0,
      }), // 12:00 local (midday rep)
      makeEntry('2026-12-24T13:00:00Z', 2, { symbol1h: 'clearsky_day', precip1h: 0.0 }), // 15:00 local
      makeEntry('2026-12-24T16:00:00Z', 0, { symbol1h: 'fair_night', precip1h: 0.1 }), // 18:00 local
      makeEntry('2026-12-24T19:00:00Z', -1, { symbol1h: 'cloudy', precip1h: 0.2 }), // 21:00 local
    ];

    const tomorrow = buildTomorrowForecast(series, now, 60.1699, 24.9384, 'Europe/Helsinki');
    expect(tomorrow).toBeDefined();
    expect(tomorrow?.dayLabel).toBe('TOMORROW');
    expect(tomorrow?.dateIso).toBe('2026-12-24');
    expect(tomorrow?.headlineTempC).toBe(1);
    expect(tomorrow?.minTempC).toBe(-4);
    expect(tomorrow?.maxTempC).toBe(2);
    expect(tomorrow?.windDirection).toBe('SW');
    expect(tomorrow?.precipitationOutlookMm).toBe(0.5);
    expect(tomorrow?.conditionLabel).toBe('Clear sky');
    expect(tomorrow?.summary).toContain('tomorrow');
    expect(tomorrow?.slots.map((s) => s.label)).toEqual(['06:00', '12:00', '18:00', '21:00']);
    expect(tomorrow?.arcPoints.length).toBe(6);
  });

  it('sums mixed 1h and 6h precipitation without double-counting', () => {
    const now = new Date('2026-12-23T08:00:00Z');
    const series: MetTimeseriesEntry[] = [
      // 1h entry at 04:00Z with 1.0mm
      makeEntry('2026-12-24T04:00:00Z', 0, { precip1h: 1.0, precip6h: 5.0 }),
      // 6h-only entry 2 hours later (should be skipped to avoid double-counting)
      makeEntry('2026-12-24T06:00:00Z', 1, { precip6h: 4.0 }),
      // 6h-only entry 6 hours after last counted (should be included)
      makeEntry('2026-12-24T10:00:00Z', 2, { precip6h: 2.5 }),
    ];

    const tomorrow = buildTomorrowForecast(series, now, 60.1699, 24.9384, 'Europe/Helsinki');
    expect(tomorrow?.precipitationOutlookMm).toBe(3.5);
  });

  it('returns undefined when no entries exist for tomorrow', () => {
    const now = new Date('2026-12-23T08:00:00Z');
    const series: MetTimeseriesEntry[] = [
      makeEntry('2026-12-23T10:00:00Z', -1),
      makeEntry('2026-12-23T14:00:00Z', 0),
    ];

    expect(
      buildTomorrowForecast(series, now, 60.1699, 24.9384, 'Europe/Helsinki')
    ).toBeUndefined();
  });
});
