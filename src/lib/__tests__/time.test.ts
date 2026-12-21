import { describe, expect, it } from 'vitest';
import {
  calculateSunTimes,
  floorToQuarterHour,
  formatLocalTime,
  getDayOfYear,
  getRemainingQuarterHourSlots,
  localDateTimeToUtc,
} from '@/lib/time';

describe('Helsinki time & 15-minute slot math', () => {
  it('floors arbitrary Helsinki timestamps to 15-minute boundaries', () => {
    const t = localDateTimeToUtc(2026, 12, 21, 6, 47, 'Europe/Helsinki');
    const floored = floorToQuarterHour(t, 'Europe/Helsinki');
    expect(formatLocalTime(floored, 'Europe/Helsinki')).toBe('06:45');
  });

  it('returns 69 slots from 06:45 through 23:45 inclusive', () => {
    const now = localDateTimeToUtc(2026, 12, 21, 6, 47, 'Europe/Helsinki');
    const slots = getRemainingQuarterHourSlots(now, 'Europe/Helsinki');
    expect(slots).toHaveLength(69);
    expect(formatLocalTime(slots[0], 'Europe/Helsinki')).toBe('06:45');
    expect(formatLocalTime(slots[slots.length - 1], 'Europe/Helsinki')).toBe('23:45');
  });

  it('returns 1 slot at 23:45', () => {
    const now = localDateTimeToUtc(2026, 12, 21, 23, 52, 'Europe/Helsinki');
    const slots = getRemainingQuarterHourSlots(now, 'Europe/Helsinki');
    expect(slots).toHaveLength(1);
    expect(formatLocalTime(slots[0], 'Europe/Helsinki')).toBe('23:45');
  });

  it('returns 96 slots at 00:00', () => {
    const now = localDateTimeToUtc(2026, 12, 21, 0, 0, 'Europe/Helsinki');
    const slots = getRemainingQuarterHourSlots(now, 'Europe/Helsinki');
    expect(slots).toHaveLength(96);
    expect(formatLocalTime(slots[0], 'Europe/Helsinki')).toBe('00:00');
    expect(formatLocalTime(slots[95], 'Europe/Helsinki')).toBe('23:45');
  });

  it('calculates Helsinki winter solstice sunrise/sunset and day-of-year', () => {
    const solstice = localDateTimeToUtc(2026, 12, 21, 12, 0, 'Europe/Helsinki');
    expect(getDayOfYear(solstice, 'Europe/Helsinki')).toBe(355);
    const sun = calculateSunTimes(solstice, 60.1699, 24.9384, 'Europe/Helsinki');
    expect(sun.sunrise).toMatch(/^09:\d{2}$/);
    expect(sun.sunset).toMatch(/^15:\d{2}$/);
  });
});
