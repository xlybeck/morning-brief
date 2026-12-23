import 'server-only';
import { getWeatherEnvDefaults, isModuleMock } from '@/lib/config';
import { getMockWeather } from '@/lib/mocks/morningData';
import { calculateSunTimes, formatLocalTime, getLocalDateParts, localDateTimeToUtc } from '@/lib/time';
import type {
  UserPreferences,
  WeatherBriefing,
  WeatherDayForecast,
  WeatherHourSlot,
  WeatherSymbolKey,
} from '@/types/briefing';

export interface MetTimeseriesEntry {
  time: string;
  data: {
    instant: {
      details: {
        air_temperature?: number;
        wind_speed?: number;
        wind_from_direction?: number;
        relative_humidity?: number;
      };
    };
    next_1_hours?: {
      summary?: { symbol_code?: string };
      details?: { precipitation_amount?: number };
    };
    next_6_hours?: {
      summary?: { symbol_code?: string };
      details?: { precipitation_amount?: number };
    };
  };
}

interface MetResponse {
  properties?: {
    meta?: { updated_at?: string };
    timeseries?: MetTimeseriesEntry[];
  };
}

function mapSymbolCode(code?: string): { key: WeatherSymbolKey; label: string } {
  const c = (code || '').toLowerCase();
  if (c.includes('thunder')) return { key: 'thunder', label: 'Thunderstorms' };
  if (c.includes('sleet')) return { key: 'sleet', label: 'Sleet' };
  if (c.includes('snow')) return { key: 'snow', label: 'Snow' };
  if (c.includes('rain') || c.includes('drizzle') || c.includes('showers')) {
    return { key: 'rain', label: 'Rain' };
  }
  if (c.includes('fog')) return { key: 'fog', label: 'Fog' };
  if (c.includes('clearsky')) {
    return c.includes('night')
      ? { key: 'clear_night', label: 'Clear sky' }
      : { key: 'clear_day', label: 'Clear sky' };
  }
  if (c.includes('fair') || c.includes('partlycloudy')) {
    return c.includes('night')
      ? { key: 'partly_cloudy_night', label: 'Partly cloudy' }
      : { key: 'partly_cloudy_day', label: 'Partly cloudy' };
  }
  return { key: 'cloudy', label: 'Overcast' };
}

function degreesToCompass(deg?: number): string {
  if (typeof deg !== 'number' || !Number.isFinite(deg)) return 'N';
  const dirs = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  const idx = Math.round(((deg % 360) + 360) % 360 / 22.5) % 16;
  return dirs[idx];
}

function computeFeelsLike(tempC: number, windMs: number): number {
  const windKmh = windMs * 3.6;
  if (tempC <= 10 && windKmh > 4.8) {
    return Math.round(
      13.12 + 0.6215 * tempC - 11.37 * Math.pow(windKmh, 0.16) + 0.3965 * tempC * Math.pow(windKmh, 0.16)
    );
  }
  return Math.round(tempC);
}

function buildNaturalSummary(
  minT: number,
  maxT: number,
  windMs: number,
  windDir: string,
  precipMm: number,
  conditionLabel: string,
  dayWord: 'today' | 'tomorrow' = 'today'
): string {
  const windDesc =
    windMs < 2 ? 'calm air' : windMs < 5 ? 'a light breeze' : windMs < 9 ? 'a moderate breeze' : 'brisk wind';
  const precipDesc =
    precipMm >= 2
      ? `expect about ${precipMm.toFixed(1)} mm of precipitation`
      : precipMm > 0.2
        ? 'light passing precipitation possible'
        : dayWord === 'tomorrow'
          ? 'staying mostly dry'
          : 'staying mostly dry through the evening';
  const rangeStr =
    minT === maxT ? `holding near ${minT}°C` : `ranging between ${minT}°C and ${maxT}°C`;
  return `${conditionLabel} ${dayWord}, ${rangeStr}. ${windDesc.charAt(0).toUpperCase() + windDesc.slice(1)} from the ${windDir} at ${windMs.toFixed(1)} m/s, ${precipDesc}.`;
}

/**
 * Pure helper (exported for unit tests): extracts tomorrow's local-day forecast
 * from the MET Norway timeseries already fetched for Today.
 */
