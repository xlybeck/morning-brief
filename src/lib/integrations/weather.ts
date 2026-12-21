import 'server-only';
import { getWeatherEnvDefaults, isModuleMock } from '@/lib/config';
import { getMockWeather } from '@/lib/mocks/morningData';
import { calculateSunTimes, formatLocalTime } from '@/lib/time';
import type { UserPreferences, WeatherBriefing, WeatherHourSlot, WeatherSymbolKey } from '@/types/briefing';

interface MetTimeseriesEntry {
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
  conditionLabel: string
): string {
  const windDesc =
    windMs < 2 ? 'calm air' : windMs < 5 ? 'a light breeze' : windMs < 9 ? 'a moderate breeze' : 'brisk wind';
  const precipDesc =
    precipMm >= 2
      ? `expect about ${precipMm.toFixed(1)} mm of precipitation`
      : precipMm > 0.2
        ? 'light passing precipitation possible'
        : 'staying mostly dry through the evening';
  const rangeStr =
    minT === maxT ? `holding near ${minT}°C` : `ranging between ${minT}°C and ${maxT}°C`;
  return `${conditionLabel} today, ${rangeStr}. ${windDesc.charAt(0).toUpperCase() + windDesc.slice(1)} from the ${windDir} at ${windMs.toFixed(1)} m/s, ${precipDesc}.`;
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
      mappedSymbol.label
    ),
    sunrise,
    sunset,
    slots,
    arcPoints,
    isMock: false,
  };
}
