import 'server-only';
import crypto from 'crypto';
import { cache } from 'react';
import { XMLParser } from 'fast-xml-parser';
import { HELSINKI_TIMEZONE, isModuleMock } from '@/lib/config';
import { getMockNews } from '@/lib/mocks/morningData';
import {
  DEFAULT_NEWS_SOURCES,
  DEFAULT_NEWS_TOPICS,
  isSafePublicUrl,
} from '@/lib/preferences';
import { getEffectivePreferences } from '@/lib/preferences-server';
import { createAdminClient } from '@/lib/supabase/admin';
import { formatLocalTime, formatRelativeTime } from '@/lib/time';
import type {
  NewsBriefing,
  NewsItem,
  NewsRegion,
  NewsSourcePriority,
  UserPreferences,
} from '@/types/briefing';

interface FeedSource {
  region: NewsRegion;
  sourceName: string;
  shortSource: string;
  url: string;
  type: 'rss' | 'nhk_json';
  isSearchFeed?: boolean;
  priority?: NewsSourcePriority;
  sourceRank?: number;
}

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
  meta: {
    region: NewsRegion;
    sourceName: string;
    shortSource: string;
    isSearchFeed?: boolean;
    priority?: NewsSourcePriority;
    sourceRank?: number;
  },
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
    const rawTitle = stripHtmlAndDecode(extractText(item.title));
    const url = extractLink(item.link);
    if (!rawTitle || !url || !/^https?:\/\//i.test(url)) continue;

    const extractedSource = meta.isSearchFeed
      ? stripHtmlAndDecode(extractText(item.source))
      : '';
    const effectiveSourceName = extractedSource || meta.sourceName;
    const effectiveShortSource = extractedSource
      ? extractedSource.slice(0, 18)
      : meta.shortSource;

    const cleanedTitle = meta.isSearchFeed
      ? rawTitle.replace(/\s+[-|]\s+[^-|]{2,40}$/, '').trim()
      : rawTitle.replace(
          /\s+[-|]\s+(Reuters|AP News|Associated Press|NHK WORLD-JAPAN(?:\s+NEWS)?|NHK World|NHK)$/i,
          ''
        );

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

    const entry: NewsItem = {
      id: `${meta.region}-${hashUrl(url)}`,
      region: meta.region,
      sourceName: effectiveSourceName,
      shortSource: effectiveShortSource,
      title: cleanedTitle || rawTitle,
      summary: summary || `Latest dispatch from ${effectiveSourceName}.`,
      url,
      publishedAt: validDate.toISOString(),
      publishedLabel: formatLocalTime(validDate, HELSINKI_TIMEZONE),
      relativeTime: formatRelativeTime(validDate, now),
    };
    if (meta.priority !== undefined) {
      entry.sourcePriority = meta.priority;
    }
    if (meta.sourceRank !== undefined) {
      entry.sourceRank = meta.sourceRank;
    }
    results.push(entry);
  }

  return results;
}

function computeRecencyScore(publishedAt: string, now: Date): { score: number; ageH: number } {
  const pubMs = new Date(publishedAt).getTime();
  const ageH = Number.isNaN(pubMs)
    ? 48
    : Math.max(0, (now.getTime() - pubMs) / 3_600_000);

  if (ageH <= 18) {
    return { score: 40 - (ageH / 18) * 12, ageH };
  }
  if (ageH <= 48) {
    return { score: Math.max(0, 28 * (1 - (ageH - 18) / 30)), ageH };
  }
  return { score: 0, ageH };
}

/**
 * Pure helper (exported for unit tests): deduplicates by URL & title stem,
 * ranks using source priority and within-section order when present, and caps per region.
 */
