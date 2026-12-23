import 'server-only';
import { GoogleGenAI } from '@google/genai';
import { HELSINKI_TIMEZONE } from '@/lib/config';
import { extractJsonObject } from '@/lib/integrations/newsDiscovery';
import { createClient } from '@/lib/supabase/server';
import { getLocalDateParts } from '@/lib/time';
import type {
  DailyAiBriefing,
  DailyBriefingCitation,
  DailyBriefingSection,
  MarketsBriefing,
  NewsBriefing,
  NewsItem,
  UserPreferences,
} from '@/types/briefing';

export const BRIEFING_TTL_MS = 4 * 60 * 60 * 1000;
export const FALLBACK_IMAGE_URL = '/images/morning_horizon_parallax.jpg';

const FINANCE_TECH_PATTERN =
  /\b(ai|artificial intelligence|llm|chip|semiconductor|nvidia|apple|google|microsoft|meta|openai|anthropic|robot|quantum|tech|software|cyber|startup|market|stock|stocks|equity|bond|yield|rate|fed|ecb|boj|inflation|gdp|economy|economic|earnings|bank|finance|financial|etf|euro|dollar|yen|trade|tariff|energy|grid|battery|nuclear|oil|gas|ipo|merger)\b/i;

const BRIEFING_JSON_SCHEMA = {
  type: 'object',
  properties: {
    headline: {
      type: 'string',
      description: 'Crisp editorial headline under 95 characters summarizing the day in global finance and technology. No em-dashes.',
    },
    deck: {
      type: 'string',
      description: 'Two crisp executive summary sentences synthesizing the main narratives. No em-dashes.',
    },
    keyTakeaways: {
      type: 'array',
      items: { type: 'string' },
      description: '3 to 4 concise bullet takeaways covering both global finance and technology.',
    },
    sections: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          heading: { type: 'string' },
          body: { type: 'string' },
        },
        required: ['heading', 'body'],
      },
      description: '3 focused broadsheet sections: Global Markets & Macro, Technology & AI, and Key Signals Ahead.',
    },
    citedIndices: {
      type: 'array',
      items: { type: 'integer' },
      description: '1-based indices of the numbered source articles referenced in the briefing.',
    },
    imagePrompt: {
      type: 'string',
      description: '1 to 2 visual sentences describing an atmospheric editorial illustration scene symbolizing today in finance and technology, with no text.',
    },
    imageCaption: {
      type: 'string',
      description: 'Short 6 to 12 word editorial caption without em-dashes.',
    },
  },
  required: [
    'headline',
    'deck',
    'keyTakeaways',
    'sections',
    'citedIndices',
    'imagePrompt',
    'imageCaption',
  ],
};

function sanitizeCopy(value: unknown, fallback = ''): string {
  if (typeof value !== 'string') return fallback;
  return value.replace(/\u2014|\u2013/g, '-').replace(/\s+/g, ' ').trim();
}

function getGeminiApiKey(): string {
  return (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '').trim();
}

/**
 * Pure helper (exported for unit tests): collects deduplicated stories from
 * all news sources, prioritizing high-priority outlets and finance/tech coverage.
 */
export function collectSourcePool(news: NewsBriefing, maxItems: number = 24): NewsItem[] {
  const candidates: NewsItem[] = [];
  if (news.leadStory) candidates.push(news.leadStory);
  if (Array.isArray(news.leadHighlights)) candidates.push(...news.leadHighlights);
  for (const region of ['world', 'europe', 'finland', 'japan'] as const) {
    const items = news.regions[region];
    if (Array.isArray(items)) candidates.push(...items);
  }

  const seenUrls = new Set<string>();
  const unique: NewsItem[] = [];
  for (const item of candidates) {
    if (!item?.url || !item?.title) continue;
    const key = item.url.split('?')[0].toLowerCase();
    if (seenUrls.has(key)) continue;
    seenUrls.add(key);
    unique.push(item);
  }

  return unique
    .map((item) => {
      const priorityScore =
        item.sourcePriority === 'high' ? 20 : item.sourcePriority === 'low' ? -10 : 0;
      const relevanceScore = FINANCE_TECH_PATTERN.test(`${item.title} ${item.summary}`)
        ? 14
        : 0;
      const recencyMs = new Date(item.publishedAt).getTime();
      return {
        item,
        score: priorityScore + relevanceScore,
        recencyMs: Number.isNaN(recencyMs) ? 0 : recencyMs,
      };
    })
    .sort((a, b) => b.score - a.score || b.recencyMs - a.recencyMs)
    .slice(0, maxItems)
    .map((entry) => entry.item);
}