export function buildTomorrowForecast(
  series: MetTimeseriesEntry[],
  now: Date,
  lat: number,
  lon: number,
  tz: string
): WeatherDayForecast | undefined {
  const todayParts = getLocalDateParts(now, tz);
  const tomorrowNoonUtc = new Date(
    localDateTimeToUtc(todayParts.year, todayParts.month, todayParts.day, 12, 0, tz).getTime() +
      24 * 3_600_000
  );
  const tomorrowParts = getLocalDateParts(tomorrowNoonUtc, tz);

  const dayEntries = series.filter(
    (entry) => getLocalDateParts(new Date(entry.time), tz).isoDate === tomorrowParts.isoDate
  );
  if (dayEntries.length === 0) return undefined;

  const entryHour = (entry: MetTimeseriesEntry) => {
    const p = getLocalDateParts(new Date(entry.time), tz);
    return p.hour + p.minute / 60;
  };

  // Pick daytime representative closest to 12:00 local time
  const representative = dayEntries.reduce((best, entry) => {
    const bestDist = Math.abs(entryHour(best) - 12);
    const curDist = Math.abs(entryHour(entry) - 12);
    return curDist < bestDist ? entry : best;
  }, dayEntries[0]);

  const repDetails = representative.data.instant.details;
  const headlineTempC = Math.round(repDetails.air_temperature ?? 0);
  const windSpeedMs = Math.round((repDetails.wind_speed ?? 0) * 10) / 10;
  const windDirection = degreesToCompass(repDetails.wind_from_direction);
  const humidityPct = Math.round(repDetails.relative_humidity ?? 0);
  const feelsLikeC = computeFeelsLike(headlineTempC, windSpeedMs);

  const symbolCode =
    representative.data.next_6_hours?.summary?.symbol_code ||
    representative.data.next_1_hours?.summary?.symbol_code ||
    'cloudy';
  const mappedSymbol = mapSymbolCode(symbolCode);

  const temps = dayEntries
    .map((s) => s.data.instant.details.air_temperature)
    .filter((v): v is number => typeof v === 'number');
  const minTempC = temps.length > 0 ? Math.round(Math.min(...temps)) : headlineTempC;
  const maxTempC = temps.length > 0 ? Math.round(Math.max(...temps)) : headlineTempC;

  // Sum precipitation without double-counting 1h and 6h windows
  let precipTotal = 0;
  let lastCountedMs = -Infinity;
  for (const s of dayEntries) {
    const entryMs = new Date(s.time).getTime();
    const p1 = s.data.next_1_hours?.details?.precipitation_amount;
    if (typeof p1 === 'number') {
      precipTotal += p1;
      lastCountedMs = entryMs;
      continue;
    }
    const p6 = s.data.next_6_hours?.details?.precipitation_amount;
    if (typeof p6 === 'number' && entryMs - lastCountedMs >= 5 * 3_600_000) {
      precipTotal += p6;
      lastCountedMs = entryMs;
    }
  }
  const precipitationOutlookMm = Math.round(precipTotal * 10) / 10;

  // Pick up to 4 unique slots closest to [06:00, 12:00, 18:00, 21:00]
  const targetHours = [6, 12, 18, 21];
  const chosenTimes = new Set<string>();
  const pickedEntries: MetTimeseriesEntry[] = [];
  for (const target of targetHours) {
    const available = dayEntries.filter((e) => !chosenTimes.has(e.time));
    if (available.length === 0) break;
    const closest = available.reduce((best, entry) =>
      Math.abs(entryHour(entry) - target) < Math.abs(entryHour(best) - target)
        ? entry
        : best
    );
    chosenTimes.add(closest.time);
    pickedEntries.push(closest);
  }
  pickedEntries.sort(
    (a, b) => new Date(a.time).getTime() - new Date(b.time).getTime()
  );

  const slots: WeatherHourSlot[] = pickedEntries.map((s) => ({
    isoTime: s.time,
    label: formatLocalTime(s.time, tz),
    temperatureC: Math.round(s.data.instant.details.air_temperature ?? headlineTempC),
    symbol: mapSymbolCode(
      s.data.next_1_hours?.summary?.symbol_code ||
        s.data.next_6_hours?.summary?.symbol_code
    ).key,
    precipitationMm:
      Math.round(
        (s.data.next_1_hours?.details?.precipitation_amount ??
          s.data.next_6_hours?.details?.precipitation_amount ??
          0) * 10
      ) / 10,
    windSpeedMs: Math.round((s.data.instant.details.wind_speed ?? 0) * 10) / 10,
  }));

  // Sample up to 8 evenly spaced arc points across tomorrow
  let arcEntries: MetTimeseriesEntry[];
  if (dayEntries.length <= 8) {
    arcEntries = dayEntries;
  } else {
    arcEntries = [];
    for (let i = 0; i < 8; i++) {
      const idx = Math.round((i / 7) * (dayEntries.length - 1));
      arcEntries.push(dayEntries[idx]);
    }
  }
  const arcPoints = arcEntries.map((s) => ({
    label: formatLocalTime(s.time, tz),
    tempC: Math.round((s.data.instant.details.air_temperature ?? headlineTempC) * 10) / 10,
  }));

  const { sunrise, sunset } = calculateSunTimes(tomorrowNoonUtc, lat, lon, tz);

  return {
    dayLabel: 'TOMORROW',
    dateIso: tomorrowParts.isoDate,
    headlineTempC,
    feelsLikeC,
    minTempC,
    maxTempC,
    windSpeedMs,
    windDirection,
    humidityPct,
    precipitationOutlookMm,
    symbol: mappedSymbol.key,
    conditionLabel: mappedSymbol.label,
    summary: buildNaturalSummary(
      minTempC,
      maxTempC,
      windSpeedMs,
      windDirection,
      precipitationOutlookMm,
      mappedSymbol.label,
      'tomorrow'
    ),
    sunrise,
    sunset,
    slots,
    arcPoints,
  };
}

