import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import {
  discoverNewsSources,
  expandTopicQuery,
  extractJsonObject,
  verifyCandidateFeedUrl,
} from '@/lib/integrations/newsDiscovery';

const originalFetch = global.fetch;
const originalGeminiKey = process.env.GEMINI_API_KEY;

afterEach(() => {
  global.fetch = originalFetch;
  if (originalGeminiKey === undefined) {
    delete process.env.GEMINI_API_KEY;
  } else {
    process.env.GEMINI_API_KEY = originalGeminiKey;
  }
});

describe('newsDiscovery helpers', () => {
  it('extracts JSON from raw text and fenced Markdown blocks', () => {
    expect(extractJsonObject('{"suggestedTopic":"WoW","sources":[]}')).toEqual({
      suggestedTopic: 'WoW',
      sources: [],
    });
    expect(
      extractJsonObject('Here you go:\n```json\n{"suggestedTopic":"Formula 1","sources":[]}\n```')
    ).toEqual({
      suggestedTopic: 'Formula 1',
      sources: [],
    });
    expect(extractJsonObject('not json at all')).toBeNull();
  });

  it('expands common shorthand queries cleanly', () => {
    expect(expandTopicQuery('wow')).toBe('World of Warcraft');
    expect(expandTopicQuery('F1')).toBe('Formula 1');
    expect(expandTopicQuery('Nordic startups')).toBe('Nordic startups');
  });

  it('keeps valid direct RSS XML feeds and falls back to site feed on 404', async () => {
    global.fetch = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('wowhead.com')) {
        return new Response(
          '<?xml version="1.0"?><rss version="2.0"><channel><title>Wowhead</title><item><title>Patch Notes</title></item></channel></rss>',
          { status: 200 }
        );
      }
      return new Response('<html>not found</html>', { status: 404 });
    }) as typeof fetch;

    const direct = await verifyCandidateFeedUrl(
      'https://www.wowhead.com/news/rss/all',
      'wowhead.com'
    );
    expect(direct).toEqual({
      url: 'https://www.wowhead.com/news/rss/all',
      feedType: 'direct',
    });

    const fallback = await verifyCandidateFeedUrl(
      'https://www.icy-veins.com/wow/news/rss',
      'icy-veins.com'
    );
    expect(fallback).toEqual({
      url: 'https://news.google.com/rss/search?q=when:24h+site:icy-veins.com&ceid=US:en&hl=en-US&gl=US',
      feedType: 'site',
    });
  });

  it('discovers verified WoW sources including Wowhead without requiring an AI key', async () => {
    delete process.env.GEMINI_API_KEY;
    global.fetch = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('wowhead.com/news/rss/all')) {
        return new Response(
          '<?xml version="1.0"?><rss version="2.0"><channel><title>Wowhead</title><item><title>Latest WoW News</title></item></channel></rss>',
          { status: 200 }
        );
      }
      return new Response(
        '<?xml version="1.0"?><rss version="2.0"><channel></channel></rss>',
        { status: 200 }
      );
    }) as typeof fetch;

    const result = await discoverNewsSources('wow', 'lead');
    expect(result.suggestedTopic).toBe('World of Warcraft');
    expect(result.usedAi).toBe(false);
    expect(result.sources.some((s) => s.name === 'Wowhead' && s.feedType === 'direct')).toBe(
      true
    );
    expect(result.sources.some((s) => s.name === 'Icy Veins')).toBe(true);
    expect(result.sources.every((s) => s.placement === 'lead')).toBe(true);
  });
});
