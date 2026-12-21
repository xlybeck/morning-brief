import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { filterRemainingTodaySlots, type RawQuarterPrice } from '@/lib/integrations/electricity';
import { finalizeElectricityBriefing } from '@/lib/mocks/morningData';
import { localDateTimeToUtc } from '@/lib/time';

describe('electricity 15-min filtering and analytics', () => {
  it('excludes past slots and tomorrow slots, keeping only current slot through 23:45', () => {
    const now = localDateTimeToUtc(2026, 12, 21, 22, 34, 'Europe/Helsinki');
    const makeSlot = (day: number, h: number, m: number, price: number): RawQuarterPrice => {
      const start = localDateTimeToUtc(2026, 12, day, h, m, 'Europe/Helsinki');
      const end = new Date(start.getTime() + 15 * 60_000);
      return {
        slotStart: start.toISOString(),
        slotEnd: end.toISOString(),
        priceCentsNoVat: price,
        priceCentsInclVat: price * 1.255,
      };
    };

    const raw = [
      makeSlot(21, 22, 15, 10), // Past -> excluded
      makeSlot(21, 22, 30, 8),  // Current -> included
      makeSlot(21, 22, 45, 2),
      makeSlot(21, 23, 0, -1),  // Negative spot price -> supported
      makeSlot(21, 23, 15, 1),
      makeSlot(21, 23, 30, 2),
      makeSlot(21, 23, 45, 15), // Peak
      makeSlot(22, 0, 0, 4),    // Tomorrow -> excluded
    ];

    const filtered = filterRemainingTodaySlots(raw, now, 'Europe/Helsinki');
    expect(filtered.map((s) => s.timeLabel)).toEqual([
      '22:30',
      '22:45',
      '23:00',
      '23:15',
      '23:30',
      '23:45',
    ]);

    const briefing = finalizeElectricityBriefing(filtered, {
      region: 'FI',
      source: 'test',
      dateLabel: '2026-12-21',
      vatRate: 0.255,
      includeVatDefault: true,
      unitDefault: 'c/kWh',
      fetchedAt: now.toISOString(),
      isMock: false,
    });

    expect(briefing.windowStartLabel).toBe('22:30');
    expect(briefing.windowEndLabel).toBe('23:45');
    expect(briefing.lowestSlot?.timeLabel).toBe('23:00');
    expect(briefing.lowestSlot?.priceCentsNoVat).toBe(-1);
    expect(briefing.peakSlot?.timeLabel).toBe('23:45');
    expect(briefing.lowestWindow?.startLabel).toBe('22:45');
    expect(briefing.lowestWindow?.endLabel).toBe('23:45');
  });
});
