'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { Card } from '@/components/ui/Card';
import { WeatherLocationButton } from '@/components/widgets/WeatherLocationButton';
import type { WeatherBriefing, WeatherSymbolKey } from '@/types/briefing';

function WeatherGlyph({ symbol }: { symbol: WeatherSymbolKey }) {
  const isRain = symbol === 'rain' || symbol === 'thunder';
  const isSnow = symbol === 'snow' || symbol === 'sleet';
  const isClear = symbol === 'clear_day' || symbol === 'clear_night';
  const showSun =
    symbol === 'clear_day' || symbol === 'partly_cloudy_day';
  const showCloud = !isClear;

  return (
    <svg
      viewBox="0 0 64 64"
      className="w-12 h-12"
      fill="none"
      aria-hidden="true"
    >
      {showSun ? (
        <>
          <circle
            cx={symbol === 'clear_day' ? 32 : 24}
            cy={symbol === 'clear_day' ? 32 : 24}
            r={symbol === 'clear_day' ? 11 : 9}
            stroke="#F2BE71"
            strokeWidth="1.75"
            strokeDasharray={symbol === 'clear_day' ? undefined : '2 2'}
          />
          <path
            d={
              symbol === 'clear_day'
                ? 'M32 13V16M32 48V51M13 32H16M48 32H51M18.6 18.6L20.7 20.7M43.3 43.3L45.4 45.4M45.4 18.6L43.3 20.7M20.7 43.3L18.6 45.4'
                : 'M24 10V12M24 36V38M10 24H12M36 24H38M14.1 14.1L15.5 15.5M32.5 32.5L33.9 33.9M33.9 14.1L32.5 15.5'
            }
            stroke="#F2BE71"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </>
      ) : null}

      {symbol === 'clear_night' ? (
        <path
          d="M38 18A14 14 0 1 0 46 39A11 11 0 1 1 38 18Z"
          stroke="#A1CAFB"
          strokeWidth="1.75"
          strokeLinejoin="round"
          fill="#1F2022"
        />
      ) : null}

      {showCloud ? (
        <path
          d="M21 43H45C49.4183 43 53 39.4183 53 35C53 30.8889 49.8992 27.5015 45.9035 27.0504C44.5276 22.4044 40.2286 19 35.125 19C28.9108 19 23.875 24.0358 23.875 30.25C23.875 30.5798 23.8892 30.9063 23.9171 31.2287C19.9977 31.8321 17 35.2225 17 39.3125C17 41.349 18.7909 43 21 43Z"
          fill="#1F2022"
          stroke="#A1CAFB"
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
      ) : null}

      {isRain ? (
        <path
          d="M27 49L25 54M35 49L33 54M43 49L41 54"
          stroke="#A1CAFB"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      ) : null}

      {isSnow ? (
        <g fill="#E3E2E4">
          <circle cx="26" cy="51" r="1.8" />
          <circle cx="34" cy="53" r="1.8" />
          <circle cx="42" cy="50" r="1.8" />
        </g>
      ) : null}

      {symbol === 'fog' ? (
        <path
          d="M18 48H46M22 53H42"
          stroke="#9C8F7F"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      ) : null}
    </svg>
  );
}

function TemperatureArc({
  points,
  idSuffix,
}: {
  points: Array<{ label: string; tempC: number }>;
  idSuffix: string;
}) {
  if (points.length < 2) return null;
  const temps = points.map((p) => p.tempC);
  const minT = Math.min(...temps);
  const maxT = Math.max(...temps);
  const span = Math.max(1, maxT - minT);

  const width = 320;
  const height = 44;
  const padX = 10;
  const padY = 8;

  const coords = points.map((pt, i) => {
    const x = padX + (i / (points.length - 1)) * (width - padX * 2);
    const y = padY + (1 - (pt.tempC - minT) / span) * (height - padY * 2);
    return { x, y };
  });

  const pathD = coords
    .map((c, i) => {
      if (i === 0) return `M ${c.x.toFixed(1)} ${c.y.toFixed(1)}`;
      const prev = coords[i - 1];
      const cx = (prev.x + c.x) / 2;
      return `C ${cx.toFixed(1)} ${prev.y.toFixed(1)}, ${cx.toFixed(1)} ${c.y.toFixed(1)}, ${c.x.toFixed(1)} ${c.y.toFixed(1)}`;
    })
    .join(' ');

  const areaD = `${pathD} L ${coords[coords.length - 1].x.toFixed(1)} ${height} L ${coords[0].x.toFixed(1)} ${height} Z`;
  const gradId = `tempArcGrad-${idSuffix}`;
  const fillId = `tempArcFill-${idSuffix}`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full h-11 overflow-visible"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#A1CAFB" stopOpacity="0.9" />
          <stop offset="55%" stopColor="#F2BE71" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#A1CAFB" stopOpacity="0.7" />
        </linearGradient>
        <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#A1CAFB" stopOpacity="0.16" />
          <stop offset="100%" stopColor="#A1CAFB" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={areaD} fill={`url(#${fillId})`} />
      <path
        d={pathD}
        fill="none"
        stroke={`url(#${gradId})`}
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      {coords.map((c, idx) => (
        <circle
          key={idx}
          cx={c.x}
          cy={c.y}
          r={idx === 0 ? 3.2 : 2}
          fill={idx === 0 ? '#F2BE71' : '#1B1C1E'}
          stroke={idx === 0 ? '#F2BE71' : '#A1CAFB'}
          strokeWidth="1.25"
        />
      ))}
    </svg>
  );
}

