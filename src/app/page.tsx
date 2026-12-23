import { Suspense } from 'react';
import { EditorialFooter } from '@/components/layout/EditorialFooter';
import { ParallaxBand } from '@/components/layout/ParallaxBand';
import { TopBar } from '@/components/layout/TopBar';
import { WidgetErrorBoundary } from '@/components/layout/WidgetErrorBoundary';
import {
  CardModuleSkeleton,
  ElectricitySkeleton,
  MarketsSkeleton,
  MastheadSkeleton,
  NewsSkeleton,
  WeatherSkeleton,
} from '@/components/ui/WidgetSkeleton';
import { ElectricityChartWidget } from '@/components/widgets/ElectricityChartWidget';
import { FlapNotesWidget } from '@/components/widgets/FlapNotesWidget';
import { MarketsWidget } from '@/components/widgets/MarketsWidget';
import { MastheadHero } from '@/components/widgets/MastheadHero';
import { NewsBroadsheet } from '@/components/widgets/NewsBroadsheet';
import { TrainingWidget } from '@/components/widgets/TrainingWidget';
import { WeatherWidget } from '@/components/widgets/WeatherWidget';
import { WorkspaceWidget } from '@/components/widgets/WorkspaceWidget';
import { HELSINKI_TIMEZONE, isMockMode } from '@/lib/config';
import { getOrGenerateDailyBriefing } from '@/lib/integrations/dailyBriefing';
import { fetchElectricityBriefing } from '@/lib/integrations/electricity';
import { fetchTodosBriefing } from '@/lib/integrations/flapNotes';
import { fetchWorkspaceBriefing } from '@/lib/integrations/googleWorkspace';
import { fetchMarketsBriefing } from '@/lib/integrations/markets';
import { getCachedNewsBriefing } from '@/lib/integrations/news';
import { fetchTrainingBriefing } from '@/lib/integrations/training';
import { fetchWeatherBriefing } from '@/lib/integrations/weather';
import { getEffectivePreferences } from '@/lib/preferences-server';
import {
  calculateSunTimes,
  formatMastheadDate,
  getDayOfYear,
  getLocalDateParts,
} from '@/lib/time';
import type { UserPreferences } from '@/types/briefing';

export const dynamic = 'force-dynamic';

function buildGreeting(hour: number): string {
  if (hour < 5) return 'Good morning.';
  if (hour < 12) return 'Good morning.';
  if (hour < 17) return 'Good afternoon.';
  return 'Good evening.';
}

async function WeatherSlot({ prefs }: { prefs: UserPreferences }) {
  const weather = await fetchWeatherBriefing(prefs);
  return <WeatherWidget weather={weather} />;
}

async function FlapNotesSlot({ prefs }: { prefs: UserPreferences }) {
  const todos = await fetchTodosBriefing(
    prefs.flapNotesUrl || undefined,
    prefs.tasksBoardId || undefined
  );
  return <FlapNotesWidget initial={todos} />;
}

async function TrainingSlot({ prefs }: { prefs: UserPreferences }) {
  const training = await fetchTrainingBriefing(prefs);
  return <TrainingWidget training={training} />;
}

async function WorkspaceSlot({ timezone }: { timezone: string }) {
  const workspace = await fetchWorkspaceBriefing({ timezone });
  return <WorkspaceWidget initial={workspace} />;
}

async function MarketsSlot({ prefs }: { prefs: UserPreferences }) {
  const markets = await fetchMarketsBriefing(prefs);
  return <MarketsWidget initial={markets} />;
}

async function LeadStorySlot({
  editionNumber,
  prefs,
  sunrise,
  sunset,
  fallbackGreeting,
}: {
  editionNumber: number;
  prefs: UserPreferences;
  sunrise: string;
  sunset: string;
  fallbackGreeting: string;
}) {
  const [news, markets] = await Promise.all([
    getCachedNewsBriefing(),
    fetchMarketsBriefing(prefs).catch(() => null),
  ]);
  const dailyBriefing = await getOrGenerateDailyBriefing(news, markets, prefs, {
    forceRefresh: false,
  }).catch(() => null);

  return (
    <MastheadHero
      editionNumber={editionNumber}
      locationName={prefs.locationName}
      sunrise={sunrise}
      sunset={sunset}
      dailyBriefing={dailyBriefing}
      leadStory={news.leadStory}
      leadHighlights={news.leadHighlights}
      fallbackGreeting={fallbackGreeting}
    />
  );
}

async function NewsSlot() {
  const news = await getCachedNewsBriefing();
  return <NewsBroadsheet news={news} />;
}

async function ElectricitySlot({ prefs }: { prefs: UserPreferences }) {
  const elec = await fetchElectricityBriefing(prefs);
  return <ElectricityChartWidget data={elec} />;
}