export async function fetchWeatherBriefing(
  prefs: UserPreferences,
  now: Date = new Date()
): Promise<WeatherBriefing> {
  if (isModuleMock('weather')) {
    return { ...getMockWeather(prefs, now), locationSource: prefs.locationSource };
  }

  const env = getWeatherEnvDefaults();
  const lat = Math.round(prefs.latitude * 10000) / 10000;
  const lon = Math.round(prefs.longitude * 10000) / 10000;
  const url = `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${lat}&lon=${lon}`;

  const res = await fetch(url, {
    headers: {
      'User-Agent': env.userAgent,
      Accept: 'application/json',
    },
    next: { revalidate: 900 },
    signal: AbortSignal.timeout(7000),
  });

  if (!res.ok) {
    throw new Error('Weather forecast is temporarily unavailable.');
  }

  const json = (await res.json()) as MetResponse;
  const series = json.properties?.timeseries ?? [];
  if (series.length === 0) {
    throw new Error('Weather forecast is temporarily unavailable.');
  }

  const tz = prefs.timezone || 'Europe/Helsinki';
  const nowMs = now.getTime();
  const startIndex = Math.max(
    0,
    series.findIndex((entry) => new Date(entry.time).getTime() >= nowMs - 30 * 60_000)
  );
  const current = series[startIndex] || series[0];
  const next24 = series.slice(startIndex, startIndex + 24);

  const curDetails = current.data.instant.details;
  const currentTempC = Math.round(curDetails.air_temperature ?? 0);
  const windSpeedMs = Math.round((curDetails.wind_speed ?? 0) * 10) / 10;
  const windDirection = degreesToCompass(curDetails.wind_from_direction);
  const humidityPct = Math.round(curDetails.relative_humidity ?? 0);
  const feelsLikeC = computeFeelsLike(currentTempC, windSpeedMs);

  const symbolCode =
    current.data.next_1_hours?.summary?.symbol_code ||
    current.data.next_6_hours?.summary?.symbol_code ||
    'cloudy';
  const mappedSymbol = mapSymbolCode(symbolCode);

  const temps = next24
    .map((s) => s.data.instant.details.air_temperature)
    .filter((v): v is number => typeof v === 'number');
  const minTempC = temps.length > 0 ? Math.round(Math.min(...temps)) : currentTempC;
  const maxTempC = temps.length > 0 ? Math.round(Math.max(...temps)) : currentTempC;

  const precipTotal = next24.slice(0, 12).reduce((acc, s) => {
    const p = s.data.next_1_hours?.details?.precipitation_amount ?? 0;
    return acc + p;
  }, 0);
  const precipitationOutlookMm = Math.round(precipTotal * 10) / 10;

  const pickOffsets = [0, 3, 6, 9];
  const slots: WeatherHourSlot[] = pickOffsets
    .map((off) => next24[off])
    .filter((s): s is MetTimeseriesEntry => Boolean(s))
    .map((s) => ({
      isoTime: s.time,
      label: formatLocalTime(s.time, tz),
      temperatureC: Math.round(s.data.instant.details.air_temperature ?? currentTempC),
      symbol: mapSymbolCode(
        s.data.next_1_hours?.summary?.symbol_code ||
          s.data.next_6_hours?.summary?.symbol_code
      ).key,
      precipitationMm: Math.round((s.data.next_1_hours?.details?.precipitation_amount ?? 0) * 10) / 10,
      windSpeedMs: Math.round((s.data.instant.details.wind_speed ?? 0) * 10) / 10,
    }));

  const arcPoints = next24
    .filter((_, idx) => idx % 2 === 0 && idx <= 12)
    .map((s) => ({
      label: formatLocalTime(s.time, tz),
      tempC: Math.round((s.data.instant.details.air_temperature ?? currentTempC) * 10) / 10,
    }));

  const { sunrise, sunset } = calculateSunTimes(now, lat, lon, tz);
  const tomorrow = buildTomorrowForecast(series, now, lat, lon, tz);
  const updatedAt = json.properties?.meta?.updated_at || now.toISOString();

  return {
    locationName: prefs.locationName,
    locationSource: prefs.locationSource,
    updatedAt,
    updatedLabel: formatLocalTime(updatedAt, tz),
    currentTempC,
    feelsLikeC,
    minTempC,
    maxTempC,
    windSpeedMs,
    windDirection,
    humidityPct,
    precipitationOutlookMm,
    symbol: mappedSymbol.key,
    conditionLabel: mappedSymbol.label,
    summary: buildNaturalSummary(
      minTempC,
      maxTempC,
      windSpeedMs,
      windDirection,
      precipitationOutlookMm,
      mappedSymbol.label,
      'today'
    ),
    sunrise,
    sunset,
    slots,
    arcPoints,
    tomorrow,
    isMock: false,
  };
}
