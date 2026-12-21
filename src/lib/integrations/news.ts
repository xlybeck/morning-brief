import 'server-only';
import crypto from 'crypto';
import { XMLParser } from 'fast-xml-parser';
import { HELSINKI_TIMEZONE, isMockMode } from '@/lib/config';
import { getMockNews } from '@/lib/mocks/morningData';
import { createAdminClient } from '@/lib/supabase/admin';
import { formatLocalTime, formatRelativeTime } from '@/lib/time';
import type { NewsBriefing, NewsItem, NewsRegion } from '@/types/briefing';

interface FeedSource {
  region: NewsRegion;
  sourceName: string;
  shortSource: string;
  url: string;
  type: 'rss' | 'nhk_json';
}

const NEWS_FEEDS: FeedSource[] = [
  // Finland
  {
    region: 'finland',
    sourceName: 'Yle News',
    shortSource: 'Yle',
    url: 'https://feeds.yle.fi/uutiset/v1/recent.rss?publisherIds=YLE_NEWS',
    type: 'rss',
  },
  {
    region: 'finland',
    sourceName: 'Helsingin Sanomat',
    shortSource: 'HS',
    url: 'https://www.hs.fi/rss/teasers/etusivu.xml',
    type: 'rss',
  },
  // Europe
  {
    region: 'europe',
    sourceName: 'Politico Europe',
    shortSource: 'Politico',
    url: 'https://www.politico.eu/feed/',
    type: 'rss',
  },
  {
    region: 'europe',
    sourceName: 'Euronews',
    shortSource: 'Euronews',
    url: 'https://www.euronews.com/rss?level=theme&name=news',
    type: 'rss',
  },
  {
    region: 'europe',
    sourceName: 'BBC Europe',
    shortSource: 'BBC',
    url: 'https://feeds.bbci.co.uk/news/world/europe/rss.xml',
    type: 'rss',
  },
  // Japan
  {
    region: 'japan',
    sourceName: 'NHK World',
    shortSource: 'NHK',
    url: 'https://www3.nhk.or.jp/nhkworld/data/en/news/all.json',
    type: 'nhk_json',
  },
  {
    region: 'japan',
    sourceName: 'The Japan Times',
    shortSource: 'Japan Times',
    url: 'https://www.japantimes.co.jp/feed/',
    type: 'rss',
  },
  // Worldwide
  {
    region: 'world',
    sourceName: 'BBC World',
    shortSource: 'BBC',
    url: 'https://feeds.bbci.co.uk/news/world/rss.xml',
    type: 'rss',
  },
  {
    region: 'world',
    sourceName: 'Associated Press',
    shortSource: 'AP',
    url: 'https://news.google.com/rss/search?q=when:24h+site:apnews.com&ceid=US:en&hl=en-US&gl=US',
    type: 'rss',
  },
  {
    region: 'world',
    sourceName: 'Reuters',
    shortSource: 'Reuters',
    url: 'https://news.google.com/rss/search?q=when:24h+site:reuters.com&ceid=US:en&hl=en-US&gl=US',
    type: 'rss',
  },
];

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  trimValues: true,
});

export function stripHtmlAndDecode(input: unknown): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractText(val: unknown): string {
  if (typeof val === 'string') return val;
  if (typeof val === 'number') return String(val);
  if (val && typeof val === 'object' && '#text' in val) {
    return String((val as { '#text'?: unknown })['#text'] ?? '');
  }
  return '';
}

function extractLink(val: unknown): string {
  if (typeof val === 'string') return val.trim();
  if (Array.isArray(val)) {
    const first = val[0];
    return extractLink(first);
  }
  if (val && typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    if (typeof obj['@_href'] === 'string') return obj['@_href'].trim();
    if (typeof obj['#text'] === 'string') return obj['#text'].trim();
  }
  return '';
}

function normalizeTitleKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .split(/\s+/)
    .slice(0, 7)
    .join(' ');
}

function hashUrl(url: string): string {
  return crypto.createHash('sha1').update(url).digest('hex').slice(0, 16);
}

/**
 * Pure helper (exported for unit tests): parses RSS/Atom XML into NewsItem[].
 */
export function parseRssFeedXml(
  xml: string,
  meta: { region: NewsRegion; sourceName: string; shortSource: string },
  now: Date = new Date()
): NewsItem[] {
  const parsed = xmlParser.parse(xml) as {
    rss?: { channel?: { item?: unknown } };
    feed?: { entry?: unknown };
  };

  const rawItems = parsed?.rss?.channel?.item ?? parsed?.feed?.entry ?? [];
  const itemsArr = Array.isArray(rawItems) ? rawItems : [rawItems];

  const results: NewsItem[] = [];
  for (const raw of itemsArr.slice(0, 10)) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const title = stripHtmlAndDecode(extractText(item.title));
    const url = extractLink(item.link);
    if (!title || !url || !/^https?:\/\//i.test(url)) continue;

    const rawDesc =
      extractText(item.description) ||
      extractText(item.summary) ||
      extractText(item['content:encoded']) ||
      '';
    const summary = stripHtmlAndDecode(rawDesc).slice(0, 180);

    const dateStr =
      extractText(item.pubDate) ||
      extractText(item.published) ||
      extractText(item.updated) ||
      now.toISOString();
    const pubDate = new Date(dateStr);
    const validDate = Number.isNaN(pubDate.getTime()) ? now : pubDate;

    results.push({
      id: `${meta.region}-${hashUrl(url)}`,
      region: meta.region,
      sourceName: meta.sourceName,
      shortSource: meta.shortSource,
      title: title.replace(/\s+-\s+(Reuters|AP News|Associated Press)$/i, ''),
      summary: summary || `Latest dispatch from ${meta.sourceName}.`,
      url,
      publishedAt: validDate.toISOString(),
      publishedLabel: formatLocalTime(validDate, HELSINKI_TIMEZONE),
      relativeTime: formatRelativeTime(validDate, now),
    });
  }

  return results;
}