/**
 * Pure helper (exported for unit tests): returns true if cached briefing is within TTL.
 */
export function isBriefingCacheFresh(
  generatedAt: string,
  now: Date = new Date(),
  ttlMs: number = BRIEFING_TTL_MS
): boolean {
  const ts = new Date(generatedAt).getTime();
  if (Number.isNaN(ts)) return false;
  const age = now.getTime() - ts;
  return age >= 0 && age < ttlMs;
}

function toCitations(items: NewsItem[]): DailyBriefingCitation[] {
  return items.map((item) => ({
    title: sanitizeCopy(item.title),
    sourceName: sanitizeCopy(item.sourceName),
    url: item.url,
    relativeTime: item.relativeTime,
  }));
}

/**
 * Pure helper (exported for unit tests): validates and maps structured JSON from
 * Gemini into a DailyAiBriefing without ever hallucinating citation URLs.
 */
export function parseBriefingJson(
  rawText: string,
  pool: NewsItem[],
  editionDate: string,
  now: Date = new Date()
): { briefing: DailyAiBriefing; imagePrompt: string } | null {
  const parsed = extractJsonObject(rawText);
  if (!parsed || typeof parsed !== 'object') return null;

  const obj = parsed as Record<string, unknown>;
  const headline = sanitizeCopy(obj.headline).slice(0, 120);
  const deck = sanitizeCopy(obj.deck);
  if (!headline || !deck) return null;

  const keyTakeaways = Array.isArray(obj.keyTakeaways)
    ? obj.keyTakeaways.map((t) => sanitizeCopy(t)).filter(Boolean).slice(0, 5)
    : [];

  const sections: DailyBriefingSection[] = Array.isArray(obj.sections)
    ? obj.sections
        .map((s) => {
          if (!s || typeof s !== 'object') return null;
          const rec = s as Record<string, unknown>;
          const heading = sanitizeCopy(rec.heading);
          const body = sanitizeCopy(rec.body);
          if (!heading || !body) return null;
          return { heading, body };
        })
        .filter((s): s is DailyBriefingSection => s !== null)
        .slice(0, 4)
    : [];

  if (sections.length === 0) return null;

  const citedItems: NewsItem[] = [];
  const seenIdx = new Set<number>();
  if (Array.isArray(obj.citedIndices)) {
    for (const rawIdx of obj.citedIndices) {
      if (typeof rawIdx !== 'number' || !Number.isInteger(rawIdx)) continue;
      // Prompt asks for 1-based indices referencing the numbered source list
      const zeroIdx = rawIdx - 1;
      if (zeroIdx < 0 || zeroIdx >= pool.length || seenIdx.has(zeroIdx)) continue;
      seenIdx.add(zeroIdx);
      citedItems.push(pool[zeroIdx]);
      if (citedItems.length >= 8) break;
    }
  }

  const finalCited = citedItems.length > 0 ? citedItems : pool.slice(0, 6);
  const imagePrompt = sanitizeCopy(
    obj.imagePrompt,
    'Minimalist dark architectural horizon representing global financial markets and advancing technology at dawn.'
  );
  const imageCaption = sanitizeCopy(
    obj.imageCaption,
    'Editorial illustration synthesized from this morning\u0027s finance and technology dispatches.'
  );

  return {
    briefing: {
      editionDate,
      headline,
      deck,
      keyTakeaways:
        keyTakeaways.length > 0
          ? keyTakeaways
          : [deck],
      sections,
      citedSources: toCitations(finalCited),
      imageUrl: FALLBACK_IMAGE_URL,
      imageAlt: imageCaption,
      imageCaption,
      sourceCount: pool.length,
      generatedAt: now.toISOString(),
      isAiGenerated: true,
    },
    imagePrompt,
  };
}

/**
 * Pure helper (exported for unit tests): builds a crisp deterministic briefing
 * directly from live sources and markets when Gemini is unavailable.
 */
