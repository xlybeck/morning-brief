import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import {
  BRIEFING_TTL_MS,
  FALLBACK_IMAGE_URL,
  buildFallbackBriefing,
  collectSourcePool,
  isBriefingCacheFresh,
  parseBriefingJson,
} from '@/lib/integrations/dailyBriefing';
import type { MarketsBriefing, NewsBriefing, NewsItem } from '@/types/briefing';

const now = new Date('2026-12-23T07:00:00Z');

function makeItem(
  id: string,
  title: string,
  summary: string,
  sourceName: string,
  region: NewsItem['region'] = 'world',
  sourcePriority: NewsItem['sourcePriority'] = 'normal'
): NewsItem {
  return {
    id,
    region,
    sourceName,
    shortSource: sourceName,
    title,
    summary,
    url: `https://example.com/${id}`,
    publishedAt: '2026-12-23T06:00:00Z',
    publishedLabel: '08:00',
    relativeTime: '1h ago',
    sourcePriority,
  };
}

const samplePool: NewsItem[] = [
  makeItem(
    'ai-1',
    'New optical AI chip reduces inference power draw',
    'Researchers unveiled a silicon photonics chip designed for lower data center energy consumption.',
    'MIT Tech Review',
    'world',
    'high'
  ),
  makeItem(
    'fin-1',
    'European equities edge higher ahead of ECB remarks',
    'STOXX 600 rose modestly as investors watched rate signals and energy prices.',
    'Politico Europe',
    'europe'
  ),
  makeItem(
    'fin-2',
    'Nordic grid capacity expands with new battery hubs',
    'Grid operators added storage capacity across Finland and Sweden.',
    'Yle News',
    'finland'
  ),
];

describe('dailyBriefing helpers', () => {
  it('parses fenced JSON, strips em-dashes, and ignores out-of-range citation indices', () => {
    const raw = `\`\`\`json
    {
      "headline": "AI efficiency \u2014 meets steadier European markets",
      "deck": "Semiconductor gains and calmer macro signals anchor the morning.",
      "keyTakeaways": ["Optical chips cut power draw", "European equities edge higher"],
      "sections": [
        { "heading": "Global Markets & Macro", "body": "Rates remain steady \u2014 Europe watches energy." },
        { "heading": "Technology & AI", "body": "Photonics hardware advances data center efficiency." }
      ],
      "citedIndices": [1, 2, 99, 0, -3],
      "imagePrompt": "Minimalist glass trading floor merged with glowing silicon wafer horizon.",
      "imageCaption": "Dawn over European markets and computing."
    }
    \`\`\``;

    const result = parseBriefingJson(raw, samplePool, '2026-12-23', now);
    expect(result).not.toBeNull();
    expect(result?.briefing.headline).toBe('AI efficiency - meets steadier European markets');
    expect(result?.briefing.sections[0].body).not.toContain('\u2014');
    expect(result?.briefing.citedSources).toHaveLength(2);
    expect(result?.briefing.citedSources.map((c) => c.url)).toEqual([
      'https://example.com/ai-1',
      'https://example.com/fin-1',
    ]);
    expect(result?.briefing.isAiGenerated).toBe(true);
    expect(result?.briefing.imageUrl).toBe(FALLBACK_IMAGE_URL);
  });

  it('returns null on invalid JSON or missing required sections', () => {
    expect(parseBriefingJson('not json', samplePool, '2026-12-23', now)).toBeNull();
    expect(
      parseBriefingJson(
        JSON.stringify({ headline: 'Only title', deck: 'Missing sections', sections: [] }),
        samplePool,
        '2026-12-23',
        now
      )
    ).toBeNull();
  });

  it('evaluates cache TTL freshness accurately', () => {
    const fresh = new Date(now.getTime() - BRIEFING_TTL_MS + 60_000).toISOString();
    const stale = new Date(now.getTime() - BRIEFING_TTL_MS - 1_000).toISOString();
    const future = new Date(now.getTime() + 60_000).toISOString();

    expect(isBriefingCacheFresh(fresh, now)).toBe(true);
    expect(isBriefingCacheFresh(stale, now)).toBe(false);
    expect(isBriefingCacheFresh(future, now)).toBe(false);
    expect(isBriefingCacheFresh('invalid-date', now)).toBe(false);
  });

  it('collects and prioritizes finance/tech and high-priority items across all regions', () => {
    const news: NewsBriefing = {
      leadStory: samplePool[0],
      leadHighlights: [samplePool[1]],
      regions: {
        finland: [samplePool[2]],
        europe: [samplePool[1]], // duplicate URL should be removed
        japan: [makeItem('jp-1', 'Local festival opens in Kyoto', 'Cultural event begins.', 'NHK')],
        world: [],
      },
      fetchedAt: now.toISOString(),
      isMock: false,
    };

    const pool = collectSourcePool(news, 10);
    expect(pool).toHaveLength(4);
    expect(pool[0].id).toBe('ai-1');
    expect(pool[pool.length - 1].id).toBe('jp-1');
  });

  it('builds a structured deterministic fallback briefing with market context', () => {
    const markets: MarketsBriefing = {
      quotes: [
        {
          symbol: 'STOXX600',
          yahooSymbol: '^STOXX',
          name: 'Europe Broad',
          exchange: 'EU',
          price: 540.2,
          currency: 'EUR',
          formattedPrice: '540.20',
          changePercent: 0.45,
          sparkline: [538, 540.2],
          isPositive: true,
          isMock: false,
        },
      ],
      allTickers: [],
      showMarkets: true,
      fetchedAt: now.toISOString(),
      isMock: false,
    };

    const fallback = buildFallbackBriefing(samplePool, markets, '2026-12-23', now);
    expect(fallback.isAiGenerated).toBe(false);
    expect(fallback.sections).toHaveLength(3);
    expect(fallback.sections[0].body).toContain('STOXX600 540.20 (+0.45%)');
    expect(fallback.citedSources.length).toBeGreaterThan(0);
    expect(fallback.imageUrl).toBe(FALLBACK_IMAGE_URL);
  });
});
