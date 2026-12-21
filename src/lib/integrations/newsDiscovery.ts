import 'server-only';
import { GoogleGenAI } from '@google/genai';
import { XMLParser } from 'fast-xml-parser';
import { isSafePublicUrl, normalizeNewsSourceUrl } from '@/lib/preferences';
import type {
  DiscoveredNewsSource,
  NewsDiscoveryResult,
  NewsSourcePlacement,
} from '@/types/briefing';

interface RawCandidate {
  name: string;
  shortName?: string;
  domain: string;
  feedUrl?: string;
  description?: string;
}

const USER_AGENT = 'MorningEdition/1.0 (https://github.com/xlybeck/morning-brief)';

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  trimValues: true,
});

const SHORTHAND_MAP: Record<string, string> = {
  wow: 'World of Warcraft',
  warcraft: 'World of Warcraft',
  f1: 'Formula 1',
  lol: 'League of Legends',
  cs2: 'Counter-Strike 2',
  poe: 'Path of Exile',
  poe2: 'Path of Exile 2',
  d4: 'Diablo 4',
  ffxiv: 'Final Fantasy XIV',
  ff14: 'Final Fantasy XIV',
  nhl: 'NHL Hockey',
  nfl: 'NFL Football',
  nba: 'NBA Basketball',
  ai: 'Artificial Intelligence',
  ev: 'Electric Vehicles',
  llm: 'Large Language Models',
};

const SEED_SOURCES: Array<{ matches: RegExp; suggestedTopic: string; sources: RawCandidate[] }> = [
  {
    matches: /\b(wow|world of warcraft|warcraft|azeroth)\b/i,
    suggestedTopic: 'World of Warcraft',
    sources: [
      {
        name: 'Wowhead',
        shortName: 'Wowhead',
        domain: 'wowhead.com',
        feedUrl: 'https://www.wowhead.com/news/rss/all',
        description: 'Patch notes, datamining, raid news, and class guides.',
      },
      {
        name: 'Icy Veins',
        shortName: 'Icy Veins',
        domain: 'icy-veins.com',
        description: 'Class theorycrafting, Mythic+ updates, and expansion news.',
      },
      {
        name: 'Blizzard News',
        shortName: 'Blizzard',
        domain: 'news.blizzard.com',
        description: 'Official World of Warcraft announcements and hotfixes.',
      },
      {
        name: 'MMO-Champion',
        shortName: 'MMO-Champ',
        domain: 'mmo-champion.com',
        description: 'Blue tracker posts, beta builds, and community discussion.',
      },
      {
        name: 'Raider.IO',
        shortName: 'Raider.IO',
        domain: 'raider.io',
        description: 'Mythic+ leaderboards, race to world first, and dungeon meta.',
      },
    ],
  },
  {
    matches: /\b(f1|formula 1|formula one)\b/i,
    suggestedTopic: 'Formula 1',
    sources: [
      {
        name: 'Motorsport.com',
        shortName: 'Motorsport',
        domain: 'motorsport.com',
        feedUrl: 'https://www.motorsport.com/rss/f1/news/',
        description: 'Live race coverage, paddock reports, and technical analysis.',
      },
      {
        name: 'The Race',
        shortName: 'The Race',
        domain: 'the-race.com',
        description: 'Deep-dive Formula 1 journalism, strategy, and driver analysis.',
      },
      {
        name: 'Autosport',
        shortName: 'Autosport',
        domain: 'autosport.com',
        feedUrl: 'https://www.autosport.com/rss/f1/news/',
        description: 'Breaking F1 news, qualifying reports, and team updates.',
      },
      {
        name: 'PlanetF1',
        shortName: 'PlanetF1',
        domain: 'planetf1.com',
        description: 'Daily Formula 1 headlines, rumors, and weekend previews.',
      },
    ],
  },
  {
    matches: /\b(cycling|triathlon|marathon|running|endurance)\b/i,
    suggestedTopic: 'Endurance Sports',
    sources: [
      {
        name: 'DC Rainmaker',
        shortName: 'DCR',
        domain: 'dcrainmaker.com',
        feedUrl: 'https://www.dcrainmaker.com/feed',
        description: 'In-depth GPS watch, bike trainer, and sports tech reviews.',
      },
      {
        name: 'Cyclingnews',
        shortName: 'Cyclingnews',
        domain: 'cyclingnews.com',
        feedUrl: 'https://www.cyclingnews.com/rss/',
        description: 'Pro peloton race reports, tech launches, and stage analysis.',
      },
      {
        name: 'Triathlete',
        shortName: 'Triathlete',
        domain: 'triathlete.com',
        description: 'Training guides, Ironman coverage, and gear testing.',
      },
      {
        name: 'Slowtwitch',
        shortName: 'Slowtwitch',
        domain: 'slowtwitch.com',
        description: 'Triathlon community news, bike fit, and endurance science.',
      },
    ],
  },
];

