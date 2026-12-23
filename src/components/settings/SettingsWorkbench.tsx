'use client';

import Link from 'next/link';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  Loader2,
  LocateFixed,
  Plus,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useState } from 'react';
import {
  connectGoogleWorkspace,
  disconnectGoogleWorkspace,
  signOut,
} from '@/app/auth/actions';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import {
  DEFAULT_NEWS_SOURCES,
  DEFAULT_NEWS_TOPICS,
  PRESET_NEWS_SOURCES,
  PRESET_NEWS_TOPICS,
  PRESET_TICKER_CATALOG,
  WEATHER_CITY_PRESETS,
  normalizeNewsSourceUrl,
} from '@/lib/preferences';
import type {
  DiscoveredMarketTicker,
  DiscoveredNewsSource,
  KanbanBoardOption,
  MarketDiscoveryResult,
  NewsDiscoveryResult,
  NewsSourceConfig,
  NewsSourcePlacement,
  NewsSourcePriority,
  TickerConfig,
  UserPreferences,
  WorkspaceConnectionHealth,
} from '@/types/briefing';

const PLACEMENT_LABELS: Record<NewsSourcePlacement, string> = {
  lead: 'Lead Story',
  finland: 'Finland',
  europe: 'Europe',
  japan: 'Japan',
  world: 'Worldwide',
};

function getHostLabel(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.hostname.includes('news.google.com')) {
      const q = parsed.searchParams.get('q') || '';
      const siteMatch = q.match(/site:([^\s]+)/i);
      if (siteMatch) return siteMatch[1];
    }
    return parsed.hostname.replace(/^www\./i, '');
  } catch {
    return rawUrl;
  }
}

interface SettingsWorkbenchProps {
  initialPrefs: UserPreferences;
  isMock: boolean;
  hasSupabase: boolean;
  userEmail: string | null;
  availableBoards?: KanbanBoardOption[];
  workspaceHealth?: WorkspaceConnectionHealth;
}

const WORKSPACE_HEALTH_META: Record<
  WorkspaceConnectionHealth,
  { badge: string; variant: 'success' | 'accent' | 'status'; description: string }
> = {
  auto_sync: {
    badge: 'AUTO-SYNC ACTIVE',
    variant: 'success',
    description: 'Calendar and priority mail stay connected automatically in the background.',
  },
  session_only: {
    badge: 'SESSION ONLY',
    variant: 'accent',
    description:
      'Connected for this session. Reconnect once to enable automatic background refresh.',
  },
  needs_config: {
    badge: 'SESSION ONLY',
    variant: 'accent',
    description:
      'Background refresh is not active yet. Calendar and mail remain available for the current session.',
  },
  expired: {
    badge: 'RECONNECT NEEDED',
    variant: 'accent',
    description: 'Your connection expired. Reconnect once to resume daily updates.',
  },
  disconnected: {
    badge: 'OFFLINE',
    variant: 'status',
    description: 'Connect your account to show today\u0027s meetings and priority messages.',
  },
};