export function buildFallbackBriefing(
  pool: NewsItem[],
  markets: MarketsBriefing | null,
  editionDate: string,
  now: Date = new Date()
): DailyAiBriefing {
  const techItems = pool.filter((i) =>
    /\b(ai|llm|chip|semiconductor|robot|quantum|tech|software|cyber|startup|openai|anthropic|nvidia|apple|google|microsoft|meta)\b/i.test(
      `${i.title} ${i.summary}`
    )
  );
  const financeItems = pool.filter((i) =>
    /\b(market|stock|stocks|equity|bond|yield|rate|fed|ecb|boj|inflation|gdp|economy|economic|earnings|bank|finance|financial|etf|euro|dollar|yen|trade|tariff|energy)\b/i.test(
      `${i.title} ${i.summary}`
    )
  );

  const lead = techItems[0] || financeItems[0] || pool[0];
  const secondary =
    (lead && financeItems.find((i) => i.id !== lead.id)) ||
    pool.find((i) => !lead || i.id !== lead.id);

  const marketQuotes = markets?.quotes?.slice(0, 4) ?? [];
  const marketLine =
    marketQuotes.length > 0
      ? `Key indices this morning: ${marketQuotes
          .map(
            (q) =>
              `${q.symbol} ${q.formattedPrice} (${q.isPositive ? '+' : ''}${q.changePercent.toFixed(2)}%)`
          )
          .join(', ')}.`
      : 'Live market snapshots are shown below in Financial Markets.';

  const headline = lead
    ? sanitizeCopy(lead.title).slice(0, 110)
    : 'Morning Global Finance & Technology Digest';

  const deck = lead && secondary
    ? `${sanitizeCopy(lead.summary)} Meanwhile, ${sanitizeCopy(secondary.sourceName)} reports: ${sanitizeCopy(secondary.title)}.`
    : lead
      ? sanitizeCopy(lead.summary)
      : 'Synthesized from your active global wires and regional dispatches.';

  const keyTakeaways: string[] = [];
  for (const item of pool.slice(0, 3)) {
    keyTakeaways.push(`${sanitizeCopy(item.shortSource)}: ${sanitizeCopy(item.title)}`);
  }
  if (marketQuotes.length > 0) {
    keyTakeaways.push(marketLine);
  }

  const financeBody =
    financeItems.length > 0
      ? `${financeItems
          .slice(0, 3)
          .map((i) => `${sanitizeCopy(i.title)} (${sanitizeCopy(i.sourceName)}).`)
          .join(' ')} ${marketLine}`
      : marketLine;

  const techBody =
    techItems.length > 0
      ? techItems
          .slice(0, 3)
          .map((i) => `${sanitizeCopy(i.title)}: ${sanitizeCopy(i.summary)}`)
          .join(' ')
      : pool
          .slice(0, 2)
          .map((i) => `${sanitizeCopy(i.title)}: ${sanitizeCopy(i.summary)}`)
          .join(' ');

  const regionalItems = pool.filter(
    (i) => i.region === 'finland' || i.region === 'europe' || i.region === 'japan'
  );
  const signalsBody =
    regionalItems.length > 0
      ? regionalItems
          .slice(0, 3)
          .map((i) => `${sanitizeCopy(i.title)} (${sanitizeCopy(i.sourceName)}).`)
          .join(' ')
      : 'Regional dispatches from Finland, Europe, Japan, and global wires are listed below.';

  const sections: DailyBriefingSection[] = [
    { heading: 'Global Markets & Macro', body: financeBody },
    { heading: 'Technology & AI', body: techBody || 'See Morning Dispatches below for the latest updates.' },
    { heading: 'Regional & Industry Watch', body: signalsBody },
  ];

  return {
    editionDate,
    headline,
    deck,
    keyTakeaways: keyTakeaways.slice(0, 4),
    sections,
    citedSources: toCitations(pool.slice(0, 6)),
    imageUrl: FALLBACK_IMAGE_URL,
    imageAlt: 'Nordic dawn horizon representing today\u0027s morning briefing',
    imageCaption: 'Compiled from your active finance, technology, and regional wires.',
    sourceCount: pool.length,
    generatedAt: now.toISOString(),
    isAiGenerated: false,
  };
}

