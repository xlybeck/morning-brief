'use client';

import Link from 'next/link';
import { SlidersHorizontal } from 'lucide-react';
import { useState } from 'react';
import type { NewsBriefing, NewsRegion } from '@/types/briefing';

const REGION_META: Array<{ key: NewsRegion; label: string; sources: string }> = [
  { key: 'finland', label: 'FINLAND', sources: 'YLE · HS' },
  { key: 'europe', label: 'EUROPE', sources: 'POLITICO · EURONEWS' },
  { key: 'japan', label: 'JAPAN', sources: 'NHK · JAPAN TIMES' },
  { key: 'world', label: 'WORLDWIDE', sources: 'REUTERS · AP · BBC' },
];

type FilterKey = 'all' | NewsRegion;

export function NewsBroadsheet({ news }: { news: NewsBriefing }) {
  const [filter, setFilter] = useState<FilterKey>('all');

  const visibleRegions =
    filter === 'all'
      ? REGION_META
      : REGION_META.filter((r) => r.key === filter);

  return (
    <section id="dispatches" className="py-gutter-xl md:py-section border-b border-outline-variant">
      <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin flex flex-col gap-gutter-xl">
        <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-gutter-md pb-gutter-md border-b border-outline-variant">
          <h2 className="font-headline text-headline-lg text-on-surface">
            Morning Dispatches
          </h2>

          <div
            className="flex flex-wrap items-center gap-gutter-sm"
            role="tablist"
            aria-label="Filter news by region"
          >
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'all'}
              onClick={() => setFilter('all')}
              className={`inline-flex items-center min-h-[38px] px-3 py-1.5 rounded-sm border font-mono text-label-sm uppercase transition-colors duration-120 ease-out cursor-pointer ${
                filter === 'all'
                  ? 'border-primary bg-surface-container-high text-primary'
                  : 'border-outline-variant bg-surface-container-low text-on-surface-variant hover:text-primary'
              }`}
            >
              All Wires
            </button>
            {REGION_META.map((r) => (
              <button
                key={r.key}
                type="button"
                role="tab"
                aria-selected={filter === r.key}
                onClick={() => setFilter(r.key)}
                className={`inline-flex items-center min-h-[38px] px-3 py-1.5 rounded-sm border font-mono text-label-sm uppercase transition-colors duration-120 ease-out cursor-pointer ${
                  filter === r.key
                    ? 'border-primary bg-surface-container-high text-primary'
                    : 'border-outline-variant bg-surface-container-low text-on-surface-variant hover:text-primary'
                }`}
              >
                {r.label.charAt(0) + r.label.slice(1).toLowerCase()}
              </button>
            ))}
            <Link
              href="/settings#news"
              className="inline-flex items-center gap-1 min-h-[38px] px-3 py-1.5 rounded-sm border border-outline-variant bg-surface-container text-on-surface-variant hover:border-primary hover:text-primary font-mono text-label-sm uppercase transition-colors duration-120 ease-out"
            >
              <SlidersHorizontal className="w-3 h-3" aria-hidden="true" />
              <span>Customize</span>
            </Link>
          </div>
        </header>

        <div
          className={`grid gap-gutter-lg items-start ${
            filter === 'all'
              ? 'grid-cols-1 md:grid-cols-2 xl:grid-cols-4'
              : 'grid-cols-1 max-w-4xl'
          }`}
        >
          {visibleRegions.map((region) => {
            const items = news.regions[region.key] ?? [];
            const leadItems = items.slice(0, 2);
            const secondaryItems = items.slice(2, 6);

            return (
              <div key={region.key} className="flex flex-col gap-gutter-md min-w-0">
                <div className="pb-gutter-xs border-b border-outline-variant flex items-center justify-between gap-2">
                  <span className="font-mono text-label-sm uppercase text-primary">
                    {region.label}
                  </span>
                  <span className="font-mono text-label-sm text-outline truncate">
                    {news.regionSources?.[region.key]?.join(' · ') || region.sources}
                  </span>
                </div>

                {items.length === 0 ? (
                  <p className="font-body text-body-sm text-outline py-gutter-md">
                    No dispatches available from this wire right now.
                  </p>
                ) : (
                  <>
                    <div className="flex flex-col gap-gutter-md">
                      {leadItems.map((article) => (
                        <a
                          key={article.id}
                          href={article.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="group bg-surface-container-low border border-outline-variant rounded p-gutter-md flex flex-col justify-between gap-gutter-sm transition-colors duration-120 ease-out hover:border-primary hover:bg-surface-container focus-visible:outline focus-visible:outline-1 focus-visible:outline-primary"
                        >
                          <div className="flex flex-col gap-gutter-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-label-sm uppercase text-outline truncate">
                                {article.sourceName}
                              </span>
                              <span className="font-mono text-label-sm text-outline tabular-nums shrink-0">
                                {article.relativeTime}
                              </span>
                            </div>
                            <h3 className="font-headline text-headline-md text-on-surface group-hover:text-primary transition-colors duration-120 text-balance">
                              {article.title}
                            </h3>
                            <p className="font-body text-body-sm text-on-surface-variant text-pretty line-clamp-3">
                              {article.summary}
                            </p>
                          </div>
                          <span className="font-mono text-label-sm text-primary inline-flex items-center gap-1">
                            Read on {article.shortSource} ↗
                          </span>
                        </a>
                      ))}
                    </div>

                    {secondaryItems.length > 0 ? (
                      <ul className="flex flex-col divide-y divide-outline-variant border-t border-outline-variant pt-1">
                        {secondaryItems.map((article) => (
                          <li key={article.id} className="py-2.5">
                            <a
                              href={article.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="group flex flex-col gap-0.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono text-label-sm uppercase text-outline truncate">
                                  {article.shortSource}
                                </span>
                                <span className="font-mono text-label-sm text-outline tabular-nums shrink-0">
                                  {article.relativeTime}
                                </span>
                              </div>
                              <span className="font-body text-body-sm text-on-surface group-hover:text-primary transition-colors duration-120 line-clamp-2">
                                {article.title}
                              </span>
                            </a>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