export function WeatherWidget({ weather }: { weather: WeatherBriefing }) {
  const [day, setDay] = useState<'today' | 'tomorrow'>('today');
  const hasTomorrow = Boolean(weather.tomorrow);
  const showingTomorrow = day === 'tomorrow' && Boolean(weather.tomorrow);
  const tomorrow = weather.tomorrow;

  const headlineTempC = showingTomorrow && tomorrow ? tomorrow.headlineTempC : weather.currentTempC;
  const feelsLikeC = showingTomorrow && tomorrow ? tomorrow.feelsLikeC : weather.feelsLikeC;
  const minTempC = showingTomorrow && tomorrow ? tomorrow.minTempC : weather.minTempC;
  const maxTempC = showingTomorrow && tomorrow ? tomorrow.maxTempC : weather.maxTempC;
  const windSpeedMs = showingTomorrow && tomorrow ? tomorrow.windSpeedMs : weather.windSpeedMs;
  const windDirection = showingTomorrow && tomorrow ? tomorrow.windDirection : weather.windDirection;
  const symbol = showingTomorrow && tomorrow ? tomorrow.symbol : weather.symbol;
  const summary = showingTomorrow && tomorrow ? tomorrow.summary : weather.summary;
  const slots = showingTomorrow && tomorrow ? tomorrow.slots : weather.slots;
  const arcPoints = showingTomorrow && tomorrow ? tomorrow.arcPoints : weather.arcPoints;

  return (
    <Card translucent variant="elevated">
      <header className="flex items-center justify-between gap-gutter-sm pb-gutter-sm border-b border-outline-variant">
        <span className="inline-flex items-center gap-gutter-xs font-mono text-label-sm uppercase text-tertiary min-w-0">
          <span className="truncate">
            {weather.locationName.toUpperCase()} ·{' '}
            <span className={showingTomorrow ? 'text-primary' : undefined}>
              {showingTomorrow ? 'TOMORROW' : 'TODAY'}
            </span>
          </span>
          <WeatherLocationButton />
        </span>

        <div className="inline-flex items-center gap-gutter-xs shrink-0">
          <span className="font-mono text-label-sm text-outline tabular-nums">
            H {maxTempC}° / L {minTempC}°
            {!showingTomorrow ? ` · ${weather.updatedLabel}` : ''}
          </span>
          {hasTomorrow ? (
            <span className="inline-flex items-center gap-0.5 ml-0.5" role="group" aria-label="Switch forecast day">
              <button
                type="button"
                onClick={() => setDay('today')}
                disabled={!showingTomorrow}
                aria-label="Show today's forecast"
                title="Today's forecast"
                className="inline-flex items-center justify-center min-h-[32px] min-w-[28px] rounded-sm text-outline hover:text-primary disabled:opacity-25 disabled:pointer-events-none transition-colors duration-120 ease-out focus-visible:outline focus-visible:outline-1 focus-visible:outline-primary cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setDay('tomorrow')}
                disabled={showingTomorrow}
                aria-label="Show tomorrow's forecast"
                title="Tomorrow's forecast"
                className="inline-flex items-center justify-center min-h-[32px] min-w-[28px] rounded-sm text-outline hover:text-primary disabled:opacity-25 disabled:pointer-events-none transition-colors duration-120 ease-out focus-visible:outline focus-visible:outline-1 focus-visible:outline-primary cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </span>
          ) : null}
        </div>
      </header>

      <div className="flex items-center gap-gutter-md">
        <div className="w-16 h-16 flex items-center justify-center rounded bg-surface-container border border-outline-variant shrink-0">
          <WeatherGlyph symbol={symbol} />
        </div>
        <div className="min-w-0">
          <div className="font-display text-display-lg-mobile md:text-display-lg text-on-surface tabular-nums leading-none">
            {headlineTempC}°C
          </div>
          <p className="font-mono text-label-sm text-on-surface-variant tabular-nums mt-gutter-xs">
            {showingTomorrow ? 'MIDDAY · ' : ''}
            FEELS LIKE {feelsLikeC}°C · {windSpeedMs.toFixed(1)} m/s {windDirection}
          </p>
        </div>
      </div>

      <p className="font-body text-body-sm text-on-surface-variant text-pretty">
        {summary}
      </p>

      <TemperatureArc points={arcPoints} idSuffix={showingTomorrow ? 'tomorrow' : 'today'} />

      <div className="grid grid-cols-4 gap-gutter-sm pt-gutter-sm border-t border-outline-variant text-center">
        {slots.map((slot, idx) => (
          <div key={slot.isoTime} className="flex flex-col gap-0.5">
            <span className="font-mono text-label-sm text-outline tabular-nums">
              {slot.label}
            </span>
            <span
              className={`font-mono text-mono-md tabular-nums ${
                idx === slots.length - 1 ? 'text-tertiary' : 'text-on-surface'
              }`}
            >
              {slot.temperatureC}°
            </span>
          </div>
        ))}
      </div>
    </Card>
  );
}
