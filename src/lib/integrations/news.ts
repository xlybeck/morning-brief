import 'server-only';
import crypto from 'crypto';
import { cache } from 'react';
import { XMLParser } from 'fast-xml-parser';
import { HELSINKI_TIMEZONE, isModuleMock } from '@/lib/config';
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
    url: 'https://news.google.com/rss/search?q=when:24h+site:nhk.or.jp/nhkworld&ceid=US:en&hl=en-US&gl=US',
    type: 'rss',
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

const LEAD_TECH_FEEDS: FeedSource[] = [
  {
    region: 'world',
    sourceName: 'MIT Technology Review',
    shortSource: 'MIT Tech Review',
    url: 'https://www.technologyreview.com/feed/',
    type: 'rss',
  },
  {
    region: 'world',
    sourceName: 'Ars Technica',
    shortSource: 'Ars Technica',
    url: 'https://feeds.arstechnica.com/arstechnica/technology-lab',
    type: 'rss',
  },
  {
    region: 'world',
    sourceName: 'TechCrunch',
    shortSource: 'TechCrunch',
    url: 'https://techcrunch.com/category/artificial-intelligence/feed/',
    type: 'rss',
  },
  {
    region: 'world',
    sourceName: 'The Verge',
    shortSource: 'The Verge',
    url: 'https://www.theverge.com/rss/index.xml',
    type: 'rss',
  },
  {
    region: 'world',
    sourceName: 'Wired',
    shortSource: 'Wired',
    url: 'https://www.wired.com/feed/rss',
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
    .replace(/&#x([0-9a-f]+);/gi, (match, hex: string) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : match;
    })
    .replace(/&#(\d+);/g, (match, dec: string) => {
      const code = Number(dec);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : match;
    })
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&rsquo;|&lsquo;/g, "'")
    .replace(/&rdquo;|&ldquo;/g, '"')
    .replace(/&mdash;/g, '-')
    .replace(/&ndash;/g, '-')
    .replace(/&hellip;/g, '...')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function truncateSummary(text: string, maxLen: number = 190): string {
  if (text.length <= maxLen) return text;
  const sliced = text.slice(0, maxLen);
  const lastSpace = sliced.lastIndexOf(' ');
  const trimmed = lastSpace > maxLen * 0.6 ? sliced.slice(0, lastSpace) : sliced;
  return `${trimmed.replace(/[,;:\s]+$/, '')}...`;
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
    const alternate = val.find(
      (entry) =>
        entry &&
        typeof entry === 'object' &&
        ((entry as Record<string, unknown>)['@_rel'] === 'alternate' ||
          !(entry as Record<string, unknown>)['@_rel']) &&
        typeof (entry as Record<string, unknown>)['@_href'] === 'string'
    );
    if (alternate) return extractLink(alternate);
    return extractLink(val[0]);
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
    const summary = truncateSummary(stripHtmlAndDecode(rawDesc), 190);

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
      title: title.replace(
        /\s+[-|]\s+(Reuters|AP News|Associated Press|NHK WORLD-JAPAN(?:\s+NEWS)?|NHK World|NHK)$/i,
        ''
      ),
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

const LEAD_TOPIC_PATTERNS: RegExp[] = [
  /\bai\b/i,
  /artificial intelligence/i,
  /\bllm\b/i,
  /\bmodel\b/i,
  /openai/i,
  /anthropic/i,
  /deepmind/i,
  /gemini/i,
  /nvidia/i,
  /\bchip\b/i,
  /semiconductor/i,
  /quantum/i,
  /robotics/i,
  /\brobot\b/i,
  /autonomous/i,
  /compute/i,
  /data center/i,
  /software/i,
  /cyber/i,
  /startup/i,
  /breakthrough/i,
  /fusion/i,
  /battery/i,
  /\bspace\b/i,
  /research/i,
  /apple/i,
  /google/i,
  /microsoft/i,
  /\bmeta\b/i,
];

/**
 * Pure helper (exported for unit tests): ranks Tech/AI/Innovation candidates
 * by recency, topic relevance, editorial substance, and outlet diversity.
 */
export function selectLeadStory(
  candidates: NewsItem[],
  now: Date = new Date()
): { leadStory: NewsItem | null; leadHighlights: NewsItem[] } {
  const unique = deduplicateAndCapNews(candidates, 30);
  if (unique.length === 0) {
    return { leadStory: null, leadHighlights: [] };
  }

  const scored = unique
    .map((item) => {
      const pubMs = new Date(item.publishedAt).getTime();
      const ageH = Number.isNaN(pubMs)
        ? 48
        : Math.max(0, (now.getTime() - pubMs) / 3_600_000);

      let recencyScore = 0;
      if (ageH <= 18) {
        recencyScore = 40 - (ageH / 18) * 12;
      } else if (ageH <= 48) {
        recencyScore = Math.max(0, 28 * (1 - (ageH - 18) / 30));
      }

      let topicScore = 0;
      for (const rx of LEAD_TOPIC_PATTERNS) {
        if (rx.test(item.title)) topicScore += 8;
        else if (rx.test(item.summary)) topicScore += 3;
      }
      topicScore = Math.min(36, topicScore);

      const hasSubstance =
        item.summary.length >= 50 && !item.summary.startsWith('Latest dispatch from');
      const substanceScore = hasSubstance ? 10 : 0;

      const outletBoost =
        item.sourceName === 'MIT Technology Review' || item.sourceName === 'Ars Technica'
          ? 6
          : 0;

      return { item, score: recencyScore + topicScore + substanceScore + outletBoost };
    })
    .sort((a, b) => b.score - a.score);

  const leadStory = scored[0].item;
  const leadHighlights: NewsItem[] = [];
  const usedSources = new Set<string>([leadStory.shortSource]);

  for (const entry of scored.slice(1)) {
    if (leadHighlights.length >= 2) break;
    if (!usedSources.has(entry.item.shortSource)) {
      leadHighlights.push(entry.item);
      usedSources.add(entry.item.shortSource);
    }
  }

  if (leadHighlights.length < 2) {
    for (const entry of scored.slice(1)) {
      if (leadHighlights.length >= 2) break;
      if (!leadHighlights.some((h) => h.id === entry.item.id)) {
        leadHighlights.push(entry.item);
      }
    }
  }

  return { leadStory, leadHighlights };
}

async function fetchSingleFeed(source: FeedSource, now: Date): Promise<NewsItem[]> {
  const res = await fetch(source.url, {
    headers: {
      'User-Agent': 'MorningEdition/1.0 (https://github.com/xlybeck/morning-brief)',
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
  if (isModuleMock('news')) {
    return getMockNews(now);
  }

  const [regionalSettled, techSettled] = await Promise.all([
    Promise.allSettled(NEWS_FEEDS.map((source) => fetchSingleFeed(source, now))),
    Promise.allSettled(LEAD_TECH_FEEDS.map((source) => fetchSingleFeed(source, now))),
  ]);

  const buckets: Record<NewsRegion, NewsItem[]> = {
    finland: [],
    europe: [],
    japan: [],
    world: [],
  };

  regionalSettled.forEach((result, idx) => {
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

  const techCandidates: NewsItem[] = [];
  techSettled.forEach((result) => {
    if (result.status === 'fulfilled') {
      techCandidates.push(...result.value);
    }
  });

  const leadPool =
    techCandidates.length > 0
      ? techCandidates
      : [...regions.world, ...regions.europe, ...regions.finland];
  const { leadStory, leadHighlights } = selectLeadStory(leadPool, now);

  void persistNewsCache(regions);

  return {
    regions,
    leadStory,
    leadHighlights,
    fetchedAt: now.toISOString(),
    isMock: false,
  };
}

const memoize =
  typeof cache === 'function'
    ? cache
    : <T extends (...args: never[]) => unknown>(fn: T): T => fn;

export const getCachedNewsBriefing = memoize(() => fetchNewsBriefing());