/**
 * Pure helper (exported for unit tests): deduplicates by URL & title stem and caps per region.
 */
export function deduplicateAndCapNews(items: NewsItem[], maxPerRegion: number = 5): NewsItem[] {
  const seenUrls = new Set<string>();
  const seenTitles = new Set<string>();

  const sorted = [...items].sort(
    (a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime()
  );

  const unique: NewsItem[] = [];
  for (const item of sorted) {
    const cleanUrl = item.url.split('?')[0].toLowerCase();
    const titleKey = normalizeTitleKey(item.title);
    if (seenUrls.has(cleanUrl) || (titleKey && seenTitles.has(titleKey))) continue;
    seenUrls.add(cleanUrl);
    if (titleKey) seenTitles.add(titleKey);
    unique.push(item);
    if (unique.length >= maxPerRegion) break;
  }

  return unique;
}

async function fetchSingleFeed(source: FeedSource, now: Date): Promise<NewsItem[]> {
  const res = await fetch(source.url, {
    headers: {
      'User-Agent': 'MorningEdition/1.0 (+https://github.com/morning-edition/morning-brief)',
      Accept: source.type === 'nhk_json' ? 'application/json' : 'application/rss+xml, application/xml, text/xml',
    },
    next: { revalidate: 1200 },
    signal: AbortSignal.timeout(5500),
  });

  if (!res.ok) {
    throw new Error(`${source.sourceName} HTTP ${res.status}`);
  }

  if (source.type === 'nhk_json') {
    const data = (await res.json()) as {
      data?: Array<{
        id?: string;
        title?: string;
        description?: string;
        page_url?: string;
        updated_at?: string;
      }>;
    };
    return (data.data ?? []).slice(0, 8).map((entry) => {
      const url = entry.page_url
        ? entry.page_url.startsWith('http')
          ? entry.page_url
          : `https://www3.nhk.or.jp${entry.page_url}`
        : 'https://www3.nhk.or.jp/nhkworld/';
      const d = entry.updated_at ? new Date(Number(entry.updated_at) || entry.updated_at) : now;
      const validDate = Number.isNaN(d.getTime()) ? now : d;
      return {
        id: `japan-${hashUrl(url + (entry.id || ''))}`,
        region: 'japan' as NewsRegion,
        sourceName: source.sourceName,
        shortSource: source.shortSource,
        title: stripHtmlAndDecode(entry.title),
        summary: stripHtmlAndDecode(entry.description).slice(0, 180) || 'Latest dispatch from NHK World.',
        url,
        publishedAt: validDate.toISOString(),
        publishedLabel: formatLocalTime(validDate, HELSINKI_TIMEZONE),
        relativeTime: formatRelativeTime(validDate, now),
      };
    }).filter((i) => i.title.length > 0);
  }

  const xml = await res.text();
  return parseRssFeedXml(xml, source, now);
}

async function persistNewsCache(regions: Record<NewsRegion, NewsItem[]>) {
  const admin = createAdminClient();
  if (!admin) return;
  try {
    const rows = (Object.entries(regions) as Array<[NewsRegion, NewsItem[]]>).flatMap(
      ([region, items]) =>
        items.map((item) => ({
          region,
          url_hash: hashUrl(item.url),
          title: item.title,
          summary: item.summary,
          url: item.url,
          source_name: item.sourceName,
          published_at: item.publishedAt,
          fetched_at: new Date().toISOString(),
        }))
    );
    if (rows.length > 0) {
      await admin.from('news_cache').upsert(rows, { onConflict: 'region,url_hash' });
    }
  } catch {
    // Non-blocking cache write
  }
}

export async function fetchNewsBriefing(now: Date = new Date()): Promise<NewsBriefing> {
  if (isMockMode()) {
    return getMockNews(now);
  }

  const settled = await Promise.allSettled(
    NEWS_FEEDS.map((source) => fetchSingleFeed(source, now))
  );

  const buckets: Record<NewsRegion, NewsItem[]> = {
    finland: [],
    europe: [],
    japan: [],
    world: [],
  };

  settled.forEach((result, idx) => {
    if (result.status === 'fulfilled') {
      const region = NEWS_FEEDS[idx].region;
      buckets[region].push(...result.value);
    }
  });

  const regions: Record<NewsRegion, NewsItem[]> = {
    finland: deduplicateAndCapNews(buckets.finland, 5),
    europe: deduplicateAndCapNews(buckets.europe, 5),
    japan: deduplicateAndCapNews(buckets.japan, 5),
    world: deduplicateAndCapNews(buckets.world, 5),
  };

  void persistNewsCache(regions);

  return {
    regions,
    fetchedAt: now.toISOString(),
    isMock: false,
  };
}
