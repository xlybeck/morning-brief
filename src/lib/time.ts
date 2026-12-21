import { HELSINKI_TIMEZONE } from './config';

export interface LocalDateParts {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  hour: number; // 0-23
  minute: number; // 0-59
  second: number; // 0-59
  weekdayShort: string;
  monthShort: string;
  tzAbbr: string;
  isoDate: string; // YYYY-MM-DD
}

export function getLocalDateParts(
  date: Date = new Date(),
  timeZone: string = HELSINKI_TIMEZONE
): LocalDateParts {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    weekday: 'short',
    hour12: false,
    timeZoneName: 'short',
  });

  const parts = formatter.formatToParts(date);
  const map: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = part.value;
    }
  }

  const monthNames = [
    'JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN',
    'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC',
  ];
  const year = Number(map.year);
  const month = Number(map.month);
  const day = Number(map.day);
  const rawHour = Number(map.hour);
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(map.minute);
  const second = Number(map.second);

  const isoDate = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    weekdayShort: (map.weekday || '').toUpperCase().slice(0, 3),
    monthShort: monthNames[Math.max(0, Math.min(11, month - 1))],
    tzAbbr: map.timeZoneName || 'EET',
    isoDate,
  };
}

export function getTimezoneOffsetMinutes(
  date: Date,
  timeZone: string = HELSINKI_TIMEZONE
): number {
  const p = getLocalDateParts(date, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  const roundedUtc = Math.floor(date.getTime() / 1000) * 1000;
  return Math.round((asUtc - roundedUtc) / 60000);
}

/**
 * Converts a local wall-clock date/time in `timeZone` into a UTC Date.
 */
export function localDateTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string = HELSINKI_TIMEZONE
): Date {
  const guessUtcMs = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  const firstOffset = getTimezoneOffsetMinutes(new Date(guessUtcMs), timeZone);
  const adjustedMs = guessUtcMs - firstOffset * 60_000;
  const secondOffset = getTimezoneOffsetMinutes(new Date(adjustedMs), timeZone);
  return new Date(guessUtcMs - secondOffset * 60_000);
}

/**
 * Floors `date` down to the start of its current 15-minute slot in `timeZone`.
 */
export function floorToQuarterHour(
  date: Date = new Date(),
  timeZone: string = HELSINKI_TIMEZONE
): Date {
  const p = getLocalDateParts(date, timeZone);
  const flooredMin = Math.floor(p.minute / 15) * 15;
  return localDateTimeToUtc(p.year, p.month, p.day, p.hour, flooredMin, timeZone);
}

/**
 * Returns every 15-minute slot start Date from the current floored 15-minute slot
 * through 23:45 local time inclusive on the same local date.
 */
export function getRemainingQuarterHourSlots(
  now: Date = new Date(),
  timeZone: string = HELSINKI_TIMEZONE
): Date[] {
  const p = getLocalDateParts(now, timeZone);
  const start = floorToQuarterHour(now, timeZone);
  const end = localDateTimeToUtc(p.year, p.month, p.day, 23, 45, timeZone);

  const slots: Date[] = [];
  let cursorMs = start.getTime();
  const endMs = end.getTime();
  const stepMs = 15 * 60_000;

  while (cursorMs <= endMs) {
    slots.push(new Date(cursorMs));
    cursorMs += stepMs;
  }

  return slots;
}

export function formatLocalTime(
  dateInput: Date | string,
  timeZone: string = HELSINKI_TIMEZONE
): string {
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  const p = getLocalDateParts(date, timeZone);
  return `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
}

export function formatMastheadDate(
  date: Date = new Date(),
  timeZone: string = HELSINKI_TIMEZONE
): string {
  const p = getLocalDateParts(date, timeZone);
  const hh = String(p.hour).padStart(2, '0');
  const mm = String(p.minute).padStart(2, '0');
  return `${p.weekdayShort} ${p.day} ${p.monthShort} ${p.year} · ${hh}:${mm} ${p.tzAbbr}`;
}

export function getDayOfYear(
  date: Date = new Date(),
  timeZone: string = HELSINKI_TIMEZONE
): number {
  const p = getLocalDateParts(date, timeZone);
  const startOfYear = Date.UTC(p.year, 0, 1);
  const today = Date.UTC(p.year, p.month - 1, p.day);
  return Math.floor((today - startOfYear) / 86_400_000) + 1;
}

export function formatRelativeTime(
  dateInput: Date | string,
  now: Date = new Date()
): string {
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  const diffMs = Math.max(0, now.getTime() - date.getTime());
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay === 1) return 'Yesterday';
  return `${diffDay}d ago`;
}

/**
 * Computes approximate sunrise & sunset local HH:MM strings using NOAA solar geometry.
 * Gracefully handles Nordic polar night / midnight sun extremes.
 */
export function calculateSunTimes(
  date: Date,
  latitude: number,
  longitude: number,
  timeZone: string = HELSINKI_TIMEZONE
): { sunrise: string; sunset: string } {
  const dayOfYear = getDayOfYear(date, timeZone);
  const p = getLocalDateParts(date, timeZone);
  const offsetHours =
    getTimezoneOffsetMinutes(
      localDateTimeToUtc(p.year, p.month, p.day, 12, 0, timeZone),
      timeZone
    ) / 60;

  const rad = Math.PI / 180;
  const deg = 180 / Math.PI;

  const calcEvent = (isSunrise: boolean): string => {
    const gamma = (2 * Math.PI * (dayOfYear - 1 + (isSunrise ? 6 : 18) / 24)) / 365;
    const eqTime =
      229.18 *
      (0.000075 +
        0.001868 * Math.cos(gamma) -
        0.032077 * Math.sin(gamma) -
        0.014615 * Math.cos(2 * gamma) -
        0.040849 * Math.sin(2 * gamma));
    const decl =
      0.006918 -
      0.399912 * Math.cos(gamma) +
      0.070257 * Math.sin(gamma) -
      0.006758 * Math.cos(2 * gamma) +
      0.000907 * Math.sin(2 * gamma) -
      0.002697 * Math.cos(3 * gamma) +
      0.00148 * Math.sin(3 * gamma);

    const zenith = 90.833 * rad;
    const cosH =
      Math.cos(zenith) / (Math.cos(latitude * rad) * Math.cos(decl)) -
      Math.tan(latitude * rad) * Math.tan(decl);

    if (cosH > 1) return '--:--'; // Polar night
    if (cosH < -1) return isSunrise ? '00:00' : '23:59'; // Midnight sun

    const hourAngle = Math.acos(cosH) * deg;
    const solarMinutes = isSunrise
      ? 720 - 4 * (longitude + hourAngle) - eqTime
      : 720 - 4 * (longitude - hourAngle) - eqTime;

    const localMinutes = ((Math.round(solarMinutes + offsetHours * 60) % 1440) + 1440) % 1440;
    const hh = String(Math.floor(localMinutes / 60)).padStart(2, '0');
    const mm = String(localMinutes % 60).padStart(2, '0');
    return `${hh}:${mm}`;
  };

  return {
    sunrise: calcEvent(true),
    sunset: calcEvent(false),
  };
}
