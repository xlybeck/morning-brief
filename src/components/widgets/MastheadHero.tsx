'use client';

import { Star } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { NewsBriefing, NewsItem } from '@/types/briefing';

interface MastheadHeroProps {
  editionNumber: number;
  locationName: string;
  sunrise: string;
  sunset: string;
  leadStory: NewsItem | null;
  leadHighlights: NewsItem[];
  fallbackGreeting: string;
}

export function MastheadHero({
  editionNumber,
  locationName,
  sunrise,
  sunset,
  leadStory,
  leadHighlights,
  fallbackGreeting,
}: MastheadHeroProps) {
  const baseKey = leadStory?.id ?? '';
  const [override, setOverride] = useState<{
    baseKey: string;
    story: NewsItem | null;
    highlights: NewsItem[];
  } | null>(null);

  const story = override && override.baseKey === baseKey ? override.story : leadStory;
  const highlights =
    override && override.baseKey === baseKey ? override.highlights : leadHighlights;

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

      {story ? (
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
