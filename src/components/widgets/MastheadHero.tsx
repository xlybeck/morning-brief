'use client';

import { BookOpen, RefreshCw, Star } from 'lucide-react';
import { useEffect, useState } from 'react';
import { BriefingModal } from '@/components/widgets/BriefingModal';
import type { DailyAiBriefing, NewsBriefing, NewsItem } from '@/types/briefing';

interface MastheadHeroProps {
  editionNumber: number;
  locationName: string;
  sunrise: string;
  sunset: string;
  dailyBriefing?: DailyAiBriefing | null;
  leadStory: NewsItem | null;
  leadHighlights: NewsItem[];
  fallbackGreeting: string;
}

export function MastheadHero({
  editionNumber,
  locationName,
  sunrise,
  sunset,
  dailyBriefing = null,
  leadStory,
  leadHighlights,
  fallbackGreeting,
}: MastheadHeroProps) {
  const baseKey = leadStory?.id ?? '';
  const briefingBaseKey = dailyBriefing?.generatedAt ?? '';

  const [override, setOverride] = useState<{
    baseKey: string;
    story: NewsItem | null;
    highlights: NewsItem[];
  } | null>(null);

  const [briefingOverride, setBriefingOverride] = useState<{
    baseKey: string;
    data: DailyAiBriefing;
  } | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [regenError, setRegenError] = useState<string | null>(null);

  const story = override && override.baseKey === baseKey ? override.story : leadStory;
  const highlights =
    override && override.baseKey === baseKey ? override.highlights : leadHighlights;
  const activeBriefing =
    briefingOverride && briefingOverride.baseKey === briefingBaseKey
      ? briefingOverride.data
      : dailyBriefing;

  useEffect(() => {
    const onRefreshed = (event: Event) => {
      const detail = (event as CustomEvent<NewsBriefing>).detail;
      if (!detail) return;
      setOverride({
        baseKey,
        story: detail.leadStory,
        highlights: detail.leadHighlights,
      });
    };
    window.addEventListener('mb:news-refreshed', onRefreshed);
    return () => window.removeEventListener('mb:news-refreshed', onRefreshed);
  }, [baseKey]);

  const handleRegenerateBriefing = async () => {
    if (isRegenerating) return;
    setIsRegenerating(true);
    setRegenError(null);
    try {
      const res = await fetch('/api/briefing', {
        method: 'POST',
        cache: 'no-store',
      });
      if (!res.ok) {
        throw new Error('Regenerate failed');
      }
      const fresh = (await res.json()) as DailyAiBriefing;
      setBriefingOverride({ baseKey: briefingBaseKey, data: fresh });
    } catch {
      setRegenError('Unable to refresh the daily briefing right now.');
    } finally {
      setIsRegenerating(false);
    }
  };

  return (
    <div className="flex flex-col gap-gutter-md">
      <div className="flex flex-wrap items-center gap-x-gutter-md gap-y-1 font-mono text-label-sm uppercase tabular-nums">
        <span className="text-primary">
          NO. {editionNumber} · {locationName.toUpperCase()}
        </span>
        <span className="text-outline">
          SUNRISE {sunrise} · SUNSET {sunset}
        </span>
      </div>

      {activeBriefing ? (
        <>
          <div className="flex flex-col gap-gutter-sm">
            <div className="flex items-center justify-between gap-gutter-sm">
              <span className="font-mono text-label-sm uppercase text-tertiary tabular-nums truncate">
                GLOBAL FINANCE &amp; TECH · {activeBriefing.sourceCount} SOURCES
              </span>
              <button
                type="button"
                onClick={() => void handleRegenerateBriefing()}
                disabled={isRegenerating}
                aria-label="Regenerate daily briefing"
                title="Regenerate daily briefing"
                className="inline-flex items-center justify-center min-h-[32px] min-w-[32px] rounded-sm text-outline hover:text-primary focus-visible:outline focus-visible:outline-1 focus-visible:outline-primary transition-colors duration-120 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${isRegenerating ? 'animate-spin text-primary' : ''}`}
                  aria-hidden="true"
                />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="group text-left outline-none cursor-pointer"
            >
              <h1 className="font-display text-display-lg-mobile md:text-[2.25rem] md:leading-[1.08] lg:text-[2.85rem] lg:leading-[1.06] text-on-surface group-hover:text-primary group-focus-visible:underline decoration-primary/70 underline-offset-4 transition-colors duration-120 ease-out text-balance">
                {activeBriefing.headline}
              </h1>
            </button>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-gutter-md items-start pt-1">
              {activeBriefing.imageUrl ? (
                <button
                  type="button"
                  onClick={() => setModalOpen(true)}
                  aria-label="Open full morning briefing"
                  className="sm:col-span-5 group relative aspect-[16/10] w-full overflow-hidden rounded border border-outline-variant bg-surface-container-lowest text-left focus-visible:outline focus-visible:outline-1 focus-visible:outline-primary cursor-pointer"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={activeBriefing.imageUrl}
                    alt={activeBriefing.imageAlt}
                    className="w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
                  />
                  <div
                    className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0d0e10]/65 via-transparent to-transparent"
                    aria-hidden="true"
                  />
                </button>
              ) : null}

              <div
                className={`${
                  activeBriefing.imageUrl ? 'sm:col-span-7' : 'sm:col-span-12'
                } flex flex-col gap-gutter-sm justify-between`}
              >
                <p className="font-body text-body-md text-on-surface-variant text-pretty line-clamp-3">
                  {activeBriefing.deck}
                </p>

                <div className="flex flex-wrap items-center gap-gutter-md pt-0.5">
                  <button
                    type="button"
                    onClick={() => setModalOpen(true)}
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-sm border border-primary/70 bg-surface-container-low text-primary hover:bg-surface-container-high font-mono text-label-sm uppercase transition-colors duration-120 cursor-pointer"
                  >
                    <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Read Full Briefing</span>
                  </button>
                  {regenError ? (
                    <span className="font-mono text-label-sm text-error">{regenError}</span>
                  ) : null}
                </div>
              </div>
            </div>
          </div>

          {highlights.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md pt-gutter-md mt-gutter-xs border-t border-outline-variant/80">
              {highlights.map((item) => (
                <a
                  key={item.id}
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex flex-col gap-1 focus-visible:outline focus-visible:outline-1 focus-visible:outline-primary rounded-sm"
                >
                  <span className="inline-flex items-center gap-1 font-mono text-label-sm uppercase text-outline tabular-nums">
                    {item.sourcePriority === 'high' ? (
                      <Star
                        className="w-3 h-3 fill-primary text-primary shrink-0"
                        aria-hidden="true"
                      />
                    ) : null}
                    <span>
                      {item.shortSource} · {item.relativeTime}
                    </span>
                  </span>
                  <span className="font-headline text-title-md text-on-surface group-hover:text-primary transition-colors duration-120 ease-out line-clamp-2 leading-snug">
                    {item.title}
                  </span>
                </a>
              ))}
            </div>
          ) : null}

          <BriefingModal
            briefing={activeBriefing}
            editionNumber={editionNumber}
            locationName={locationName}
            open={modalOpen}
            onClose={() => setModalOpen(false)}
            onRegenerate={() => void handleRegenerateBriefing()}
            isRegenerating={isRegenerating}
            regenError={regenError}
          />
        </>
      ) : story ? (
        <>
          <div className="flex flex-col gap-gutter-sm">
            <span className="inline-flex items-center gap-1.5 font-mono text-label-sm uppercase text-tertiary tabular-nums">
              {story.sourcePriority === 'high' ? (
                <Star
                  className="w-3 h-3 fill-primary text-primary shrink-0"
                  aria-hidden="true"
                />
              ) : null}
              <span>
                {story.sourceName.toUpperCase()} · {story.relativeTime.toUpperCase()}
              </span>
            </span>

            <a
              href={story.url}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex flex-col gap-gutter-sm focus-visible:outline focus-visible:outline-1 focus-visible:outline-primary rounded-sm"
            >
              <h1 className="font-display text-display-lg-mobile md:text-[2.25rem] md:leading-[1.1] lg:text-display-lg text-on-surface group-hover:text-primary transition-colors duration-120 ease-out text-balance leading-[1.08]">
                {story.title}
              </h1>
              <p className="font-body text-body-md text-on-surface-variant max-w-prose text-pretty line-clamp-3">
                {story.summary}
              </p>
              <span className="font-mono text-label-sm text-primary group-hover:underline w-fit">
                Read on {story.shortSource} ↗
              </span>
            </a>
          </div>

          {highlights.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md pt-gutter-md mt-gutter-xs border-t border-outline-variant/80">
              {highlights.map((item) => (
                <a
                  key={item.id}
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex flex-col gap-1 focus-visible:outline focus-visible:outline-1 focus-visible:outline-primary rounded-sm"
                >
                  <span className="inline-flex items-center gap-1 font-mono text-label-sm uppercase text-outline tabular-nums">
                    {item.sourcePriority === 'high' ? (
                      <Star
                        className="w-3 h-3 fill-primary text-primary shrink-0"
                        aria-hidden="true"
                      />
                    ) : null}
                    <span>
                      {item.shortSource} · {item.relativeTime}
                    </span>
                  </span>
                  <span className="font-headline text-title-md text-on-surface group-hover:text-primary transition-colors duration-120 ease-out line-clamp-2 leading-snug">
                    {item.title}
                  </span>
                </a>
              ))}
            </div>
          ) : null}
        </>
      ) : (
        <div className="flex flex-col gap-gutter-sm">
          <h1 className="font-display text-display-lg-mobile md:text-[2.25rem] md:leading-[1.1] lg:text-display-lg text-on-surface text-balance">
            {fallbackGreeting}
          </h1>
          <p className="font-body text-body-md text-on-surface-variant max-w-prose text-pretty">
            Your daily front page with local weather, tasks, training, electricity rates, and curated dispatches.
          </p>
        </div>
      )}
    </div>
  );
}