const DISCOVERY_JSON_SCHEMA = {
  type: 'object',
  properties: {
    suggestedTopic: {
      type: 'string',
      description: 'Clean concise topic label such as World of Warcraft or Formula 1.',
    },
    sources: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          shortName: { type: 'string' },
          domain: { type: 'string', description: 'Bare public domain like wowhead.com' },
          feedUrl: { type: 'string', description: 'Optional direct HTTPS RSS or Atom feed URL' },
          description: { type: 'string', description: 'Short 1-sentence description without em-dashes' },
        },
        required: ['name', 'domain', 'description'],
      },
    },
  },
  required: ['suggestedTopic', 'sources'],
};

/**
 * Pure helper (exported for unit tests): parses a JSON object from raw text or
 * a fenced Markdown code block.
 */
export function extractJsonObject(text: string): unknown | null {
  if (!text) return null;
  const trimmed = text.trim();
  const candidates = [trimmed];

  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch?.[1]) {
    candidates.unshift(fenceMatch[1].trim());
  }

  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    candidates.push(trimmed.slice(firstBrace, lastBrace + 1));
  }

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === 'object') return parsed;
    } catch {
      // Try next candidate
    }
  }
  return null;
}

function cleanDomain(input: string): string {
  const trimmed = input.trim().toLowerCase();
  if (!trimmed) return '';
  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const u = new URL(withProto);
    return u.hostname.replace(/^www\./i, '');
  } catch {
    return trimmed.replace(/^https?:\/\//i, '').replace(/^www\./i, '').split('/')[0];
  }
}

export function expandTopicQuery(query: string): string {
  const trimmed = query.trim();
  const mapped = SHORTHAND_MAP[trimmed.toLowerCase()];
  return mapped || trimmed;
}

/**
 * Pure helper (exported for unit tests): verifies whether a candidate direct
 * RSS/Atom URL returns valid XML; otherwise falls back to a safe site feed URL.
 */
export async function verifyCandidateFeedUrl(
  feedUrl: string | undefined,
  domain: string
): Promise<{ url: string; feedType: 'direct' | 'site' } | null> {
  if (feedUrl && isSafePublicUrl(feedUrl)) {
    try {
      const res = await fetch(feedUrl, {
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml',
        },
        signal: AbortSignal.timeout(2500),
      });
      if (res.ok) {
        const body = await res.text();
        if (body.length > 80 && /<(rss|feed|rdf:rdf)\b/i.test(body.slice(0, 1200))) {
          return { url: feedUrl, feedType: 'direct' };
        }
      }
    } catch {
      // Fall through cleanly to site feed URL
    }
  }

  const normalized = normalizeNewsSourceUrl(domain);
  if (!normalized) return null;
  return { url: normalized, feedType: 'site' };
}