async function generateTextWithGemini(
  apiKey: string,
  pool: NewsItem[],
  markets: MarketsBriefing | null,
  editionDate: string,
  now: Date
): Promise<{ briefing: DailyAiBriefing; imagePrompt: string } | null> {
  const client = new GoogleGenAI({ apiKey });

  const sourcesBlock = pool
    .map(
      (item, idx) =>
        `[${idx + 1}] (${item.region.toUpperCase()} | ${item.sourceName}${
          item.sourcePriority === 'high' ? ' | PRIORITY' : ''
        } | ${item.relativeTime}) ${item.title} - ${item.summary}`
    )
    .join('\n');

  const marketsBlock =
    markets && markets.quotes.length > 0
      ? markets.quotes
          .slice(0, 8)
          .map(
            (q) =>
              `${q.symbol} (${q.name}): ${q.formattedPrice} (${q.isPositive ? '+' : ''}${q.changePercent.toFixed(2)}%)`
          )
          .join('\n')
      : 'No live market quotes available.';

  const prompt = [
    `You are the senior editor of "The Morning Edition", a calm, high-contrast broadsheet briefing for a Nordic executive reader.`,
    `Date: ${editionDate}. Synthesize the single most insightful front-page briefing covering today's main global FINANCIAL and TECHNOLOGY narratives based ONLY on the numbered sources and market snapshot below.`,
    `Rules:`,
    `- Never invent facts, numbers, quotes, or URLs not present in the sources.`,
    `- Write crisp, restrained broadsheet prose. Never use em-dashes.`,
    `- Produce exactly 3 sections: "Global Markets & Macro", "Technology & AI", and "Key Signals Ahead".`,
    `- Include 3 to 4 concise bullet points in keyTakeaways.`,
    `- Reference source numbers in citedIndices (1-based integers from the list below).`,
    `- Include imagePrompt: 1 to 2 visual sentences describing an editorial scene (no text or letters) symbolizing today's finance and technology themes.`,
    ``,
    `LIVE MARKET SNAPSHOT:`,
    marketsBlock,
    ``,
    `NUMBERED SOURCES:`,
    sourcesBlock,
  ].join('\n');

  try {
    const interaction = await client.interactions.create({
      model: 'gemini-4-hydrogen',
      input: prompt,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: BRIEFING_JSON_SCHEMA,
      },
      store: false,
    });
    return parseBriefingJson(interaction.output_text || '', pool, editionDate, now);
  } catch (err) {
    console.error('[dailyBriefing] Gemini text synthesis failed:', err);
    return null;
  }
}

async function generateEditorialImage(
  apiKey: string,
  scenePrompt: string
): Promise<string | null> {
  const client = new GoogleGenAI({ apiKey });
  const styledPrompt = [
    `Minimalist dark Nordic editorial print illustration for a luxury morning financial newspaper.`,
    `Visual subject: ${scenePrompt}`,
    `Color palette: deep matte obsidian charcoal (#121315) background and shadows, subtle warm sunrise amber gold (#F2BE71) highlights, muted pale dawn slate-blue (#A1CAFB) atmospheric light, architectural calm, crisp editorial grain.`,
    `Composition: wide 16:9 cinematic frame, uncluttered focal subject, balanced negative space.`,
    `Strictly NO text, NO letters, NO numbers, NO stock tickers, NO logos, NO watermarks, NO UI frames.`,
  ].join(' ');

  const models = ['gemini-nano-banana-2.1', 'gemini-3.1-flash-lite-image'];
  for (const model of models) {
    try {
      const interaction = await client.interactions.create({
        model,
        input: styledPrompt,
        response_modalities: ['image'],
        response_format: {
          type: 'image',
          aspect_ratio: '16:9',
          image_size: '1K',
          mime_type: 'image/jpeg',
        },
        store: false,
      });

      const directImg = interaction.output_image;
      if (directImg?.data) {
        const mime = directImg.mime_type || 'image/jpeg';
        return `data:${mime};base64,${directImg.data}`;
      }

      for (const step of interaction.steps ?? []) {
        if (step.type !== 'model_output') continue;
        for (const item of step.content ?? []) {
          if (item.type === 'image' && item.data) {
            const mime = item.mime_type || 'image/jpeg';
            return `data:${mime};base64,${item.data}`;
          }
        }
      }
    } catch (err) {
      console.error(`[dailyBriefing] image generation failed (${model}):`, err);
    }
  }

  return null;
}

