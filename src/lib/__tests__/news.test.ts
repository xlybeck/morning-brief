import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import {
  deduplicateAndCapNews,
  parseRssFeedXml,
  stripHtmlAndDecode,
} from '@/lib/integrations/news';

describe('news RSS parsing & deduplication', () => {
  it('strips HTML tags and decodes common entities', () => {
    expect(stripHtmlAndDecode('<p>Wind &amp; Solar &quot;surge&quot; in FI</p>')).toBe(
      'Wind & Solar "surge" in FI'
    );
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
});
