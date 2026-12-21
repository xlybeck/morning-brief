'use client';

import Link from 'next/link';
import { SlidersHorizontal } from 'lucide-react';
import { useState } from 'react';
import type { MarketQuote, MarketsBriefing, TickerConfig } from '@/types/briefing';

function Sparkline({
  id,
  values,
  positive,
}: {
  id: string;
  values: number[];
  positive: boolean;
}) {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(0.0001, max - min);
  const coords = values.map((v, i) => ({
    x: 2 + (i / (values.length - 1)) * 74,
    y: 23 - ((v - min) / span) * 18,
  }));
  const linePoints = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const areaPoints = `${coords[0].x.toFixed(1)},26 ${linePoints} ${coords[coords.length - 1].x.toFixed(1)},26`;
  const stroke = positive ? '#6FCF97' : '#FFB4AB';
  const last = coords[coords.length - 1];
  const gradId = `spark-${id.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  return (
    <svg viewBox="0 0 80 28" className="w-20 h-7 shrink-0 overflow-visible" aria-hidden="true">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stroke} stopOpacity="0.22" />
          <stop offset="100%" stopColor={stroke} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={areaPoints} fill={`url(#${gradId})`} />
      <polyline
        fill="none"
        stroke={stroke}
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeLinecap="round"
        points={linePoints}
      />
      <circle cx={last.x} cy={last.y} r="2.2" fill={stroke} />
    </svg>
  );
}

export function MarketsWidget({ initial }: { initial: MarketsBriefing }) {
  const [tickers, setTickers] = useState<TickerConfig[]>(initial.allTickers);
  const [quotes, setQuotes] = useState<MarketQuote[]>(initial.quotes);
  const [isSaving, setIsSaving] = useState(false);

  const toggleTicker = async (symbol: string) => {
    const nextTickers = tickers.map((t) =>
      t.symbol === symbol ? { ...t, enabled: !t.enabled } : t
    );
    setTickers(nextTickers);
    setIsSaving(true);
    try {
      await fetch('/api/preferences', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ watchlistTickers: nextTickers }),
      });
      const res = await fetch('/api/markets', { cache: 'no-store' });
      if (res.ok) {
        const refreshed = (await res.json()) as MarketsBriefing;
        setQuotes(refreshed.quotes);
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin py-gutter-xl flex flex-col gap-gutter-lg">
      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-gutter-md pb-gutter-md border-b border-outline-variant">
        <h2 className="font-headline text-headline-lg text-on-surface">
          Financial Markets
        </h2>

        <div className="flex flex-wrap items-center gap-gutter-sm" role="group" aria-label="Toggle tickers displayed">
          {tickers.map((ticker) => (
            <button
              key={ticker.symbol}
              type="button"
              disabled={isSaving}
              aria-pressed={ticker.enabled}
              onClick={() => toggleTicker(ticker.symbol)}
              className={`inline-flex items-center min-h-[38px] px-3 py-1.5 rounded-sm border font-mono text-label-sm uppercase transition-colors duration-120 ease-out cursor-pointer disabled:opacity-60 ${
                ticker.enabled
                  ? 'border-primary bg-surface-container-high text-primary'
                  : 'border-outline-variant bg-surface-container-low text-on-surface-variant hover:text-primary'
              }`}
            >
              {ticker.symbol}
            </button>
          ))}
          <Link
            href="/settings#tickers"
            className="inline-flex items-center gap-1 min-h-[38px] px-3 py-1.5 rounded-sm border border-outline-variant bg-surface-container text-on-surface-variant hover:border-primary hover:text-primary font-mono text-label-sm uppercase transition-colors duration-120 ease-out"
          >
            <SlidersHorizontal className="w-3 h-3" aria-hidden="true" />
            <span>Customize</span>
          </Link>
        </div>
      </header>

      {quotes.length === 0 ? (
        <div className="bg-surface-container-low/90 border border-outline-variant rounded p-gutter-lg flex items-center justify-between gap-gutter-md">
          <p className="font-body text-body-sm text-on-surface-variant">
            No tickers active. Toggle one above or customize your watchlist in Preferences.
          </p>
          <Link
            href="/settings#tickers"
            className="font-label text-label-lg text-primary hover:underline shrink-0"
          >
            Customize watchlist
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md items-stretch">
          {quotes.map((q) => (
            <article
              key={q.symbol}
              className="bg-surface-container-low/90 backdrop-blur-[2px] border border-outline-variant rounded p-gutter-md flex flex-col justify-between gap-gutter-sm transition-colors duration-120 ease-out hover:border-primary/60"
            >
              <div className="flex items-baseline justify-between gap-gutter-sm">
                <span className="font-mono text-label-sm uppercase text-primary truncate">
                  {q.symbol} · {q.exchange}
                </span>
                <span
                  className={`font-mono text-label-sm tabular-nums shrink-0 ${
                    q.isPositive ? 'text-success' : 'text-error'
                  }`}
                >
                  {q.isPositive ? '+' : ''}
                  {q.changePercent.toFixed(2)}%
                </span>
              </div>
              <div className="flex items-end justify-between gap-gutter-sm">
                <div className="min-w-0">
                  <div className="font-mono text-title-md text-on-surface tabular-nums">
                    {q.formattedPrice}
                  </div>
                  <div className="font-body text-body-sm text-on-surface-variant truncate">
                    {q.name}
                  </div>
                </div>
                <Sparkline id={q.symbol} values={q.sparkline} positive={q.isPositive} />
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
