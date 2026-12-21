'use client';

import { useState } from 'react';
import { Card } from '@/components/ui/Card';
import type { ElectricityBriefing, ElectricitySlot, ElectricityUnit } from '@/types/briefing';

export function ElectricityChartWidget({ data }: { data: ElectricityBriefing }) {
  const [includeVat, setIncludeVat] = useState(data.includeVatDefault);
  const [unit, setUnit] = useState<ElectricityUnit>(data.unitDefault);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const pickCents = (slot: ElectricitySlot) =>
    includeVat ? slot.priceCentsInclVat : slot.priceCentsNoVat;

  const formatValue = (cents: number | null) => {
    if (cents === null || !Number.isFinite(cents)) return '-';
    if (unit === 'EUR/kWh') {
      return `${(cents / 100).toFixed(4)} €/kWh`;
    }
    return `${cents.toFixed(2)} c/kWh`;
  };

  const formatAxisTick = (cents: number) =>
    unit === 'EUR/kWh' ? `${(cents / 100).toFixed(2)}€` : `${Math.round(cents)} c`;

  const slots = data.slots;
  const activeSlot = hoveredIdx !== null ? slots[hoveredIdx] ?? null : null;

  const nowCents = includeVat ? data.nowPriceCentsInclVat : data.nowPriceCentsNoVat;
  const avgCents = includeVat ? data.remainingAvgCentsInclVat : data.remainingAvgCentsNoVat;
  const lowWinCents = data.lowestWindow
    ? includeVat
      ? data.lowestWindow.avgCentsInclVat
      : data.lowestWindow.avgCentsNoVat
    : null;
  const peakCents = data.peakSlot ? pickCents(data.peakSlot) : null;

  // Dynamic Y scale accommodating negative Nordic spot prices
  const values = slots.map(pickCents);
  const rawMin = values.length > 0 ? Math.min(0, ...values) : 0;
  const rawMax = values.length > 0 ? Math.max(20, ...values) : 20;
  const yMin = rawMin < 0 ? Math.floor(rawMin / 5) * 5 : 0;
  const yMax = Math.ceil(rawMax / 5) * 5;
  const yRange = Math.max(5, yMax - yMin);

  const chartLeft = 58;
  const chartRight = 1102;
  const chartTop = 24;
  const chartBottom = 212;
  const chartWidth = chartRight - chartLeft;
  const chartHeight = chartBottom - chartTop;

  const valueToY = (v: number) =>
    chartBottom - ((v - yMin) / yRange) * chartHeight;
  const zeroY = valueToY(0);

  const tickCount = 4;
  const yTicks = Array.from({ length: tickCount + 1 }, (_, i) =>
    yMin + (yRange / tickCount) * i
  );

  const slotStep = slots.length > 0 ? chartWidth / slots.length : chartWidth;
  const barWidth = Math.max(3, slotStep - (slots.length > 60 ? 2 : 3));

  const tierFill = (cents: number) => {
    if (cents < 5) return '#6FCF97'; // success
    if (cents > 12) return '#F2BE71'; // primary
    return '#A1CAFB'; // tertiary
  };

  const vatLabel = includeVat
    ? `incl. VAT ${(data.vatRate * 100).toFixed(1)}%`
    : 'excl. VAT';

  return (
    <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin py-gutter-xl">
      <Card translucent variant="elevated" className="gap-gutter-lg">
        <header className="flex flex-col gap-gutter-md pb-gutter-md border-b border-outline-variant">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <span className="font-mono text-label-sm uppercase text-tertiary tabular-nums">
                15-MINUTE SPOT RATES · {data.windowStartLabel} TO {data.windowEndLabel}
              </span>
              <h2 className="font-headline text-headline-lg text-on-surface">
                Today&apos;s Electricity Prices
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-gutter-sm">
              {/* Segmented VAT Toggle */}
              <div
                role="group"
                aria-label="VAT display toggle"
                className="inline-flex rounded-sm border border-outline-variant overflow-hidden"
              >
                <button
                  type="button"
                  aria-pressed={includeVat}
                  onClick={() => setIncludeVat(true)}
                  className={`min-h-[38px] px-3 py-1.5 font-mono text-label-sm uppercase cursor-pointer transition-colors duration-120 ${
                    includeVat
                      ? 'bg-surface-container-high text-primary'
                      : 'bg-surface-container-lowest text-outline hover:text-on-surface'
                  }`}
                >
                  VAT+
                </button>
                <button
                  type="button"
                  aria-pressed={!includeVat}
                  onClick={() => setIncludeVat(false)}
                  className={`min-h-[38px] px-3 py-1.5 font-mono text-label-sm uppercase cursor-pointer transition-colors duration-120 border-l border-outline-variant ${
                    !includeVat
                      ? 'bg-surface-container-high text-primary'
                      : 'bg-surface-container-lowest text-outline hover:text-on-surface'
                  }`}
                >
                  VAT 0%
                </button>
              </div>

              {/* Segmented Unit Toggle */}
              <div
                role="group"
                aria-label="Price unit toggle"
                className="inline-flex rounded-sm border border-outline-variant overflow-hidden"
              >
                <button
                  type="button"
                  aria-pressed={unit === 'c/kWh'}
                  onClick={() => setUnit('c/kWh')}
                  className={`min-h-[38px] px-3 py-1.5 font-mono text-label-sm cursor-pointer transition-colors duration-120 ${
                    unit === 'c/kWh'
                      ? 'bg-surface-container-high text-primary'
                      : 'bg-surface-container-lowest text-outline hover:text-on-surface'
                  }`}
                >
                  c/kWh
                </button>
                <button
                  type="button"
                  aria-pressed={unit === 'EUR/kWh'}
                  onClick={() => setUnit('EUR/kWh')}
                  className={`min-h-[38px] px-3 py-1.5 font-mono text-label-sm cursor-pointer transition-colors duration-120 border-l border-outline-variant ${
                    unit === 'EUR/kWh'
                      ? 'bg-surface-container-high text-primary'
                      : 'bg-surface-container-lowest text-outline hover:text-on-surface'
                  }`}
                >
                  €/kWh
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-gutter-lg pt-1">
            <div className="flex flex-col">
              <span className="font-mono text-label-sm uppercase text-outline tabular-nums">
                NOW ({data.windowStartLabel})
              </span>
              <span className="font-mono text-mono-md text-primary tabular-nums">
                {formatValue(nowCents)}
              </span>
            </div>
            <div className="flex flex-col">
              <span className="font-mono text-label-sm uppercase text-outline">
                REMAINING AVG
              </span>
              <span className="font-mono text-mono-md text-on-surface tabular-nums">
                {formatValue(avgCents)}
              </span>
            </div>
            <div className="flex flex-col">
              <span className="font-mono text-label-sm uppercase text-outline">
                LOWEST WINDOW
              </span>
              <span className="font-mono text-mono-md text-success tabular-nums">
                {data.lowestWindow
                  ? `${data.lowestWindow.startLabel}-${data.lowestWindow.endLabel} (${formatValue(lowWinCents)})`
                  : '-'}
              </span>
            </div>
            <div className="flex flex-col">
              <span className="font-mono text-label-sm uppercase text-outline">
                PEAK
              </span>
              <span className="font-mono text-mono-md text-primary tabular-nums">
                {data.peakSlot
                  ? `${data.peakSlot.timeLabel} (${formatValue(peakCents)})`
                  : '-'}
              </span>
            </div>
            <div className="flex flex-col ml-auto">
              <span className="font-mono text-label-sm uppercase text-outline">
                INSPECTING
              </span>
              <span className="font-mono text-mono-md text-tertiary tabular-nums">
                {activeSlot
                  ? `${activeSlot.timeLabel}-${activeSlot.endTimeLabel} · ${formatValue(pickCents(activeSlot))}`
                  : 'Tap or hover bar'}
              </span>
            </div>
          </div>
        </header>

        {slots.length === 0 ? (
          <p className="font-body text-body-sm text-outline py-gutter-lg">
            No remaining 15-minute spot intervals for today. Tomorrow&apos;s prices will appear after midnight.
          </p>
        ) : (
          <div className="relative w-full overflow-x-auto">
            <div className="min-w-[680px]">
              <svg
                viewBox="0 0 1120 256"
                className="w-full h-auto"
                role="img"
                aria-label={`15-minute interval electricity price graph from ${data.windowStartLabel} to midnight`}
              >
                {/* Y-axis gridlines & labels */}
                <g className="font-mono text-[11px]" fill="#9C8F7F">
                  {yTicks.map((tick) => {
                    const y = valueToY(tick);
                    const isZero = Math.abs(tick) < 0.01;
                    return (
                      <g key={tick}>
                        <line
                          x1={chartLeft}
                          y1={y}
                          x2={chartRight}
                          y2={y}
                          stroke="#4F4538"
                          strokeDasharray={isZero ? undefined : '2 4'}
                          strokeWidth={1}
                        />
                        <text x={chartLeft - 10} y={y + 4} textAnchor="end">
                          {formatAxisTick(tick)}
                        </text>
                      </g>
                    );
                  })}
                </g>

                {/* Bars */}
                <g>
                  {slots.map((slot, idx) => {
                    const v = pickCents(slot);
                    const x = chartLeft + idx * slotStep + (slotStep - barWidth) / 2;
                    const yVal = valueToY(v);
                    const y = v >= 0 ? yVal : zeroY;
                    const h = Math.max(3, Math.abs(zeroY - yVal));
                    const fill = tierFill(v);
                    const isHovered = hoveredIdx === idx;
                    const opacity = isHovered || slot.isCurrent ? 1 : 0.82;

                    const showTick =
                      slots.length <= 16
                        ? idx % 2 === 0 || idx === slots.length - 1
                        : slot.timeLabel.endsWith(':00') &&
                          Number(slot.timeLabel.slice(0, 2)) % 3 === 0;

                    return (
                      <g key={slot.slotStart}>
                        <rect
                          x={x}
                          y={y}
                          width={barWidth}
                          height={h}
                          rx={1.5}
                          fill={fill}
                          opacity={opacity}
                          stroke={slot.isCurrent ? '#F2BE71' : slot.isLowest ? '#6FCF97' : 'none'}
                          strokeWidth={slot.isCurrent || slot.isLowest ? 1.2 : 0}
                          tabIndex={0}
                          role="button"
                          aria-label={`${slot.timeLabel} to ${slot.endTimeLabel}: ${formatValue(v)}`}
                          onMouseEnter={() => setHoveredIdx(idx)}
                          onMouseLeave={() => setHoveredIdx(null)}
                          onFocus={() => setHoveredIdx(idx)}
                          onBlur={() => setHoveredIdx(null)}
                          onClick={() => setHoveredIdx((curr) => (curr === idx ? null : idx))}
                          className="cursor-pointer outline-none"
                        />

                        {slot.isCurrent ? (
                          <circle
                            cx={x + barWidth / 2}
                            cy={Math.max(10, y - 7)}
                            r={2.8}
                            fill="#F2BE71"
                          />
                        ) : null}

                        {showTick ? (
                          <text
                            x={x + barWidth / 2}
                            y={238}
                            textAnchor="middle"
                            fill="#9C8F7F"
                            className="font-mono text-[11px]"
                          >
                            {slot.timeLabel}
                          </text>
                        ) : null}
                      </g>
                    );
                  })}

                  <text
                    x={chartRight}
                    y={238}
                    textAnchor="end"
                    fill="#9C8F7F"
                    className="font-mono text-[11px]"
                  >
                    23:45
                  </text>
                </g>

                {/* Hover guide line & floating tooltip */}
                {hoveredIdx !== null && activeSlot
                  ? (() => {
                      const cx = chartLeft + hoveredIdx * slotStep + slotStep / 2;
                      const tipW = 148;
                      const tipH = 44;
                      const tipX = Math.max(
                        chartLeft,
                        Math.min(chartRight - tipW, cx - tipW / 2)
                      );
                      const v = pickCents(activeSlot);
                      const barY = v >= 0 ? valueToY(v) : zeroY;
                      const tipY = Math.max(4, Math.min(chartTop, barY - tipH - 10));
                      return (
                        <g pointerEvents="none">
                          <line
                            x1={cx}
                            y1={chartTop}
                            x2={cx}
                            y2={chartBottom}
                            stroke="#F2BE71"
                            strokeOpacity={0.5}
                            strokeWidth={1}
                            strokeDasharray="3 3"
                          />
                          <rect
                            x={tipX}
                            y={tipY}
                            width={tipW}
                            height={tipH}
                            rx={4}
                            fill="#1F2022"
                            stroke="#4F4538"
                            strokeWidth={1}
                          />
                          <text
                            x={tipX + 10}
                            y={tipY + 17}
                            fill="#9C8F7F"
                            className="font-mono text-[10px]"
                          >
                            {activeSlot.timeLabel}-{activeSlot.endTimeLabel}
                          </text>
                          <text
                            x={tipX + 10}
                            y={tipY + 34}
                            fill="#E3E2E4"
                            className="font-mono text-[12px]"
                          >
                            {formatValue(v)}
                          </text>
                        </g>
                      );
                    })()
                  : null}
              </svg>
            </div>
          </div>
        )}

        <footer className="flex flex-wrap items-center justify-between gap-gutter-md pt-gutter-sm border-t border-outline-variant">
          <span className="font-body text-body-sm text-on-surface-variant">
            Y-axis: Spot price ({unit}, {vatLabel}). X-axis: 15-minute intervals from {data.windowStartLabel} through 23:45 ({slots.length} slots remaining).
          </span>
          <div className="flex flex-wrap items-center gap-gutter-md">
            <span className="inline-flex items-center gap-1.5 font-mono text-label-sm text-on-surface-variant">
              <span className="w-2.5 h-2.5 rounded-sm bg-success inline-block" /> &lt; 5 c/kWh
            </span>
            <span className="inline-flex items-center gap-1.5 font-mono text-label-sm text-on-surface-variant">
              <span className="w-2.5 h-2.5 rounded-sm bg-tertiary inline-block" /> 5-12 c/kWh
            </span>
            <span className="inline-flex items-center gap-1.5 font-mono text-label-sm text-on-surface-variant">
              <span className="w-2.5 h-2.5 rounded-sm bg-primary inline-block" /> Peak &gt; 12 c/kWh
            </span>
          </div>
        </footer>
      </Card>
    </div>
  );
}
