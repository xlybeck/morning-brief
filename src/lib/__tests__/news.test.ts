import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import {
  deduplicateAndCapNews,
  parseRssFeedXml,
  selectLeadStory,
  stripHtmlAndDecode,
} from '@/lib/integrations/news';

describe('news RSS parsing & deduplication', () => {
  it('strips HTML tags and decodes common and numeric entities', () => {
    expect(
      stripHtmlAndDecode(
        '<p>Wind &amp; Solar &#8220;surge&#8221; in Finland&#8217;s grid &#x2014; fast</p>'
      )
    ).toBe('Wind & Solar \u201Csurge\u201D in Finland\u2019s grid \u2014 fast');
  });

  it('parses RSS XML items and deduplicates identical stories', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <rss version="2.0"><channel>
        <item>
          <title>Nordic grid hits wind power record</title>
          <link>https://example.com/article-1</link>
          <description><![CDATA[<p>Output climbs across Ostrobothnia &amp; Lapland.</p>]]></description>
          <pubDate>Mon, 21 Dec 2026 06:00:00 GMT</pubDate>
        </item>
        <item>
          <title>Nordic grid hits wind power record!</title>
          <link>https://example.com/article-1?utm=rss</link>
          <description>Duplicate entry</description>
          <pubDate>Mon, 21 Dec 2026 05:55:00 GMT</pubDate>
        </item>
        <item>
          <title>Helsinki winter rail switches upgraded</title>
          <link>https://example.com/article-2</link>
          <description>Maintenance continues ahead of cold snap.</description>
          <pubDate>Mon, 21 Dec 2026 05:30:00 GMT</pubDate>
        </item>
      </channel></rss>`;

    const items = parseRssFeedXml(xml, {
      region: 'finland',
      sourceName: 'Yle News',
      shortSource: 'Yle',
    });
    expect(items).toHaveLength(3);
    expect(items[0].summary).toBe('Output climbs across Ostrobothnia & Lapland.');

    const deduped = deduplicateAndCapNews(items, 5);
    expect(deduped).toHaveLength(2);
    expect(deduped[0].url).toBe('https://example.com/article-1');
  });

  it('prefers rel="alternate" link in Atom feeds', () => {
    const atom = `<?xml version="1.0" encoding="UTF-8"?>
      <feed xmlns="http://www.w3.org/2005/Atom">
        <entry>
          <title>New AI chip architecture enters testing</title>
          <link rel="self" href="https://example.com/self.xml" />
          <link rel="alternate" href="https://example.com/ai-chip" />
          <summary>Researchers benchmark a novel optical interconnect designed for inference.</summary>
          <updated>2026-12-21T07:00:00Z</updated>
        </entry>
      </feed>`;

    const items = parseRssFeedXml(atom, {
      region: 'world',
      sourceName: 'The Verge',
      shortSource: 'The Verge',
    });
    expect(items).toHaveLength(1);
    expect(items[0].url).toBe('https://example.com/ai-chip');
  });

  it('ranks a fresh substantive Tech/AI story as lead and diversifies highlights', () => {
    const now = new Date('2026-12-21T12:00:00Z');
    const makeItem = (
      id: string,
      sourceName: string,
      shortSource: string,
      title: string,
      summary: string,
      hoursAgo: number
    ) => ({
      id,
      region: 'world' as const,
      sourceName,
      shortSource,
      title,
      summary,
      url: `https://example.com/${id}`,
      publishedAt: new Date(now.getTime() - hoursAgo * 3_600_000).toISOString(),
      publishedLabel: '10:00',
      relativeTime: `${hoursAgo}h ago`,
    });

    const candidates = [
      makeItem(
        'old-1',
        'Wired',
        'Wired',
        'General lifestyle trend roundup',
        'A brief note about seasonal habits across several cities.',
        30
      ),
      makeItem(
        'ai-lead',
        'MIT Technology Review',
        'MIT Tech Review',
        'Breakthrough AI chip cuts data center compute energy in half',
        'New semiconductor research demonstrates optical interconnects capable of training frontier AI models with dramatically lower power draw.',
        2
      ),
      makeItem(
        'ai-mit-2',
        'MIT Technology Review',
        'MIT Tech Review',
        'Quantum error correction software hits new milestone',
        'Engineers report a major step forward in fault-tolerant quantum compute reliability for commercial research.',
        3
      ),
      makeItem(
        'ars-1',
        'Ars Technica',
        'Ars Technica',
        'Open-weight AI reasoning model rivals proprietary systems',
        'Independent benchmarks show rapid efficiency gains in local inference software across consumer GPUs.',
        4
      ),
      makeItem(
        'tc-1',
        'TechCrunch',
        'TechCrunch',
        'European robotics startup raises Series B for autonomous inspection',
        'The company builds winter-ready inspection robots for energy infrastructure and rail networks.',
        5
      ),
    ];

    const { leadStory, leadHighlights } = selectLeadStory(candidates, now);
    expect(leadStory?.id).toBe('ai-lead');
    expect(leadHighlights).toHaveLength(2);
    expect(new Set(leadHighlights.map((h) => h.shortSource)).size).toBe(2);
    expect(leadHighlights.some((h) => h.shortSource === 'MIT Tech Review')).toBe(false);
  });
});