function parseAiDiscoveryPayload(
  raw: unknown,
  fallbackTopic: string
): { suggestedTopic: string; candidates: RawCandidate[] } | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as { suggestedTopic?: unknown; sources?: unknown };
  const rawSources = Array.isArray(obj.sources) ? obj.sources : [];
  const candidates: RawCandidate[] = [];

  for (const item of rawSources) {
    if (!item || typeof item !== 'object') continue;
    const s = item as Record<string, unknown>;
    const name = typeof s.name === 'string' ? s.name.trim() : '';
    const domain = typeof s.domain === 'string' ? cleanDomain(s.domain) : '';
    if (!name || !domain || !domain.includes('.')) continue;

    candidates.push({
      name: name.slice(0, 40),
      shortName:
        typeof s.shortName === 'string' && s.shortName.trim()
          ? s.shortName.trim().slice(0, 16)
          : name.slice(0, 16),
      domain,
      feedUrl: typeof s.feedUrl === 'string' ? s.feedUrl.trim() : undefined,
      description:
        typeof s.description === 'string'
          ? s.description.replace(/\u2014/g, '-').trim().slice(0, 120)
          : `Latest coverage from ${domain}.`,
    });
  }

  if (candidates.length === 0) return null;
  const suggestedTopic =
    typeof obj.suggestedTopic === 'string' && obj.suggestedTopic.trim()
      ? obj.suggestedTopic.trim().slice(0, 40)
      : fallbackTopic;

  return { suggestedTopic, candidates };
}

async function discoverWithGemini(
  query: string,
  expandedQuery: string
): Promise<{ suggestedTopic: string; candidates: RawCandidate[] } | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;

  const client = new GoogleGenAI({ apiKey });
  const prompt = [
    `Find the 5 to 6 best, most authoritative, actively updated specialist news websites and official RSS feeds for the topic: "${query}" (context: "${expandedQuery}").`,
    `Prioritize dedicated community hubs and specialist publications (for example: Wowhead, Icy Veins, MMO-Champion, and Blizzard News for World of Warcraft; Motorsport.com, Autosport, and The Race for Formula 1).`,
    `Avoid generic social networks or paywalled stubs without news feeds.`,
    `Return strict JSON with keys "suggestedTopic" (clean concise label) and "sources" (array of { name, shortName, domain, feedUrl, description }). Keep each description to one short sentence without em-dashes.`,
  ].join('\n');

  try {
    const interaction = await client.interactions.create({
      model: 'gemini-4-hydrogen',
      input: prompt,
      tools: [{ type: 'google_search' }],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: DISCOVERY_JSON_SCHEMA,
      },
      store: false,
    });
    const parsed = extractJsonObject(interaction.output_text || '');
    const result = parseAiDiscoveryPayload(parsed, expandedQuery);
    if (result) return result;
  } catch {
    // Retry once without strict response_format combined with search tool
  }

  try {
    const interaction = await client.interactions.create({
      model: 'gemini-4-hydrogen',
      input: `${prompt}\nRespond ONLY with a valid JSON object matching that schema.`,
      tools: [{ type: 'google_search' }],
      store: false,
    });
    const parsed = extractJsonObject(interaction.output_text || '');
    return parseAiDiscoveryPayload(parsed, expandedQuery);
  } catch {
    return null;
  }
}

