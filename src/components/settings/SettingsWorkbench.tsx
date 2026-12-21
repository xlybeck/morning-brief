'use client';

import Link from 'next/link';
import { ArrowDown, ArrowLeft, ArrowUp, Check, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { connectGoogleWorkspace, signOut } from '@/app/auth/actions';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { PRESET_TICKER_CATALOG, WEATHER_CITY_PRESETS } from '@/lib/preferences';
import type { TickerConfig, UserPreferences } from '@/types/briefing';

interface SettingsWorkbenchProps {
  initialPrefs: UserPreferences;
  isMock: boolean;
  hasSupabase: boolean;
  userEmail: string | null;
}

export function SettingsWorkbench({
  initialPrefs,
  isMock,
  hasSupabase,
  userEmail,
}: SettingsWorkbenchProps) {
  const [prefs, setPrefs] = useState<UserPreferences>(initialPrefs);
  const [customSymbol, setCustomSymbol] = useState('');
  const [customName, setCustomName] = useState('');
  const [customExchange, setCustomExchange] = useState('');
  const [customYahoo, setCustomYahoo] = useState('');
  const [tickerError, setTickerError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);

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
            Briefing Setup &amp; Tickers
          </h1>
          <p className="font-body text-body-md text-on-surface-variant">
            Define your Financial Markets watchlist, default Helsinki weather coordinates, electricity VAT display, and external integrations.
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

          {/* Add Custom Ticker Form */}
          <form onSubmit={addCustomTicker} className="grid grid-cols-1 sm:grid-cols-12 gap-gutter-sm items-end">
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
                className="bg-surface-container-lowest border border-outline-variant rounded-sm px-3 py-2 font-mono text-mono-md text-on-surface placeholder:text-outline focus:border-primary focus:outline-none"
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
                className="bg-surface-container-lowest border border-outline-variant rounded-sm px-3 py-2 font-body text-body-md text-on-surface placeholder:text-outline focus:border-primary focus:outline-none"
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
                className="bg-surface-container-lowest border border-outline-variant rounded-sm px-3 py-2 font-mono text-mono-md text-on-surface placeholder:text-outline focus:border-primary focus:outline-none"
              />
            </div>
            <div className="sm:col-span-3 flex flex-col gap-1">
              <label htmlFor="ticker-yahoo" className="font-mono text-label-sm uppercase text-outline">
                Yahoo Symbol (opt.)
              </label>
              <input
                id="ticker-yahoo"
                type="text"
                placeholder="Auto (or ^OMXH25)"
                value={customYahoo}
                onChange={(e) => setCustomYahoo(e.target.value)}
                className="bg-surface-container-lowest border border-outline-variant rounded-sm px-3 py-2 font-mono text-mono-md text-on-surface placeholder:text-outline focus:border-primary focus:outline-none"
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
                    className="p-1.5 rounded-sm border border-outline-variant text-on-surface-variant hover:border-primary hover:text-primary disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveTicker(idx, 1)}
                    disabled={idx === prefs.watchlistTickers.length - 1}
                    aria-label={`Move ${ticker.symbol} down`}
                    className="p-1.5 rounded-sm border border-outline-variant text-on-surface-variant hover:border-primary hover:text-primary disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeTicker(ticker.symbol)}
                    aria-label={`Remove ${ticker.symbol}`}
                    className="p-1.5 rounded-sm border border-outline-variant text-outline hover:border-error hover:text-error cursor-pointer ml-1"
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

      {/* Section 2: Weather & Electricity Defaults */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-lg">
        <Card variant="elevated">
          <header className="pb-gutter-sm border-b border-outline-variant">
            <h2 className="font-headline text-headline-md text-on-surface">
              Weather Location (yr.no)
            </h2>
          </header>

          <div className="flex flex-wrap gap-gutter-xs">
            {WEATHER_CITY_PRESETS.map((city) => (
              <button
                key={city.name}
                type="button"
                onClick={() =>
                  setPrefs((p) => ({
                    ...p,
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
                onChange={(e) => setPrefs((p) => ({ ...p, locationName: e.target.value }))}
                className="bg-surface-container-lowest border border-outline-variant rounded-sm px-3 py-2 font-body text-body-md text-on-surface focus:border-primary focus:outline-none"
              />
            </label>
            <div className="grid grid-cols-2 gap-gutter-sm">
              <label className="flex flex-col gap-1">
                <span className="font-mono text-label-sm uppercase text-outline">Latitude</span>
                <input
                  type="number"
                  step="0.0001"
                  value={prefs.latitude}
                  onChange={(e) => setPrefs((p) => ({ ...p, latitude: Number(e.target.value) }))}
                  className="bg-surface-container-lowest border border-outline-variant rounded-sm px-3 py-2 font-mono text-mono-md text-on-surface tabular-nums focus:border-primary focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-mono text-label-sm uppercase text-outline">Longitude</span>
                <input
                  type="number"
                  step="0.0001"
                  value={prefs.longitude}
                  onChange={(e) => setPrefs((p) => ({ ...p, longitude: Number(e.target.value) }))}
                  className="bg-surface-container-lowest border border-outline-variant rounded-sm px-3 py-2 font-mono text-mono-md text-on-surface tabular-nums focus:border-primary focus:outline-none"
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
              Training Dashboard URL
            </span>
            <input
              type="url"
              placeholder="https://training.example.com"
              value={prefs.trainingDashboardUrl}
              onChange={(e) =>
                setPrefs((p) => ({ ...p, trainingDashboardUrl: e.target.value }))
              }
              className="bg-surface-container-lowest border border-outline-variant rounded-sm px-3 py-2 font-mono text-mono-md text-on-surface placeholder:text-outline focus:border-primary focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="font-mono text-label-sm uppercase text-outline">
              Flap Notes URL (optional)
            </span>
            <input
              type="url"
              placeholder="https://flapnotes.example.com"
              value={prefs.flapNotesUrl}
              onChange={(e) => setPrefs((p) => ({ ...p, flapNotesUrl: e.target.value }))}
              className="bg-surface-container-lowest border border-outline-variant rounded-sm px-3 py-2 font-mono text-mono-md text-on-surface placeholder:text-outline focus:border-primary focus:outline-none"
            />
          </label>
        </Card>
      </div>

      {/* Section 3: Google Workspace & Mode */}
      <Card variant="action">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md">
          <div className="flex flex-col gap-1">
            <h2 className="font-headline text-headline-md text-on-surface">
              Google Workspace &amp; Auth
            </h2>
            <p className="font-body text-body-sm text-on-surface-variant">
              {userEmail
                ? `Connected as ${userEmail}. OAuth tokens are encrypted server-side in the private schema.`
                : !hasSupabase
                  ? 'Running in local preview mode (Supabase environment variables are not configured yet).'
                  : isMock
                    ? 'USE_MOCK_DATA=true is active. Disable it in .env.local to read live APIs and Google Workspace.'
                    : 'Connect Google to load today’s Calendar meetings and priority Gmail threads (read-only).'}
            </p>
          </div>

          <div className="shrink-0">
            {userEmail ? (
              <form action={signOut}>
                <Button type="submit" variant="secondary">
                  Disconnect
                </Button>
              </form>
            ) : hasSupabase ? (
              <form action={connectGoogleWorkspace}>
                <Button type="submit" variant="primary">
                  Connect Google Workspace
                </Button>
              </form>
            ) : (
              <Badge variant="accent">Mock Preview Active</Badge>
            )}
          </div>
        </div>
      </Card>
    </div>
  );
}