export function deduplicateAndCapNews(
  items: NewsItem[],
  maxPerRegion: number = 5,
  now: Date = new Date()
): NewsItem[] {
  const seenUrls = new Set<string>();
  const seenTitles = new Set<string>();

  const hasCustomPriorities = items.some(
    (item) =>
      (item.sourcePriority && item.sourcePriority !== 'normal') ||
      typeof item.sourceRank === 'number'
  );

  const sorted = hasCustomPriorities
    ? [...items]
        .map((item) => {
          const pubMs = new Date(item.publishedAt).getTime();
          const { score: recencyScore } = computeRecencyScore(item.publishedAt, now);
          const priorityBoost =
            item.sourcePriority === 'high'
              ? 18
              : item.sourcePriority === 'low'
                ? -12
                : 0;
          const rankBonus =
            typeof item.sourceRank === 'number' ? Math.max(0, 6 - item.sourceRank) : 0;
          return {
            item,
            score: recencyScore + priorityBoost + rankBonus,
            pubMs: Number.isNaN(pubMs) ? 0 : pubMs,
          };
        })
        .sort((a, b) => b.score - a.score || b.pubMs - a.pubMs)
        .map((entry) => entry.item)
    : [...items].sort(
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

  // Ensure a high-priority source with a fresh story (< 36h) gets a lead card slot
  if (
    unique.length >= 2 &&
    unique[0].sourcePriority !== 'high' &&
    unique[1].sourcePriority !== 'high'
  ) {
    const promoteIdx = unique.findIndex((item, idx) => {
      if (idx < 2 || item.sourcePriority !== 'high') return false;
      return computeRecencyScore(item.publishedAt, now).ageH <= 36;
    });
    if (promoteIdx >= 2) {
      const [promoted] = unique.splice(promoteIdx, 1);
      unique.splice(1, 0, promoted);
    }
  }

  return unique;
}

const BUILTIN_TOPIC_KEYWORDS: Record<string, RegExp[]> = {
  ai: [
    /\bai\b/i,
    /artificial intelligence/i,
    /\bllm\b/i,
    /openai/i,
    /anthropic/i,
    /deepmind/i,
    /gemini/i,
    /\bmodel\b/i,
  ],
  'tech & innovation': [
    /software/i,
    /compute/i,
    /breakthrough/i,
    /startup/i,
    /quantum/i,
    /cyber/i,
    /\btech\b/i,
    /apple/i,
    /google/i,
    /microsoft/i,
    /\bmeta\b/i,
  ],
  semiconductors: [
    /\bchip\b/i,
    /semiconductor/i,
    /nvidia/i,
    /tsmc/i,
    /\bfab\b/i,
    /silicon/i,
    /data center/i,
  ],
  robotics: [/robot/i, /robotics/i, /autonomous/i, /humanoid/i],
  'energy & climate': [
    /energy/i,
    /\bgrid\b/i,
    /battery/i,
    /fusion/i,
    /\bwind\b/i,
    /solar/i,
    /climate/i,
    /nuclear/i,
  ],
  'nordic economy': [
    /nordic/i,
    /finland/i,
    /helsinki/i,
    /sweden/i,
    /\becb\b/i,
    /eurozone/i,
    /economy/i,
  ],
  'finance & markets': [
    /market/i,
    /stocks/i,
    /central bank/i,
    /inflation/i,
    /\bgdp\b/i,
    /\bfed\b/i,
    /earnings/i,
  ],
  'science & space': [
    /\bspace\b/i,
    /rocket/i,
    /nasa/i,
    /science/i,
    /research/i,
    /physics/i,
    /biotech/i,
  ],
  'endurance sports': [
    /marathon/i,
    /running/i,
    /cycling/i,
    /triathlon/i,
    /endurance/i,
    /training/i,
  ],
  japan: [/japan/i, /tokyo/i, /\byen\b/i, /\bboj\b/i, /kyoto/i],
};

const CORE_TECH_TOPICS = new Set([
  'ai',
  'tech & innovation',
  'semiconductors',
  'robotics',
]);

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Pure helper (exported for unit tests): builds regex matchers from user topics.
 */
export function buildTopicPatterns(topics: string[]): RegExp[] {
  const patterns: RegExp[] = [];
  for (const rawTopic of topics) {
    const clean = rawTopic.trim();
    if (!clean) continue;
    const lower = clean.toLowerCase();
    const builtin = BUILTIN_TOPIC_KEYWORDS[lower];
    if (builtin) {
      patterns.push(...builtin);
      continue;
    }
    patterns.push(new RegExp(escapeRegex(clean), 'i'));
    const words = clean
      .split(/[\s&,/]+/)
      .map((w) => w.trim())
      .filter((w) => w.length >= 4);
    for (const w of words) {
      patterns.push(new RegExp(`\\b${escapeRegex(w)}\\b`, 'i'));
    }
  }
  return patterns;
}

/**
 * Pure helper (exported for unit tests): ranks lead candidates by recency,
 * user-defined topic relevance, editorial substance, and outlet diversity.
 */
export function selectLeadStory(
  candidates: NewsItem[],
  now: Date = new Date(),
  topics: string[] = DEFAULT_NEWS_TOPICS
): { leadStory: NewsItem | null; leadHighlights: NewsItem[] } {
  const unique = deduplicateAndCapNews(candidates, 30, now);
  if (unique.length === 0) {
    return { leadStory: null, leadHighlights: [] };
  }

  const patterns = buildTopicPatterns(
    topics.length > 0 ? topics : DEFAULT_NEWS_TOPICS
  );

  const scored = unique
    .map((item) => {
      const { score: recencyScore } = computeRecencyScore(item.publishedAt, now);

      let topicScore = 0;
      for (const rx of patterns) {
        if (rx.test(item.title)) topicScore += 8;
        else if (rx.test(item.summary)) topicScore += 3;
      }
      topicScore = Math.min(40, topicScore);

      const hasSubstance =
        item.summary.length >= 50 && !item.summary.startsWith('Latest dispatch from');
      const substanceScore = hasSubstance ? 10 : 0;

      const priorityBoost =
        item.sourcePriority === 'high'
          ? 16
          : item.sourcePriority === 'low'
            ? -10
            : 0;
      const rankBonus =
        typeof item.sourceRank === 'number' ? Math.max(0, 6 - item.sourceRank) : 0;
      const outletBoost =
        !item.sourcePriority &&
        typeof item.sourceRank !== 'number' &&
        (item.sourceName === 'MIT Technology Review' || item.sourceName === 'Ars Technica')
          ? 6
          : 0;

      return {
        item,
        score: recencyScore + topicScore + substanceScore + priorityBoost + rankBonus + outletBoost,
      };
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

async function fetchSingleFeed(
  source: FeedSource,
  now: Date,
  forceRefresh: boolean = false
): Promise<NewsItem[]> {
  const fetchInit: RequestInit & { next?: { revalidate: number } } = {
    headers: {
      'User-Agent': 'MorningEdition/1.0 (https://github.com/xlybeck/morning-brief)',
      Accept: source.type === 'nhk_json' ? 'application/json' : 'application/rss+xml, application/xml, text/xml',
    },
    signal: AbortSignal.timeout(5500),
  };
  if (forceRefresh) {
    fetchInit.cache = 'no-store';
  } else {
    fetchInit.next = { revalidate: 1200 };
  }

  const res = await fetch(source.url, fetchInit);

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

export async function fetchNewsBriefing(
  prefs?: Pick<UserPreferences, 'newsTopics' | 'newsSources'>,
  now: Date = new Date(),
  options?: { forceRefresh?: boolean }
): Promise<NewsBriefing> {
  if (isModuleMock('news')) {
    return getMockNews(now);
  }

  const forceRefresh = Boolean(options?.forceRefresh);
  const configuredSources =
    Array.isArray(prefs?.newsSources) && prefs.newsSources.length > 0
      ? prefs.newsSources
      : DEFAULT_NEWS_SOURCES;
  const activeSources = configuredSources.filter(
    (s) => s.enabled && isSafePublicUrl(s.url)
  );

  const topics =
    Array.isArray(prefs?.newsTopics) && prefs.newsTopics.length > 0
      ? prefs.newsTopics
      : DEFAULT_NEWS_TOPICS;

  const placementCounters: Record<'lead' | NewsRegion, number> = {
    lead: 0,
    finland: 0,
    europe: 0,
    japan: 0,
    world: 0,
  };

  const regionalFeeds: FeedSource[] = [];
  const leadFeeds: FeedSource[] = [];

  for (const s of activeSources) {
    const rank = placementCounters[s.placement];
    placementCounters[s.placement] += 1;
    const priority: NewsSourcePriority = s.priority ?? 'normal';

    if (s.placement === 'lead') {
      leadFeeds.push({
        region: 'world',
        sourceName: s.name,
        shortSource: s.shortName,
        url: s.url,
        type: 'rss',
        isSearchFeed: s.url.includes('news.google.com/rss/search'),
        priority,
        sourceRank: rank,
      });
    } else {
      regionalFeeds.push({
        region: s.placement,
        sourceName: s.name,
        shortSource: s.shortName,
        url: s.url,
        type: 'rss',
        isSearchFeed: s.url.includes('news.google.com/rss/search'),
        priority,
        sourceRank: rank,
      });
    }
  }

  // Dynamically add up to 3 live topic feeds for custom/non-core topics
  const extraTopics = topics
    .filter((t) => !CORE_TECH_TOPICS.has(t.trim().toLowerCase()))
    .slice(0, 3);
  for (const topic of extraTopics) {
    leadFeeds.push({
      region: 'world',
      sourceName: topic,
      shortSource: topic.slice(0, 18),
      url: `https://news.google.com/rss/search?q=when:24h+${encodeURIComponent(topic)}&ceid=US:en&hl=en-US&gl=US`,
      type: 'rss',
      isSearchFeed: true,
      priority: 'normal',
      sourceRank: placementCounters.lead++,
    });
  }

  const [regionalSettled, leadSettled] = await Promise.all([
    Promise.allSettled(regionalFeeds.map((source) => fetchSingleFeed(source, now, forceRefresh))),
    Promise.allSettled(leadFeeds.map((source) => fetchSingleFeed(source, now, forceRefresh))),
  ]);

  const buckets: Record<NewsRegion, NewsItem[]> = {
    finland: [],
    europe: [],
    japan: [],
    world: [],
  };

  regionalSettled.forEach((result, idx) => {
    if (result.status === 'fulfilled') {
      const region = regionalFeeds[idx].region;
      buckets[region].push(...result.value);
    }
  });

  const regions: Record<NewsRegion, NewsItem[]> = {
    finland: deduplicateAndCapNews(buckets.finland, 5, now),
    europe: deduplicateAndCapNews(buckets.europe, 5, now),
    japan: deduplicateAndCapNews(buckets.japan, 5, now),
    world: deduplicateAndCapNews(buckets.world, 5, now),
  };

  const regionSources: Record<NewsRegion, string[]> = {
    finland: [],
    europe: [],
    japan: [],
    world: [],
  };
  for (const feed of regionalFeeds) {
    const label = feed.shortSource.toUpperCase();
    if (!regionSources[feed.region].includes(label)) {
      regionSources[feed.region].push(label);
    }
  }

  const leadCandidates: NewsItem[] = [];
  leadSettled.forEach((result) => {
    if (result.status === 'fulfilled') {
      leadCandidates.push(...result.value);
    }
  });

  const leadPool =
    leadCandidates.length > 0
      ? leadCandidates
      : [...regions.world, ...regions.europe, ...regions.finland];
  const { leadStory, leadHighlights } = selectLeadStory(leadPool, now, topics);

  void persistNewsCache(regions);

  return {
    regions,
    regionSources,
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

export const getCachedNewsBriefing = memoize(async () => {
  const prefs = await getEffectivePreferences();
  return fetchNewsBriefing(prefs);
});