async function discoverFromLiveFeeds(
  query: string,
  expandedQuery: string
): Promise<{ suggestedTopic: string; candidates: RawCandidate[] }> {
  const seed = SEED_SOURCES.find(
    (entry) => entry.matches.test(query) || entry.matches.test(expandedQuery)
  );
  const candidates: RawCandidate[] = seed ? [...seed.sources] : [];
  const suggestedTopic = seed?.suggestedTopic || expandedQuery;

  try {
    const url = `https://news.google.com/rss/search?q=${encodeURIComponent(
      expandedQuery
    )}&ceid=US:en&hl=en-US&gl=US`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/rss+xml, application/xml, text/xml',
      },
      signal: AbortSignal.timeout(5000),
    });

    if (res.ok) {
      const xml = await res.text();
      const parsed = xmlParser.parse(xml) as {
        rss?: { channel?: { item?: unknown } };
      };
      const rawItems = parsed?.rss?.channel?.item ?? [];
      const items = Array.isArray(rawItems) ? rawItems : [rawItems];

      const counts = new Map<string, { name: string; domain: string; count: number }>();
      for (const raw of items.slice(0, 40)) {
        if (!raw || typeof raw !== 'object') continue;
        const src = (raw as { source?: unknown }).source;
        if (!src || typeof src !== 'object') continue;
        const name = String((src as Record<string, unknown>)['#text'] ?? '').trim();
        const srcUrl = String((src as Record<string, unknown>)['@_url'] ?? '').trim();
        const domain = cleanDomain(srcUrl);
        if (!name || !domain || !domain.includes('.')) continue;

        const existing = counts.get(domain);
        if (existing) {
          existing.count += 1;
        } else {
          counts.set(domain, { name, domain, count: 1 });
        }
      }

      const ranked = [...counts.values()].sort((a, b) => b.count - a.count);
      for (const entry of ranked.slice(0, 8)) {
        candidates.push({
          name: entry.name.slice(0, 40),
          shortName: entry.name.slice(0, 16),
          domain: entry.domain,
          description: `Active coverage for ${suggestedTopic} (${entry.count} recent stories).`,
        });
      }
    }
  } catch {
    // Keep seed candidates if search feed is transiently unavailable
  }

  return { suggestedTopic, candidates };
}

export async function discoverNewsSources(
  query: string,
  placement: NewsSourcePlacement = 'lead'
): Promise<NewsDiscoveryResult> {
  const cleanQuery = query.trim();
  const expandedQuery = expandTopicQuery(cleanQuery);

  let usedAi = false;
  let suggestedTopic = expandedQuery;
  let candidates: RawCandidate[] = [];

  const aiResult = await discoverWithGemini(cleanQuery, expandedQuery);
  if (aiResult && aiResult.candidates.length > 0) {
    usedAi = true;
    suggestedTopic = aiResult.suggestedTopic;
    candidates = aiResult.candidates;
  }

  if (candidates.length < 3) {
    const liveResult = await discoverFromLiveFeeds(cleanQuery, expandedQuery);
    if (!usedAi) suggestedTopic = liveResult.suggestedTopic;
    candidates = [...candidates, ...liveResult.candidates];
  }

  // Deduplicate candidates by clean domain before verification
  const seenDomains = new Set<string>();
  const uniqueCandidates: RawCandidate[] = [];
  for (const c of candidates) {
    const dom = cleanDomain(c.domain);
    if (!dom || seenDomains.has(dom)) continue;
    seenDomains.add(dom);
    uniqueCandidates.push({ ...c, domain: dom });
    if (uniqueCandidates.length >= 8) break;
  }

  const verifiedSettled = await Promise.allSettled(
    uniqueCandidates.map(async (c): Promise<DiscoveredNewsSource | null> => {
      const checked = await verifyCandidateFeedUrl(c.feedUrl, c.domain);
      if (!checked) return null;
      return {
        name: c.name,
        shortName: c.shortName || c.name.slice(0, 16),
        url: checked.url,
        domain: c.domain,
        description: c.description || `Latest coverage from ${c.domain}.`,
        placement,
        feedType: checked.feedType,
      };
    })
  );

  const sources = verifiedSettled
    .filter(
      (r): r is PromiseFulfilledResult<DiscoveredNewsSource | null> =>
        r.status === 'fulfilled' && r.value !== null
    )
    .map((r) => r.value as DiscoveredNewsSource)
    .slice(0, 6);

  return {
    query: cleanQuery,
    suggestedTopic,
    sources,
    usedAi,
  };
}