interface StoredBriefingRow {
  edition_date: string;
  headline: string;
  deck: string;
  content: {
    keyTakeaways?: string[];
    sections?: DailyBriefingSection[];
    citedSources?: DailyBriefingCitation[];
    sourceCount?: number;
    isAiGenerated?: boolean;
    imageAlt?: string;
  } | null;
  image_data_url: string | null;
  image_caption: string | null;
  generated_at: string;
}

function rowToBriefing(row: StoredBriefingRow): DailyAiBriefing {
  const c = row.content ?? {};
  const caption =
    row.image_caption ||
    'Editorial illustration synthesized from this morning\u0027s finance and technology dispatches.';
  return {
    editionDate: row.edition_date,
    headline: row.headline,
    deck: row.deck,
    keyTakeaways: Array.isArray(c.keyTakeaways) ? c.keyTakeaways : [],
    sections: Array.isArray(c.sections) ? c.sections : [],
    citedSources: Array.isArray(c.citedSources) ? c.citedSources : [],
    imageUrl: row.image_data_url || FALLBACK_IMAGE_URL,
    imageAlt: c.imageAlt || caption,
    imageCaption: caption,
    sourceCount: typeof c.sourceCount === 'number' ? c.sourceCount : 0,
    generatedAt: row.generated_at,
    isAiGenerated: Boolean(c.isAiGenerated),
  };
}

export async function getOrGenerateDailyBriefing(
  news: NewsBriefing,
  markets: MarketsBriefing | null,
  prefs: Pick<UserPreferences, 'timezone'>,
  options?: { forceRefresh?: boolean; now?: Date }
): Promise<DailyAiBriefing> {
  const now = options?.now ?? new Date();
  const tz = prefs.timezone || HELSINKI_TIMEZONE;
  const editionDate = getLocalDateParts(now, tz).isoDate;
  const forceRefresh = Boolean(options?.forceRefresh);
  const apiKey = getGeminiApiKey();

  let supabase: Awaited<ReturnType<typeof createClient>> = null;
  let userId: string | null = null;
  try {
    supabase = await createClient();
    if (supabase) {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      userId = user?.id ?? null;
    }
  } catch {
    supabase = null;
    userId = null;
  }

  // 1. Check Supabase cache when not forcing regeneration
  if (!forceRefresh && supabase && userId) {
    try {
      const { data: row, error } = await supabase
        .from('daily_briefings')
        .select('*')
        .eq('user_id', userId)
        .eq('edition_date', editionDate)
        .maybeSingle<StoredBriefingRow>();

      if (!error && row && isBriefingCacheFresh(row.generated_at, now)) {
        const cached = rowToBriefing(row);
        // Upgrade cached deterministic fallback if GEMINI_API_KEY was newly configured
        if (cached.isAiGenerated || !apiKey) {
          return cached;
        }
      }
    } catch {
      // Proceed to regenerate
    }
  }

  // 2. Build source pool from all active wires + lead story
  const pool = collectSourcePool(news, 24);
  let briefing: DailyAiBriefing | null = null;

  if (apiKey && pool.length > 0) {
    const generated = await generateTextWithGemini(apiKey, pool, markets, editionDate, now);
    if (generated) {
      const imageUrl = await generateEditorialImage(apiKey, generated.imagePrompt);
      briefing = {
        ...generated.briefing,
        imageUrl: imageUrl || FALLBACK_IMAGE_URL,
      };
    }
  }

  if (!briefing) {
    briefing = buildFallbackBriefing(pool, markets, editionDate, now);
  }

  // 3. Persist in Supabase for instant subsequent loads
  if (supabase && userId) {
    try {
      await supabase.from('daily_briefings').upsert(
        {
          user_id: userId,
          edition_date: editionDate,
          headline: briefing.headline,
          deck: briefing.deck,
          content: {
            keyTakeaways: briefing.keyTakeaways,
            sections: briefing.sections,
            citedSources: briefing.citedSources,
            sourceCount: briefing.sourceCount,
            isAiGenerated: briefing.isAiGenerated,
            imageAlt: briefing.imageAlt,
          },
          image_data_url: briefing.imageUrl,
          image_caption: briefing.imageCaption,
          generated_at: briefing.generatedAt,
        },
        { onConflict: 'user_id,edition_date' }
      );
    } catch {
      // Non-blocking persistence error
    }
  }

  return briefing;
}