export function SettingsWorkbench({
  initialPrefs,
  isMock,
  hasSupabase,
  userEmail,
  availableBoards = [],
  workspaceHealth = 'disconnected',
}: SettingsWorkbenchProps) {
  const [prefs, setPrefs] = useState<UserPreferences>(initialPrefs);
  const [customSymbol, setCustomSymbol] = useState('');
  const [customName, setCustomName] = useState('');
  const [customExchange, setCustomExchange] = useState('');
  const [customYahoo, setCustomYahoo] = useState('');
  const [tickerError, setTickerError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationMessage, setLocationMessage] = useState<string | null>(null);
  const [newTopic, setNewTopic] = useState('');
  const [topicError, setTopicError] = useState<string | null>(null);
  const [newSourceName, setNewSourceName] = useState('');
  const [newSourceUrl, setNewSourceUrl] = useState('');
  const [newSourcePlacement, setNewSourcePlacement] = useState<NewsSourcePlacement>('lead');
  const [sourceSectionFilter, setSourceSectionFilter] = useState<'all' | NewsSourcePlacement>('all');
  const [sourceError, setSourceError] = useState<string | null>(null);
  const [discoverQuery, setDiscoverQuery] = useState('');
  const [discoverPlacement, setDiscoverPlacement] = useState<NewsSourcePlacement>('lead');
  const [isDiscovering, setIsDiscovering] = useState(false);
  const [discoverError, setDiscoverError] = useState<string | null>(null);
  const [discoverResult, setDiscoverResult] = useState<NewsDiscoveryResult | null>(null);
  const [tickerQuery, setTickerQuery] = useState('');
  const [isDiscoveringTickers, setIsDiscoveringTickers] = useState(false);
  const [tickerDiscoverError, setTickerDiscoverError] = useState<string | null>(null);
  const [tickerDiscoverResult, setTickerDiscoverResult] = useState<MarketDiscoveryResult | null>(
    null
  );

  const handleDiscoverTickers = async (e: React.FormEvent) => {
    e.preventDefault();
    const query = tickerQuery.trim();
    if (query.length < 2 || isDiscoveringTickers) return;

    setIsDiscoveringTickers(true);
    setTickerDiscoverError(null);
    try {
      const res = await fetch('/api/markets/discover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || 'Unable to find tickers right now.');
      }
      const data = (await res.json()) as MarketDiscoveryResult;
      setTickerDiscoverResult(data);
      if (data.tickers.length === 0) {
        setTickerDiscoverError('No live-quoted matches found. Try an ETF name or symbol like VWCE or STOXX.');
      }
    } catch (err) {
      setTickerDiscoverError(
        err instanceof Error ? err.message : 'Unable to find tickers right now.'
      );
    } finally {
      setIsDiscoveringTickers(false);
    }
  };

  const isDiscoveredTickerAdded = (item: DiscoveredMarketTicker): boolean =>
    prefs.watchlistTickers.some(
      (t) =>
        t.symbol.toUpperCase() === item.symbol.toUpperCase() ||
        t.yahooSymbol.toUpperCase() === item.yahooSymbol.toUpperCase()
    );

  const addDiscoveredTicker = (item: DiscoveredMarketTicker) => {
    if (isDiscoveredTickerAdded(item)) return;
    if (prefs.watchlistTickers.length >= 24) {
      setTickerDiscoverError('Maximum of 24 tickers reached.');
      return;
    }
    const nextPrefs: UserPreferences = {
      ...prefs,
      showMarkets: true,
      watchlistTickers: [
        ...prefs.watchlistTickers,
        {
          symbol: item.symbol,
          yahooSymbol: item.yahooSymbol,
          name: item.name,
          exchange: item.exchange,
          enabled: true,
        },
      ],
    };
    setPrefs(nextPrefs);
    void persist(nextPrefs);
  };

  const addAllDiscoveredTickers = () => {
    if (!tickerDiscoverResult) return;
    let nextTickers = [...prefs.watchlistTickers];
    for (const item of tickerDiscoverResult.tickers) {
      if (nextTickers.length >= 24) break;
      const exists = nextTickers.some(
        (t) =>
          t.symbol.toUpperCase() === item.symbol.toUpperCase() ||
          t.yahooSymbol.toUpperCase() === item.yahooSymbol.toUpperCase()
      );
      if (exists) continue;
      nextTickers = [
        ...nextTickers,
        {
          symbol: item.symbol,
          yahooSymbol: item.yahooSymbol,
          name: item.name,
          exchange: item.exchange,
          enabled: true,
        },
      ];
    }
    if (nextTickers.length === prefs.watchlistTickers.length) return;
    const nextPrefs = {
      ...prefs,
      showMarkets: true,
      watchlistTickers: nextTickers,
    };
    setPrefs(nextPrefs);
    void persist(nextPrefs);
  };

  const handleDiscoverSources = async (e: React.FormEvent) => {
    e.preventDefault();
    const query = discoverQuery.trim();
    if (query.length < 2 || isDiscovering) return;

    setIsDiscovering(true);
    setDiscoverError(null);
    try {
      const res = await fetch('/api/news/discover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, placement: discoverPlacement }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || 'Unable to find sources right now.');
      }
      const data = (await res.json()) as NewsDiscoveryResult;
      setDiscoverResult(data);
      if (data.sources.length === 0) {
        setDiscoverError('No verified sources found. Try a broader topic name.');
      }
    } catch (err) {
      setDiscoverError(
        err instanceof Error ? err.message : 'Unable to find sources right now.'
      );
    } finally {
      setIsDiscovering(false);
    }
  };

  const makeUniqueSourceId = (name: string, existing: NewsSourceConfig[]): string => {
    const slug = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 24);
    const baseId = slug || 'source';
    let uniqueId = baseId;
    let suffix = 2;
    while (existing.some((s) => s.id === uniqueId)) {
      uniqueId = `${baseId}-${suffix}`;
      suffix += 1;
    }
    return uniqueId;
  };

  const isDiscoveredAdded = (item: DiscoveredNewsSource): boolean =>
    prefs.newsSources.some(
      (s) =>
        s.url.toLowerCase() === item.url.toLowerCase() ||
        s.name.toLowerCase() === item.name.toLowerCase()
    );

  const addDiscoveredSource = (item: DiscoveredNewsSource) => {
    if (isDiscoveredAdded(item)) return;
    if (prefs.newsSources.length >= 30) {
      setDiscoverError('Maximum of 30 news sources reached.');
      return;
    }
    const entry: NewsSourceConfig = {
      id: makeUniqueSourceId(item.name, prefs.newsSources),
      name: item.name,
      shortName: item.shortName,
      url: item.url,
      placement: item.placement,
      enabled: true,
    };
    const nextPrefs = { ...prefs, newsSources: [...prefs.newsSources, entry] };
    setPrefs(nextPrefs);
    void persist(nextPrefs);
  };

  const addAllDiscoveredSources = () => {
    if (!discoverResult) return;
    let nextSources = [...prefs.newsSources];
    for (const item of discoverResult.sources) {
      if (nextSources.length >= 30) break;
      const exists = nextSources.some(
        (s) =>
          s.url.toLowerCase() === item.url.toLowerCase() ||
          s.name.toLowerCase() === item.name.toLowerCase()
      );
      if (exists) continue;
      nextSources = [
        ...nextSources,
        {
          id: makeUniqueSourceId(item.name, nextSources),
          name: item.name,
          shortName: item.shortName,
          url: item.url,
          placement: item.placement,
          enabled: true,
        },
      ];
    }
    if (nextSources.length === prefs.newsSources.length) return;
    const nextPrefs = { ...prefs, newsSources: nextSources };
    setPrefs(nextPrefs);
    void persist(nextPrefs);
  };

  const addTopic = (raw: string) => {
    setTopicError(null);
    const topic = raw.trim();
    if (!topic) return;
    if (topic.length > 40) {
      setTopicError('Keep topic names under 40 characters.');
      return;
    }
    if (prefs.newsTopics.some((t) => t.toLowerCase() === topic.toLowerCase())) {
      setTopicError(`"${topic}" is already in your topics.`);
      return;
    }
    if (prefs.newsTopics.length >= 20) {
      setTopicError('Maximum of 20 topics reached.');
      return;
    }
    const nextPrefs = { ...prefs, newsTopics: [...prefs.newsTopics, topic] };
    setPrefs(nextPrefs);
    setNewTopic('');
    void persist(nextPrefs);
  };

  const removeTopic = (topic: string) => {
    const nextPrefs = {
      ...prefs,
      newsTopics: prefs.newsTopics.filter((t) => t !== topic),
    };
    setPrefs(nextPrefs);
    void persist(nextPrefs);
  };

  const addCustomNewsSource = (e: React.FormEvent) => {
    e.preventDefault();
    setSourceError(null);
    const name = newSourceName.trim();
    if (!name) {
      setSourceError('Enter a source name.');
      return;
    }
    const normalizedUrl = normalizeNewsSourceUrl(newSourceUrl);
    if (!normalizedUrl) {
      setSourceError('Enter a valid public feed URL or domain (e.g. kauppalehti.fi).');
      return;
    }
    if (prefs.newsSources.some((s) => s.url.toLowerCase() === normalizedUrl.toLowerCase())) {
      setSourceError('This source is already in your list.');
      return;
    }
    if (prefs.newsSources.length >= 30) {
      setSourceError('Maximum of 30 news sources reached.');
      return;
    }
    const slug = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 24);
    const baseId = slug || 'source';
    let uniqueId = baseId;
    let suffix = 2;
    while (prefs.newsSources.some((s) => s.id === uniqueId)) {
      uniqueId = `${baseId}-${suffix}`;
      suffix += 1;
    }
    const entry: NewsSourceConfig = {
      id: uniqueId,
      name,
      shortName: name.slice(0, 16),
      url: normalizedUrl,
      placement: newSourcePlacement,
      enabled: true,
    };
    const nextPrefs = { ...prefs, newsSources: [...prefs.newsSources, entry] };
    setPrefs(nextPrefs);
    setNewSourceName('');
    setNewSourceUrl('');
    void persist(nextPrefs);
  };

  const addPresetNewsSource = (preset: NewsSourceConfig) => {
    if (prefs.newsSources.some((s) => s.id === preset.id || s.url === preset.url)) return;
    const nextPrefs = {
      ...prefs,
      newsSources: [...prefs.newsSources, { ...preset, enabled: true }],
    };
    setPrefs(nextPrefs);
    void persist(nextPrefs);
  };

  const toggleNewsSource = (id: string) => {
    const nextPrefs = {
      ...prefs,
      newsSources: prefs.newsSources.map((s) =>
        s.id === id ? { ...s, enabled: !s.enabled } : s
      ),
    };
    setPrefs(nextPrefs);
    void persist(nextPrefs);
  };

  const cycleNewsSourcePriority = (id: string) => {
    const order: NewsSourcePriority[] = ['normal', 'high', 'low'];
    const nextPrefs = {
      ...prefs,
      newsSources: prefs.newsSources.map((s) => {
        if (s.id !== id) return s;
        const curr = s.priority ?? 'normal';
        const next = order[(order.indexOf(curr) + 1) % order.length];
        return { ...s, priority: next };
      }),
    };
    setPrefs(nextPrefs);
    void persist(nextPrefs);
  };

  const moveNewsSource = (id: string, delta: -1 | 1) => {
    const index = prefs.newsSources.findIndex((s) => s.id === id);
    if (index === -1) return;
    const placement = prefs.newsSources[index].placement;
    const peerIndices = prefs.newsSources
      .map((s, i) => (s.placement === placement ? i : -1))
      .filter((i) => i !== -1);
    const posInPeers = peerIndices.indexOf(index);
    const targetPeerPos = posInPeers + delta;
    if (targetPeerPos < 0 || targetPeerPos >= peerIndices.length) return;

    const swapIndex = peerIndices[targetPeerPos];
    const nextSources = [...prefs.newsSources];
    [nextSources[index], nextSources[swapIndex]] = [
      nextSources[swapIndex],
      nextSources[index],
    ];
    const nextPrefs = { ...prefs, newsSources: nextSources };
    setPrefs(nextPrefs);
    void persist(nextPrefs);
  };

  const removeNewsSource = (id: string) => {
    const nextPrefs = {
      ...prefs,
      newsSources: prefs.newsSources.filter((s) => s.id !== id),
    };
    setPrefs(nextPrefs);
    void persist(nextPrefs);
  };

  const resetNewsDefaults = () => {
    const nextPrefs = {
      ...prefs,
      newsTopics: [...DEFAULT_NEWS_TOPICS],
      newsSources: DEFAULT_NEWS_SOURCES.map((s) => ({ ...s })),
    };
    setPrefs(nextPrefs);
    void persist(nextPrefs);
  };

  const handleUseCurrentLocation = () => {
    if (locating) return;
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setLocationMessage('Location services are unavailable in this browser.');
      return;
    }
    setLocating(true);
    setLocationMessage(null);

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const { latitude, longitude } = pos.coords;
          const res = await fetch(
            `/api/location/resolve?lat=${encodeURIComponent(String(latitude))}&lon=${encodeURIComponent(String(longitude))}`
          );
          if (!res.ok) throw new Error('Resolve failed');
          const resolved = (await res.json()) as {
            locationName: string;
            latitude: number;
            longitude: number;
          };
          const timezone =
            Intl.DateTimeFormat().resolvedOptions().timeZone || prefs.timezone;
          const next: UserPreferences = {
            ...prefs,
            locationMode: 'auto',
            locationSource: 'gps',
            locationName: resolved.locationName,
            latitude: resolved.latitude,
            longitude: resolved.longitude,
            timezone,
          };
          setPrefs(next);
          await persist(next);
          setLocationMessage(`Detected ${resolved.locationName}.`);
        } catch {
          setLocationMessage('Unable to detect your location right now.');
        } finally {
          setLocating(false);
        }
      },
      (err) => {
        setLocating(false);
        setLocationMessage(
          err.code === err.PERMISSION_DENIED
            ? 'Location access was declined.'
            : 'Unable to detect your location right now.'
        );
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300_000 }
    );
  };

  const persist = async (next: UserPreferences) => {
    setSaveState('saving');
    setSaveError(null);
    try {
      const res = await fetch('/api/preferences', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(next),
      });
      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        throw new Error(err.error || 'Save failed');
      }
      const saved = (await res.json()) as UserPreferences;
      setPrefs(saved);
      setSaveState('saved');
      setTimeout(() => setSaveState('idle'), 2200);
    } catch (err) {
      setSaveState('error');
      setSaveError(err instanceof Error ? err.message : 'Unable to save settings.');
    }
  };

  const addCustomTicker = (e: React.FormEvent) => {
    e.preventDefault();
    setTickerError(null);
    const symbol = customSymbol.trim().toUpperCase();
    const name = customName.trim();
    const exchange = customExchange.trim().toUpperCase() || 'MKT';
    const yahooSymbol = customYahoo.trim().toUpperCase() || symbol;

    if (!symbol || !/^[A-Za-z0-9.^=/-]+$/.test(symbol)) {
      setTickerError('Enter a valid ticker symbol (e.g. FORTUM.HE, NVDA, ^OMXH25).');
      return;
    }
    if (!name) {
      setTickerError('Enter a short display name.');
      return;
    }
    if (prefs.watchlistTickers.some((t) => t.symbol.toUpperCase() === symbol)) {
      setTickerError(`${symbol} is already in your watchlist.`);
      return;
    }

    const nextTicker: TickerConfig = {
      symbol,
      yahooSymbol,
      name,
      exchange,
      enabled: true,
    };
    const nextPrefs = {
      ...prefs,
      showMarkets: true,
      watchlistTickers: [...prefs.watchlistTickers, nextTicker],
    };
    setPrefs(nextPrefs);
    setCustomSymbol('');
    setCustomName('');
    setCustomExchange('');
    setCustomYahoo('');
    void persist(nextPrefs);
  };

  const addPresetTicker = (preset: TickerConfig) => {
    if (prefs.watchlistTickers.some((t) => t.symbol === preset.symbol)) return;
    const nextPrefs = {
      ...prefs,
      watchlistTickers: [...prefs.watchlistTickers, { ...preset, enabled: true }],
    };
    setPrefs(nextPrefs);
    void persist(nextPrefs);
  };

  const toggleTickerEnabled = (symbol: string) => {
    const nextTickers = prefs.watchlistTickers.map((t) =>
      t.symbol === symbol ? { ...t, enabled: !t.enabled } : t
    );
    const nextPrefs = { ...prefs, watchlistTickers: nextTickers };
    setPrefs(nextPrefs);
    void persist(nextPrefs);
  };

  const removeTicker = (symbol: string) => {
    const nextTickers = prefs.watchlistTickers.filter((t) => t.symbol !== symbol);
    const nextPrefs = { ...prefs, watchlistTickers: nextTickers };
    setPrefs(nextPrefs);
    void persist(nextPrefs);
  };

  const moveTicker = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= prefs.watchlistTickers.length) return;
    const nextTickers = [...prefs.watchlistTickers];
    const [item] = nextTickers.splice(index, 1);
    nextTickers.splice(target, 0, item);
    const nextPrefs = { ...prefs, watchlistTickers: nextTickers };
    setPrefs(nextPrefs);
    void persist(nextPrefs);
  };

  const availablePresets = PRESET_TICKER_CATALOG.filter(
    (preset) => !prefs.watchlistTickers.some((t) => t.symbol === preset.symbol)
  );
  const availableTopicPresets = PRESET_NEWS_TOPICS.filter(
    (topic) => !prefs.newsTopics.some((t) => t.toLowerCase() === topic.toLowerCase())
  );
  const availableSourcePresets = PRESET_NEWS_SOURCES.filter(
    (preset) =>
      !prefs.newsSources.some((s) => s.id === preset.id || s.url === preset.url)
  );

  return (
    <div className="max-w-5xl mx-auto px-gutter-md md:px-page-margin py-gutter-xl flex flex-col gap-gutter-xl">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-gutter-md pb-gutter-md border-b border-outline-variant">
        <div className="flex flex-col gap-gutter-xs">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 font-mono text-label-sm uppercase text-outline hover:text-primary transition-colors duration-120 w-fit"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Back to Front Page</span>
          </Link>
          <h1 className="font-headline text-headline-lg text-on-surface mt-1">
            Preferences &amp; Watchlist
          </h1>
          <p className="font-body text-body-md text-on-surface-variant">
            Manage your markets watchlist, news sources and topics, weather location, electricity defaults, and personal links.
          </p>
        </div>

        <div className="flex items-center gap-gutter-sm shrink-0">
          {saveState === 'saved' ? (
            <Badge variant="success">
              <Check className="w-3 h-3 mr-1" aria-hidden="true" /> Saved
            </Badge>
          ) : saveState === 'saving' ? (
            <Badge variant="accent">Saving...</Badge>
          ) : null}
          <Button
            variant="primary"
            onClick={() => void persist(prefs)}
            disabled={saveState === 'saving'}
          >
            Save Preferences
          </Button>
        </div>
      </header>

      {saveError ? (
        <div className="bg-error-container/40 border border-error/50 rounded p-gutter-md font-mono text-label-sm text-error">
          {saveError}
        </div>
      ) : null}

      {/* Section 1: Financial Markets Ticker Watchlist */}
      <section id="tickers" className="flex flex-col gap-gutter-md">
        <Card variant="elevated" className="gap-gutter-lg">
          <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm pb-gutter-sm border-b border-outline-variant">
            <div>
              <h2 className="font-headline text-headline-md text-on-surface">
                Financial Markets Watchlist
              </h2>
              <p className="font-body text-body-sm text-on-surface-variant mt-0.5">
                Toggle, reorder, remove, or define custom stock and index tickers shown on the front page.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 font-mono text-label-sm uppercase text-on-surface cursor-pointer shrink-0">
              <input
                type="checkbox"
                className="mb-checkbox"
                checked={prefs.showMarkets}
                onChange={(e) => {
                  const next = { ...prefs, showMarkets: e.target.checked };
                  setPrefs(next);
                  void persist(next);
                }}
              />
              <span>Show Band</span>
            </label>
          </header>

          {/* Discover European Tickers & ETFs with AI */}
          <div className="flex flex-col gap-gutter-md">
            <div className="flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
              <span className="font-mono text-label-sm uppercase text-primary">
                Discover European Tickers &amp; ETFs with AI
              </span>
            </div>

            <form
              onSubmit={(e) => void handleDiscoverTickers(e)}
              className="grid grid-cols-1 sm:grid-cols-12 gap-gutter-sm items-end"
            >
              <div className="sm:col-span-9 flex flex-col gap-1">
                <label
                  htmlFor="discover-ticker-query"
                  className="font-mono text-label-sm uppercase text-outline"
                >
                  ETF, Stock, or Theme
                </label>
                <input
                  id="discover-ticker-query"
                  type="text"
                  placeholder="Search European ETFs or stocks (e.g. STOXX, MSCI World, VWCE, Nordic)"
                  value={tickerQuery}
                  onChange={(e) => setTickerQuery(e.target.value)}
                  className="bg-surface-container-lowest border border-outline-variant rounded-sm px-3 py-2 min-h-[42px] font-body text-base md:text-body-md text-on-surface placeholder:text-outline focus:border-primary focus:outline-none"
                />
              </div>
              <div className="sm:col-span-3">
                <Button
                  type="submit"
                  variant="primary"
                  disabled={isDiscoveringTickers || tickerQuery.trim().length < 2}
                  className="w-full whitespace-nowrap gap-1.5"
                >
                  {isDiscoveringTickers ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      <span>Searching...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" aria-hidden="true" />
                      <span>Find Tickers</span>
                    </>
                  )}
                </Button>
              </div>
            </form>

            {tickerDiscoverError ? (
              <p className="font-mono text-label-sm text-error -mt-1">
                {tickerDiscoverError}
              </p>
            ) : null}

            {tickerDiscoverResult && tickerDiscoverResult.tickers.length > 0 ? (
              <div className="rounded border border-outline-variant bg-surface-container-lowest/70 p-gutter-md flex flex-col gap-gutter-sm">
                <div className="flex flex-wrap items-center justify-between gap-gutter-sm pb-gutter-xs border-b border-outline-variant">
                  <span className="font-mono text-label-sm uppercase text-outline">
                    Verified Matches for &ldquo;{tickerDiscoverResult.query}&rdquo;
                  </span>
                  {tickerDiscoverResult.tickers.some(
                    (item) => !isDiscoveredTickerAdded(item)
                  ) ? (
                    <button
                      type="button"
                      onClick={addAllDiscoveredTickers}
                      className="font-mono text-label-sm uppercase text-primary hover:underline cursor-pointer"
                    >
                      Add all
                    </button>
                  ) : null}
                </div>

                <ul className="flex flex-col divide-y divide-outline-variant">
                  {tickerDiscoverResult.tickers.map((item) => {
                    const added = isDiscoveredTickerAdded(item);
                    return (
                      <li
                        key={item.yahooSymbol}
                        className="py-2.5 flex items-center justify-between gap-gutter-md"
                      >
                        <div className="min-w-0 flex flex-col gap-0.5">
                          <div className="flex flex-wrap items-baseline gap-gutter-xs">
                            <span className="font-mono text-mono-md text-primary tabular-nums">
                              {item.symbol}
                            </span>
                            <span className="font-mono text-label-sm uppercase text-outline">
                              {item.exchange} · {item.instrumentType}
                            </span>
                            <span className="font-mono text-label-sm text-on-surface tabular-nums">
                              {item.formattedPrice}
                            </span>
                            <span
                              className={`font-mono text-label-sm tabular-nums ${
                                item.isPositive ? 'text-success' : 'text-error'
                              }`}
                            >
                              {item.isPositive ? '+' : ''}
                              {item.changePercent.toFixed(2)}%
                            </span>
                          </div>
                          <div className="font-body text-body-md text-on-surface truncate">
                            {item.name}
                          </div>
                          <p className="font-body text-body-sm text-on-surface-variant line-clamp-1">
                            {item.description}
                          </p>
                        </div>

                        <button
                          type="button"
                          disabled={added}
                          onClick={() => addDiscoveredTicker(item)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-sm border font-mono text-label-sm uppercase shrink-0 transition-colors duration-120 ${
                            added
                              ? 'border-outline-variant text-success bg-surface-container cursor-default'
                              : 'border-primary/70 text-primary hover:bg-surface-container-high cursor-pointer'
                          }`}
                        >
                          {added ? (
                            <>
                              <Check className="w-3 h-3" aria-hidden="true" />
                              <span>Added</span>
                            </>
                          ) : (
                            <>
                              <Plus className="w-3 h-3" aria-hidden="true" />
                              <span>Add</span>
                            </>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}
          </div>

          {/* Add Custom Ticker Form */}
          <form onSubmit={addCustomTicker} className="grid grid-cols-1 sm:grid-cols-12 gap-gutter-sm items-end pt-gutter-md border-t border-outline-variant">
            <div className="sm:col-span-2 flex flex-col gap-1">
              <label htmlFor="ticker-symbol" className="font-mono text-label-sm uppercase text-outline">
                Symbol
              </label>
              <input
                id="ticker-symbol"
                type="text"
                placeholder="FORTUM.HE"
                value={customSymbol}
                onChange={(e) => setCustomSymbol(e.target.value)}
                className="bg-surface-container-lowest border border-outline-variant rounded-sm px-3 py-2 min-h-[42px] font-mono text-base md:text-mono-md text-on-surface placeholder:text-outline focus:border-primary focus:outline-none"
              />
            </div>
            <div className="sm:col-span-3 flex flex-col gap-1">
              <label htmlFor="ticker-name" className="font-mono text-label-sm uppercase text-outline">
                Display Name
              </label>
              <input
                id="ticker-name"
                type="text"
                placeholder="Fortum Oyj"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                className="bg-surface-container-lowest border border-outline-variant rounded-sm px-3 py-2 min-h-[42px] font-body text-base md:text-body-md text-on-surface placeholder:text-outline focus:border-primary focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2 flex flex-col gap-1">
              <label htmlFor="ticker-exchange" className="font-mono text-label-sm uppercase text-outline">
                Exchange
              </label>
              <input
                id="ticker-exchange"
                type="text"
                placeholder="HEL"
                value={customExchange}
                onChange={(e) => setCustomExchange(e.target.value)}
                className="bg-surface-container-lowest border border-outline-variant rounded-sm px-3 py-2 min-h-[42px] font-mono text-base md:text-mono-md text-on-surface placeholder:text-outline focus:border-primary focus:outline-none"
              />
            </div>
            <div className="sm:col-span-3 flex flex-col gap-1">
              <label htmlFor="ticker-yahoo" className="font-mono text-label-sm uppercase text-outline">
                Feed Symbol (opt.)
              </label>
              <input
                id="ticker-yahoo"
                type="text"
                placeholder="Auto (or ^OMXH25)"
                value={customYahoo}
                onChange={(e) => setCustomYahoo(e.target.value)}
                className="bg-surface-container-lowest border border-outline-variant rounded-sm px-3 py-2 min-h-[42px] font-mono text-base md:text-mono-md text-on-surface placeholder:text-outline focus:border-primary focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2 flex items-center gap-gutter-sm">
              <Button type="submit" variant="primary" className="w-full whitespace-nowrap">
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Add</span>
              </Button>
            </div>
          </form>

          {tickerError ? (
            <p className="font-mono text-label-sm text-error -mt-2">{tickerError}</p>
          ) : null}

          <div className="flex flex-col divide-y divide-outline-variant border-t border-outline-variant">
            {prefs.watchlistTickers.map((ticker, idx) => (
              <div
                key={ticker.symbol}
                className="py-2.5 flex flex-wrap items-center justify-between gap-gutter-sm"
              >
                <div className="flex items-center gap-gutter-md min-w-0">
                  <input
                    type="checkbox"
                    checked={ticker.enabled}
                    onChange={() => toggleTickerEnabled(ticker.symbol)}
                    aria-label={`Enable ${ticker.symbol}`}
                    className="mb-checkbox"
                  />
                  <div className="flex flex-col sm:flex-row sm:items-baseline sm:gap-gutter-sm min-w-0">
                    <span className="font-mono text-mono-md text-primary tabular-nums">
                      {ticker.symbol}
                    </span>
                    <span className="font-body text-body-md text-on-surface truncate">
                      {ticker.name}
                    </span>
                    <span className="font-mono text-label-sm text-outline uppercase">
                      {ticker.exchange}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => moveTicker(idx, -1)}
                    disabled={idx === 0}
                    aria-label={`Move ${ticker.symbol} up`}
                    className="inline-flex items-center justify-center min-w-[38px] min-h-[38px] p-1.5 rounded-sm border border-outline-variant text-on-surface-variant hover:border-primary hover:text-primary disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveTicker(idx, 1)}
                    disabled={idx === prefs.watchlistTickers.length - 1}
                    aria-label={`Move ${ticker.symbol} down`}
                    className="inline-flex items-center justify-center min-w-[38px] min-h-[38px] p-1.5 rounded-sm border border-outline-variant text-on-surface-variant hover:border-primary hover:text-primary disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeTicker(ticker.symbol)}
                    aria-label={`Remove ${ticker.symbol}`}
                    className="inline-flex items-center justify-center min-w-[38px] min-h-[38px] p-1.5 rounded-sm border border-outline-variant text-outline hover:border-error hover:text-error cursor-pointer ml-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {availablePresets.length > 0 ? (
            <div className="pt-gutter-sm border-t border-outline-variant flex flex-col gap-gutter-sm">
              <span className="font-mono text-label-sm uppercase text-outline">
                Quick-Add Presets
              </span>
              <div className="flex flex-wrap gap-gutter-sm">
                {availablePresets.map((preset) => (
                  <button
                    key={preset.symbol}
                    type="button"
                    onClick={() => addPresetTicker(preset)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-sm border border-outline-variant bg-surface-container text-on-surface-variant hover:border-primary hover:text-primary font-mono text-label-sm uppercase transition-colors duration-120 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" aria-hidden="true" />
                    <span>{preset.symbol}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </Card>
      </section>

      {/* Section 2: News Sources & Topics */}
      <section id="news" className="flex flex-col gap-gutter-md">
        <Card variant="elevated" className="gap-gutter-lg">
          <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm pb-gutter-sm border-b border-outline-variant">
            <div>
              <h2 className="font-headline text-headline-md text-on-surface">
                News Sources &amp; Topics
              </h2>
              <p className="font-body text-body-sm text-on-surface-variant mt-0.5">
                Choose topics that guide your lead story and manage the publications shown across your briefing.
              </p>
            </div>
            <button
              type="button"
              onClick={resetNewsDefaults}
              className="font-mono text-label-sm uppercase text-outline hover:text-primary transition-colors duration-120 cursor-pointer shrink-0 w-fit"
            >
              Reset defaults
            </button>
          </header>

          {/* Topics of Interest */}
          <div className="flex flex-col gap-gutter-sm">
            <span className="font-mono text-label-sm uppercase text-outline">
              Topics of Interest
            </span>
            <div className="flex flex-wrap gap-gutter-xs">
              {prefs.newsTopics.length === 0 ? (
                <span className="font-body text-body-sm text-outline">
                  No custom topics selected. Add one below to prioritize matching stories.
                </span>
              ) : (
                prefs.newsTopics.map((topic) => (
                  <span
                    key={topic}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm border border-primary/60 bg-surface-container-high font-mono text-label-sm uppercase text-primary"
                  >
                    <span>{topic}</span>
                    <button
                      type="button"
                      onClick={() => removeTopic(topic)}
                      aria-label={`Remove topic ${topic}`}
                      className="text-primary/80 hover:text-error cursor-pointer"
                    >
                      <X className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </span>
                ))
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                addTopic(newTopic);
              }}
              className="flex flex-col sm:flex-row gap-gutter-sm sm:items-center pt-1"
            >
              <input
                type="text"
                placeholder="Add topic (e.g. Nordic Energy, Cycling, AI)"
                value={newTopic}
                onChange={(e) => setNewTopic(e.target.value)}
                className="flex-1 min-w-0 bg-surface-container-lowest border border-outline-variant rounded-sm px-3 py-2 min-h-[42px] font-body text-base md:text-body-md text-on-surface placeholder:text-outline focus:border-primary focus:outline-none"
              />
              <Button type="submit" variant="secondary" className="whitespace-nowrap shrink-0">
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Add Topic</span>
              </Button>
            </form>
            {topicError ? (
              <p className="font-mono text-label-sm text-error">{topicError}</p>
            ) : null}

            {availableTopicPresets.length > 0 ? (
              <div className="flex flex-wrap gap-gutter-xs pt-1">
                {availableTopicPresets.map((topic) => (
                  <button
                    key={topic}
                    type="button"
                    onClick={() => addTopic(topic)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-sm border border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:border-primary hover:text-primary font-mono text-label-sm uppercase transition-colors duration-120 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" aria-hidden="true" />
                    <span>{topic}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          {/* Discover Sources with AI */}
          <div className="flex flex-col gap-gutter-md pt-gutter-md border-t border-outline-variant">
            <div className="flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
              <span className="font-mono text-label-sm uppercase text-primary">
                Discover Sources with AI
              </span>
            </div>

            <form
              onSubmit={(e) => void handleDiscoverSources(e)}
              className="grid grid-cols-1 sm:grid-cols-12 gap-gutter-sm items-end"
            >
              <div className="sm:col-span-6 flex flex-col gap-1">
                <label
                  htmlFor="discover-query"
                  className="font-mono text-label-sm uppercase text-outline"
                >
                  Topic or Interest
                </label>
                <input
                  id="discover-query"
                  type="text"
                  placeholder="Search any topic (e.g. WoW, Formula 1, Nordic startups)"
                  value={discoverQuery}
                  onChange={(e) => setDiscoverQuery(e.target.value)}
                  className="bg-surface-container-lowest border border-outline-variant rounded-sm px-3 py-2 min-h-[42px] font-body text-base md:text-body-md text-on-surface placeholder:text-outline focus:border-primary focus:outline-none"
                />
              </div>
              <div className="sm:col-span-3 flex flex-col gap-1">
                <label
                  htmlFor="discover-placement"
                  className="font-mono text-label-sm uppercase text-outline"
                >
                  Add To Section
                </label>
                <select
                  id="discover-placement"
                  value={discoverPlacement}
                  onChange={(e) =>
                    setDiscoverPlacement(e.target.value as NewsSourcePlacement)
                  }
                  className="bg-surface-container-lowest border border-outline-variant rounded-sm px-3 py-2 min-h-[42px] font-body text-base md:text-body-md text-on-surface focus:border-primary focus:outline-none"
                >
                  <option value="lead">Lead Story</option>
                  <option value="finland">Finland</option>
                  <option value="europe">Europe</option>
                  <option value="japan">Japan</option>
                  <option value="world">Worldwide</option>
                </select>
              </div>
              <div className="sm:col-span-3">
                <Button
                  type="submit"
                  variant="primary"
                  disabled={isDiscovering || discoverQuery.trim().length < 2}
                  className="w-full whitespace-nowrap gap-1.5"
                >
                  {isDiscovering ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      <span>Searching...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" aria-hidden="true" />
                      <span>Find Sources</span>
                    </>
                  )}
                </Button>
              </div>
            </form>

            {discoverError ? (
              <p className="font-mono text-label-sm text-error -mt-1">
                {discoverError}
              </p>
            ) : null}

            {discoverResult && discoverResult.sources.length > 0 ? (
              <div className="rounded border border-outline-variant bg-surface-container-lowest/70 p-gutter-md flex flex-col gap-gutter-sm">
                <div className="flex flex-wrap items-center justify-between gap-gutter-sm pb-gutter-xs border-b border-outline-variant">
                  <span className="font-mono text-label-sm uppercase text-outline">
                    Suggested for &ldquo;{discoverResult.suggestedTopic}&rdquo;
                  </span>
                  <div className="flex flex-wrap items-center gap-gutter-sm">
                    {!prefs.newsTopics.some(
                      (t) =>
                        t.toLowerCase() ===
                        discoverResult.suggestedTopic.toLowerCase()
                    ) ? (
                      <button
                        type="button"
                        onClick={() => addTopic(discoverResult.suggestedTopic)}
                        className="inline-flex items-center gap-1 font-mono text-label-sm uppercase text-tertiary hover:underline cursor-pointer"
                      >
                        <Plus className="w-3 h-3" aria-hidden="true" />
                        <span>Add topic</span>
                      </button>
                    ) : null}
                    {discoverResult.sources.some((s) => !isDiscoveredAdded(s)) ? (
                      <button
                        type="button"
                        onClick={addAllDiscoveredSources}
                        className="font-mono text-label-sm uppercase text-primary hover:underline cursor-pointer"
                      >
                        Add all
                      </button>
                    ) : null}
                  </div>
                </div>

                <ul className="flex flex-col divide-y divide-outline-variant">
                  {discoverResult.sources.map((item) => {
                    const added = isDiscoveredAdded(item);
                    return (
                      <li
                        key={item.url}
                        className="py-2.5 flex items-center justify-between gap-gutter-md"
                      >
                        <div className="min-w-0 flex flex-col gap-0.5">
                          <div className="flex flex-wrap items-baseline gap-gutter-xs">
                            <span className="font-body text-body-md text-on-surface">
                              {item.name}
                            </span>
                            <span className="font-mono text-label-sm text-outline">
                              {item.domain}
                            </span>
                          </div>
                          <p className="font-body text-body-sm text-on-surface-variant line-clamp-1">
                            {item.description}
                          </p>
                        </div>

                        <button
                          type="button"
                          disabled={added}
                          onClick={() => addDiscoveredSource(item)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-sm border font-mono text-label-sm uppercase shrink-0 transition-colors duration-120 ${
                            added
                              ? 'border-outline-variant text-success bg-surface-container cursor-default'
                              : 'border-primary/70 text-primary hover:bg-surface-container-high cursor-pointer'
                          }`}
                        >
                          {added ? (
                            <>
                              <Check className="w-3 h-3" aria-hidden="true" />
                              <span>Added</span>
                            </>
                          ) : (
                            <>
                              <Plus className="w-3 h-3" aria-hidden="true" />
                              <span>Add</span>
                            </>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}
          </div>

          {/* News Sources */}
          <div className="flex flex-col gap-gutter-md pt-gutter-md border-t border-outline-variant">
            <div className="flex flex-col gap-1">
              <span className="font-mono text-label-sm uppercase text-outline">
                Publications &amp; Feeds
              </span>
              <p className="font-body text-body-sm text-on-surface-variant">
                Star priority sources or reorder within each section to rank them higher.
              </p>
            </div>

            <form
              onSubmit={addCustomNewsSource}
              className="grid grid-cols-1 sm:grid-cols-12 gap-gutter-sm items-end"
            >
              <div className="sm:col-span-3 flex flex-col gap-1">
                <label htmlFor="source-name" className="font-mono text-label-sm uppercase text-outline">
                  Name
                </label>
                <input
                  id="source-name"
                  type="text"
                  placeholder="Kauppalehti"
                  value={newSourceName}
                  onChange={(e) => setNewSourceName(e.target.value)}
                  className="bg-surface-container-lowest border border-outline-variant rounded-sm px-3 py-2 min-h-[42px] font-body text-base md:text-body-md text-on-surface placeholder:text-outline focus:border-primary focus:outline-none"
                />
              </div>
              <div className="sm:col-span-4 flex flex-col gap-1">
                <label htmlFor="source-url" className="font-mono text-label-sm uppercase text-outline">
                  Feed URL or Domain
                </label>
                <input
                  id="source-url"
                  type="text"
                  placeholder="kauppalehti.fi or https://.../rss"
                  value={newSourceUrl}
                  onChange={(e) => setNewSourceUrl(e.target.value)}
                  className="bg-surface-container-lowest border border-outline-variant rounded-sm px-3 py-2 min-h-[42px] font-mono text-base md:text-mono-md text-on-surface placeholder:text-outline focus:border-primary focus:outline-none"
                />
              </div>
              <div className="sm:col-span-3 flex flex-col gap-1">
                <label htmlFor="source-placement" className="font-mono text-label-sm uppercase text-outline">
                  Section
                </label>
                <select
                  id="source-placement"
                  value={newSourcePlacement}
                  onChange={(e) => setNewSourcePlacement(e.target.value as NewsSourcePlacement)}
                  className="bg-surface-container-lowest border border-outline-variant rounded-sm px-3 py-2 min-h-[42px] font-body text-base md:text-body-md text-on-surface focus:border-primary focus:outline-none"
                >
                  <option value="lead">Lead Story</option>
                  <option value="finland">Finland</option>
                  <option value="europe">Europe</option>
                  <option value="japan">Japan</option>
                  <option value="world">Worldwide</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <Button type="submit" variant="primary" className="w-full whitespace-nowrap">
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>Add</span>
                </Button>
              </div>
            </form>

            {sourceError ? (
              <p className="font-mono text-label-sm text-error -mt-2">{sourceError}</p>
            ) : null}

            <div
              className="flex flex-wrap items-center gap-gutter-xs"
              role="group"
              aria-label="Filter publications by section"
            >
              {(['all', 'lead', 'finland', 'europe', 'japan', 'world'] as const).map(
                (section) => (
                  <button
                    key={section}
                    type="button"
                    aria-pressed={sourceSectionFilter === section}
                    onClick={() => setSourceSectionFilter(section)}
                    className={`inline-flex items-center min-h-[38px] px-3 py-1.5 rounded-sm border font-mono text-label-sm uppercase transition-colors duration-120 cursor-pointer ${
                      sourceSectionFilter === section
                        ? 'border-primary bg-surface-container-high text-primary'
                        : 'border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:text-primary'
                    }`}
                  >
                    {section === 'all' ? 'All' : PLACEMENT_LABELS[section]}
                  </button>
                )
              )}
            </div>

            <div className="flex flex-col divide-y divide-outline-variant border-t border-outline-variant">
              {prefs.newsSources
                .filter(
                  (source) =>
                    sourceSectionFilter === 'all' ||
                    source.placement === sourceSectionFilter
                )
                .map((source) => {
                  const priority: NewsSourcePriority = source.priority ?? 'normal';
                  const peers = prefs.newsSources.filter(
                    (s) => s.placement === source.placement
                  );
                  const peerIdx = peers.findIndex((s) => s.id === source.id);
                  const isFirstInSection = peerIdx <= 0;
                  const isLastInSection = peerIdx === peers.length - 1;

                  return (
                    <div
                      key={source.id}
                      className="py-2.5 flex flex-wrap items-center justify-between gap-gutter-sm"
                    >
                      <div className="flex items-center gap-gutter-md min-w-0">
                        <input
                          type="checkbox"
                          checked={source.enabled}
                          onChange={() => toggleNewsSource(source.id)}
                          aria-label={`Enable ${source.name}`}
                          className="mb-checkbox"
                        />
                        <div className="flex flex-col sm:flex-row sm:items-baseline sm:gap-gutter-sm min-w-0">
                          <span className="font-body text-body-md text-on-surface truncate">
                            {source.name}
                          </span>
                          <span className="font-mono text-label-sm text-primary uppercase shrink-0">
                            {PLACEMENT_LABELS[source.placement]}
                          </span>
                          <span className="font-mono text-label-sm text-outline truncate">
                            {getHostLabel(source.url)}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => cycleNewsSourcePriority(source.id)}
                          aria-label={`Priority for ${source.name}: ${priority}. Click to cycle.`}
                          title="Cycle priority: Normal, High, Low"
                          className={`inline-flex items-center gap-1 min-h-[38px] px-2.5 rounded-sm border font-mono text-label-sm uppercase transition-colors duration-120 cursor-pointer ${
                            priority === 'high'
                              ? 'border-primary bg-surface-container-high text-primary'
                              : priority === 'low'
                                ? 'border-outline-variant text-outline hover:border-primary hover:text-on-surface-variant'
                                : 'border-outline-variant text-on-surface-variant hover:border-primary hover:text-primary'
                          }`}
                        >
                          {priority !== 'low' ? (
                            <Star
                              className={`w-3 h-3 ${priority === 'high' ? 'fill-primary text-primary' : ''}`}
                              aria-hidden="true"
                            />
                          ) : null}
                          <span>
                            {priority === 'high'
                              ? 'High'
                              : priority === 'low'
                                ? 'Low'
                                : 'Normal'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => moveNewsSource(source.id, -1)}
                          disabled={isFirstInSection}
                          aria-label={`Move ${source.name} up in ${PLACEMENT_LABELS[source.placement]}`}
                          className="inline-flex items-center justify-center min-w-[38px] min-h-[38px] p-1.5 rounded-sm border border-outline-variant text-on-surface-variant hover:border-primary hover:text-primary disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveNewsSource(source.id, 1)}
                          disabled={isLastInSection}
                          aria-label={`Move ${source.name} down in ${PLACEMENT_LABELS[source.placement]}`}
                          className="inline-flex items-center justify-center min-w-[38px] min-h-[38px] p-1.5 rounded-sm border border-outline-variant text-on-surface-variant hover:border-primary hover:text-primary disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeNewsSource(source.id)}
                          aria-label={`Remove ${source.name}`}
                          className="inline-flex items-center justify-center min-w-[38px] min-h-[38px] p-1.5 rounded-sm border border-outline-variant text-outline hover:border-error hover:text-error cursor-pointer ml-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>

            {availableSourcePresets.length > 0 ? (
              <div className="pt-gutter-sm border-t border-outline-variant flex flex-col gap-gutter-sm">
                <span className="font-mono text-label-sm uppercase text-outline">
                  Quick-Add Sources
                </span>
                <div className="flex flex-wrap gap-gutter-sm">
                  {availableSourcePresets.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => addPresetNewsSource(preset)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-sm border border-outline-variant bg-surface-container text-on-surface-variant hover:border-primary hover:text-primary font-mono text-label-sm uppercase transition-colors duration-120 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" aria-hidden="true" />
                      <span>{preset.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </Card>
      </section>

      {/* Section 3: Weather & Electricity Defaults */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-lg">
        <Card variant="elevated">
          <header className="flex flex-wrap items-center justify-between gap-gutter-sm pb-gutter-sm border-b border-outline-variant">
            <h2 className="font-headline text-headline-md text-on-surface">
              Weather Location
            </h2>
            <div
              role="group"
              aria-label="Location mode"
              className="inline-flex rounded-sm border border-outline-variant overflow-hidden"
            >
              <button
                type="button"
                aria-pressed={prefs.locationMode === 'auto'}
                onClick={() =>
                  setPrefs((p) => ({
                    ...p,
                    locationMode: 'auto',
                    locationSource: undefined,
                  }))
                }
                className={`px-2.5 py-1 font-mono text-label-sm uppercase cursor-pointer transition-colors duration-120 ${
                  prefs.locationMode === 'auto'
                    ? 'bg-surface-container-high text-primary'
                    : 'bg-surface-container-lowest text-outline hover:text-on-surface'
                }`}
              >
                Automatic
              </button>
              <button
                type="button"
                aria-pressed={prefs.locationMode === 'manual'}
                onClick={() =>
                  setPrefs((p) => ({
                    ...p,
                    locationMode: 'manual',
                    locationSource: 'manual',
                  }))
                }
                className={`px-2.5 py-1 font-mono text-label-sm uppercase border-l border-outline-variant cursor-pointer transition-colors duration-120 ${
                  prefs.locationMode === 'manual'
                    ? 'bg-surface-container-high text-primary'
                    : 'bg-surface-container-lowest text-outline hover:text-on-surface'
                }`}
              >
                Fixed City
              </button>
            </div>
          </header>

          <div className="flex flex-wrap items-center gap-gutter-sm">
            <Button
              type="button"
              variant="secondary"
              onClick={handleUseCurrentLocation}
              disabled={locating}
              className="gap-1.5"
            >
              <LocateFixed
                className={`w-3.5 h-3.5 ${locating ? 'animate-pulse text-primary' : ''}`}
                aria-hidden="true"
              />
              <span>{locating ? 'Locating...' : 'Use My Current Location'}</span>
            </Button>
            {locationMessage ? (
              <span className="font-mono text-label-sm text-outline">
                {locationMessage}
              </span>
            ) : null}
          </div>

          <div className="flex flex-wrap gap-gutter-xs">
            {WEATHER_CITY_PRESETS.map((city) => (
              <button
                key={city.name}
                type="button"
                onClick={() =>
                  setPrefs((p) => ({
                    ...p,
                    locationMode: 'manual',
                    locationSource: 'manual',
                    locationName: city.name,
                    latitude: city.lat,
                    longitude: city.lon,
                  }))
                }
                className={`px-2 py-1 rounded-sm border font-mono text-label-sm uppercase cursor-pointer transition-colors duration-120 ${
                  prefs.locationName.toLowerCase() === city.name.toLowerCase()
                    ? 'border-primary bg-surface-container-high text-primary'
                    : 'border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:text-primary'
                }`}
              >
                {city.name}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-gutter-sm">
            <label className="flex flex-col gap-1">
              <span className="font-mono text-label-sm uppercase text-outline">City Label</span>
              <input
                type="text"
                value={prefs.locationName}
                onChange={(e) =>
                  setPrefs((p) => ({
                    ...p,
                    locationMode: 'manual',
                    locationSource: 'manual',
                    locationName: e.target.value,
                  }))
                }
                className="bg-surface-container-lowest border border-outline-variant rounded-sm px-3 py-2 min-h-[42px] font-body text-base md:text-body-md text-on-surface focus:border-primary focus:outline-none"
              />
            </label>
            <div className="grid grid-cols-2 gap-gutter-sm">
              <label className="flex flex-col gap-1">
                <span className="font-mono text-label-sm uppercase text-outline">Latitude</span>
                <input
                  type="number"
                  step="0.0001"
                  value={prefs.latitude}
                  onChange={(e) =>
                    setPrefs((p) => ({
                      ...p,
                      locationMode: 'manual',
                      locationSource: 'manual',
                      latitude: Number(e.target.value),
                    }))
                  }
                  className="bg-surface-container-lowest border border-outline-variant rounded-sm px-3 py-2 min-h-[42px] font-mono text-base md:text-mono-md text-on-surface tabular-nums focus:border-primary focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-mono text-label-sm uppercase text-outline">Longitude</span>
                <input
                  type="number"
                  step="0.0001"
                  value={prefs.longitude}
                  onChange={(e) =>
                    setPrefs((p) => ({
                      ...p,
                      locationMode: 'manual',
                      locationSource: 'manual',
                      longitude: Number(e.target.value),
                    }))
                  }
                  className="bg-surface-container-lowest border border-outline-variant rounded-sm px-3 py-2 min-h-[42px] font-mono text-base md:text-mono-md text-on-surface tabular-nums focus:border-primary focus:outline-none"
                />
              </label>
            </div>
          </div>
        </Card>

        <Card variant="elevated">
          <header className="pb-gutter-sm border-b border-outline-variant">
            <h2 className="font-headline text-headline-md text-on-surface">
              Electricity Defaults
            </h2>
          </header>

          <label className="inline-flex items-center gap-gutter-sm min-h-[44px] cursor-pointer">
            <input
              type="checkbox"
              className="mb-checkbox"
              checked={prefs.electricityIncludeVat}
              onChange={(e) =>
                setPrefs((p) => ({ ...p, electricityIncludeVat: e.target.checked }))
              }
            />
            <span className="font-body text-body-md text-on-surface">
              Include VAT by default ({(prefs.electricityVatRate * 100).toFixed(1)}%)
            </span>
          </label>

          <div className="flex flex-col gap-1">
            <span className="font-mono text-label-sm uppercase text-outline">Default Unit</span>
            <div className="inline-flex rounded-sm border border-outline-variant overflow-hidden w-fit">
              <button
                type="button"
                onClick={() => setPrefs((p) => ({ ...p, electricityUnit: 'c/kWh' }))}
                className={`px-3 py-1.5 font-mono text-label-sm cursor-pointer ${
                  prefs.electricityUnit === 'c/kWh'
                    ? 'bg-surface-container-high text-primary'
                    : 'bg-surface-container-lowest text-outline'
                }`}
              >
                c/kWh
              </button>
              <button
                type="button"
                onClick={() => setPrefs((p) => ({ ...p, electricityUnit: 'EUR/kWh' }))}
                className={`px-3 py-1.5 font-mono text-label-sm border-l border-outline-variant cursor-pointer ${
                  prefs.electricityUnit === 'EUR/kWh'
                    ? 'bg-surface-container-high text-primary'
                    : 'bg-surface-container-lowest text-outline'
                }`}
              >
                €/kWh
              </button>
            </div>
          </div>

          <label className="flex flex-col gap-1">
            <span className="font-mono text-label-sm uppercase text-outline">
              Training Dashboard Link
            </span>
            <input
              type="url"
              placeholder="https://training.example.com"
              value={prefs.trainingDashboardUrl}
              onChange={(e) =>
                setPrefs((p) => ({ ...p, trainingDashboardUrl: e.target.value }))
              }
              className="bg-surface-container-lowest border border-outline-variant rounded-sm px-3 py-2 min-h-[42px] font-mono text-base md:text-mono-md text-on-surface placeholder:text-outline focus:border-primary focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="font-mono text-label-sm uppercase text-outline">
              Tasks App Link (optional)
            </span>
            <input
              type="url"
              placeholder="https://tasks.example.com"
              value={prefs.flapNotesUrl}
              onChange={(e) => setPrefs((p) => ({ ...p, flapNotesUrl: e.target.value }))}
              className="bg-surface-container-lowest border border-outline-variant rounded-sm px-3 py-2 min-h-[42px] font-mono text-base md:text-mono-md text-on-surface placeholder:text-outline focus:border-primary focus:outline-none"
            />
          </label>

          <label id="tasks" className="flex flex-col gap-1">
            <span className="font-mono text-label-sm uppercase text-outline">
              Tasks Board
            </span>
            <select
              value={prefs.tasksBoardId}
              onChange={(e) => setPrefs((p) => ({ ...p, tasksBoardId: e.target.value }))}
              className="bg-surface-container-lowest border border-outline-variant rounded-sm px-3 py-2 min-h-[42px] font-body text-base md:text-body-md text-on-surface focus:border-primary focus:outline-none"
            >
              <option value="">Automatic (board tagged &quot;morning&quot;)</option>
              {availableBoards.map((board) => (
                <option key={board.id} value={board.id}>
                  {board.title}
                  {board.isTaggedMorning ? ' · #morning' : ''} ({board.taskCount})
                </option>
              ))}
            </select>
            <span className="font-body text-body-sm text-outline">
              Tag any Kanban board with &ldquo;morning&rdquo; in your notes to sync automatically, or pick a specific board above.
            </span>
          </label>
        </Card>
      </div>

      {/* Section 3: Account & Calendar Sync */}
      <Card variant="action">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md">
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-gutter-sm">
              <h2 className="font-headline text-headline-md text-on-surface">
                Account &amp; Calendar Sync
              </h2>
              {userEmail ? (
                <Badge variant={WORKSPACE_HEALTH_META[workspaceHealth].variant}>
                  {WORKSPACE_HEALTH_META[workspaceHealth].badge}
                </Badge>
              ) : null}
            </div>
            <p className="font-body text-body-sm text-on-surface-variant">
              {userEmail
                ? `Signed in as ${userEmail}. ${WORKSPACE_HEALTH_META[workspaceHealth].description}`
                : !hasSupabase
                  ? 'Sign-in is not active in this session.'
                  : isMock
                    ? 'Calendar and mail sync is ready once live connections are enabled.'
                    : 'Connect your account to show today\u0027s meetings and priority messages (read-only).'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-gutter-sm shrink-0">
            {userEmail ? (
              <>
                <form action={connectGoogleWorkspace}>
                  <Button type="submit" variant="primary">
                    Reconnect Calendar &amp; Mail
                  </Button>
                </form>
                {workspaceHealth !== 'disconnected' ? (
                  <form action={disconnectGoogleWorkspace}>
                    <Button type="submit" variant="secondary">
                      Disconnect
                    </Button>
                  </form>
                ) : null}
                <form action={signOut}>
                  <Button type="submit" variant="secondary">
                    Sign Out
                  </Button>
                </form>
              </>
            ) : hasSupabase ? (
              <form action={connectGoogleWorkspace}>
                <Button type="submit" variant="primary">
                  Connect Calendar &amp; Mail
                </Button>
              </form>
            ) : null}
          </div>
        </div>
      </Card>
    </div>
  );
}