export default async function HomePage() {
  const now = new Date();
  const prefs = await getEffectivePreferences();
  const mock = isMockMode();
  const tz = prefs.timezone || HELSINKI_TIMEZONE;
  const parts = getLocalDateParts(now, tz);
  const editionNumber = getDayOfYear(now, tz);
  const { sunrise, sunset } = calculateSunTimes(now, prefs.latitude, prefs.longitude, tz);

  const greeting = buildGreeting(parts.hour);

  return (
    <div className="min-h-screen flex flex-col">
      <TopBar
        initialTimestamp={formatMastheadDate(now, tz)}
        showMarkets={prefs.showMarkets}
        isMock={mock}
        timezone={tz}
      />

      <main id="top" className="flex-1">
        {/* Band 1: Opening Lead Story & Weather (3-plane parallax) */}
        <ParallaxBand
          backdropSrc="/images/morning_horizon_parallax.jpg"
          backdropOpacity={0.56}
          midgroundSrc="/images/parallax/baltic-archipelago-mid.webp"
          midgroundClassName="object-cover object-right-bottom"
          midgroundOpacity={0.92}
          veilVariant="masthead"
          className="border-b border-outline-variant"
        >
          <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin py-gutter-lg md:py-gutter-xl lg:py-section">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-gutter-xl items-start">
              <div className="md:col-span-7">
                <WidgetErrorBoundary title="Lead Story">
                  <Suspense fallback={<MastheadSkeleton />}>
                    <LeadStorySlot
                      editionNumber={editionNumber}
                      prefs={prefs}
                      sunrise={sunrise}
                      sunset={sunset}
                      fallbackGreeting={greeting}
                    />
                  </Suspense>
                </WidgetErrorBoundary>
              </div>
              <div className="md:col-span-5">
                <WidgetErrorBoundary title="Weather">
                  <Suspense fallback={<WeatherSkeleton />}>
                    <WeatherSlot prefs={prefs} />
                  </Suspense>
                </WidgetErrorBoundary>
              </div>
            </div>
          </div>
        </ParallaxBand>

        {/* Band 2: Personal Telemetry Ledger (Tasks, Training, Schedule & Mail) */}
        <section id="telemetry" className="border-b border-outline-variant">
          <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin py-gutter-xl">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-gutter-xl items-stretch">
              <div className="md:col-span-1 lg:col-span-4 flex flex-col">
                <WidgetErrorBoundary title="Today's Tasks">
                  <Suspense fallback={<CardModuleSkeleton rows={5} />}>
                    <FlapNotesSlot prefs={prefs} />
                  </Suspense>
                </WidgetErrorBoundary>
              </div>
              <div className="md:col-span-1 lg:col-span-4 flex flex-col">
                <WidgetErrorBoundary title="Today's Training">
                  <Suspense fallback={<CardModuleSkeleton rows={4} />}>
                    <TrainingSlot prefs={prefs} />
                  </Suspense>
                </WidgetErrorBoundary>
              </div>
              <div className="md:col-span-2 lg:col-span-4 flex flex-col">
                <WidgetErrorBoundary title="Schedule & Mail">
                  <Suspense fallback={<CardModuleSkeleton rows={5} />}>
                    <WorkspaceSlot timezone={tz} />
                  </Suspense>
                </WidgetErrorBoundary>
              </div>
            </div>
          </div>
        </section>

        {/* Band 3: Financial Markets Watchlist (configurable via /settings) */}
        {prefs.showMarkets ? (
          <ParallaxBand
            id="markets"
            backdropSrc="/images/city_skyline_dusk.jpg"
            backdropOpacity={0.34}
            midgroundSrc="/images/parallax/helsinki-harbor-mid.webp"
            midgroundClassName="object-cover object-bottom"
            midgroundOpacity={0.85}
            veilVariant="dusk"
            className="border-b border-outline-variant"
          >
            <WidgetErrorBoundary title="Financial Markets">
              <Suspense
                fallback={
                  <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin py-gutter-xl">
                    <MarketsSkeleton />
                  </div>
                }
              >
                <MarketsSlot prefs={prefs} />
              </Suspense>
            </WidgetErrorBoundary>
          </ParallaxBand>
        ) : null}

        {/* Band 4: Morning Dispatches (Finland, Europe, Japan, Worldwide) */}
        <WidgetErrorBoundary title="Morning Dispatches">
          <Suspense
            fallback={
              <section className="py-gutter-xl md:py-section border-b border-outline-variant">
                <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin">
                  <NewsSkeleton />
                </div>
              </section>
            }
          >
            <NewsSlot />
          </Suspense>
        </WidgetErrorBoundary>

        {/* Band 5: 15-Minute Electricity Spot Prices (Now -> 23:45 Europe/Helsinki) */}
        <ParallaxBand
          id="electricity"
          backdropSrc="/images/nordic_forest_mist.jpg"
          backdropOpacity={0.34}
          midgroundSrc="/images/parallax/nordic-spruce-near.webp"
          midgroundClassName="object-cover object-bottom"
          midgroundOpacity={0.95}
          veilVariant="forest"
        >
          <WidgetErrorBoundary title="Today's Electricity Prices">
            <Suspense
              fallback={
                <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin py-gutter-xl">
                  <ElectricitySkeleton />
                </div>
              }
            >
              <ElectricitySlot prefs={prefs} />
            </Suspense>
          </WidgetErrorBoundary>
        </ParallaxBand>
      </main>

      <EditorialFooter isMock={mock} />
    </div>
  );
}
