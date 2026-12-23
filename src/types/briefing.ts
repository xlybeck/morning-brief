export type WeatherSymbolKey =
  | 'clear_day'
  | 'clear_night'
  | 'partly_cloudy_day'
  | 'partly_cloudy_night'
  | 'cloudy'
  | 'rain'
  | 'snow'
  | 'sleet'
  | 'fog'
  | 'thunder';

export interface WeatherHourSlot {
  isoTime: string;
  label: string;
  temperatureC: number;
  symbol: WeatherSymbolKey;
  precipitationMm: number;
  windSpeedMs: number;
}

export type LocationMode = 'auto' | 'manual';

export type LocationSource = 'gps' | 'ip' | 'manual' | 'default';

export interface WeatherDayForecast {
  dayLabel: string;
  dateIso: string;
  headlineTempC: number;
  feelsLikeC: number;
  minTempC: number;
  maxTempC: number;
  windSpeedMs: number;
  windDirection: string;
  humidityPct: number;
  precipitationOutlookMm: number;
  symbol: WeatherSymbolKey;
  conditionLabel: string;
  summary: string;
  sunrise: string;
  sunset: string;
  slots: WeatherHourSlot[];
  arcPoints: Array<{ label: string; tempC: number }>;
}

export interface WeatherBriefing {
  locationName: string;
  locationSource?: LocationSource;
  updatedAt: string;
  updatedLabel: string;
  currentTempC: number;
  feelsLikeC: number;
  minTempC: number;
  maxTempC: number;
  windSpeedMs: number;
  windDirection: string;
  humidityPct: number;
  precipitationOutlookMm: number;
  symbol: WeatherSymbolKey;
  conditionLabel: string;
  summary: string;
  sunrise: string;
  sunset: string;
  slots: WeatherHourSlot[];
  arcPoints: Array<{ label: string; tempC: number }>;
  tomorrow?: WeatherDayForecast;
  isMock: boolean;
}

export type ElectricityUnit = 'c/kWh' | 'EUR/kWh';

export interface ElectricitySlot {
  slotStart: string;
  slotEnd: string;
  timeLabel: string;
  endTimeLabel: string;
  priceCentsNoVat: number;
  priceCentsInclVat: number;
  isCurrent: boolean;
  isLowest: boolean;
  isPeak: boolean;
  inLowestWindow: boolean;
}

export interface ElectricityWindow {
  startLabel: string;
  endLabel: string;
  avgCentsNoVat: number;
  avgCentsInclVat: number;
}

export interface ElectricityBriefing {
  region: string;
  source: string;
  dateLabel: string;
  windowStartLabel: string;
  windowEndLabel: string;
  vatRate: number;
  includeVatDefault: boolean;
  unitDefault: ElectricityUnit;
  slots: ElectricitySlot[];
  nowPriceCentsNoVat: number | null;
  nowPriceCentsInclVat: number | null;
  remainingAvgCentsNoVat: number | null;
  remainingAvgCentsInclVat: number | null;
  peakSlot: ElectricitySlot | null;
  lowestSlot: ElectricitySlot | null;
  lowestWindow: ElectricityWindow | null;
  fetchedAt: string;
  isMock: boolean;
}

export interface TodoItem {
  id: string;
  externalId?: string | null;
  source: 'flap_notes' | 'supabase' | 'mock';
  title: string;
  tag: string;
  priority: 'low' | 'normal' | 'high';
  isCompleted: boolean;
  completedLabel?: string | null;
  dueDate: string;
  sortOrder: number;
}

export interface KanbanBoardOption {
  id: string;
  title: string;
  tags: string[];
  isTaggedMorning: boolean;
  taskCount: number;
}

export interface TodosBriefing {
  items: TodoItem[];
  source: 'flap_notes' | 'supabase' | 'mock';
  externalUrl: string | null;
  boardTitle?: string | null;
  boardMissing?: boolean;
  requiresAuth?: boolean;
  isMock: boolean;
}

export interface TrainingMetric {
  label: string;
  value: string;
}

export interface TrainingBriefing {
  title: string;
  focus: string;
  scheduledTime: string | null;
  durationMinutes: number | null;
  notes: string;
  readinessScore: number | null;
  weekLabel: string | null;
  metrics: TrainingMetric[];
  dashboardUrl: string;
  source: 'supabase' | 'webhook' | 'mock';
  isMock: boolean;
}

export interface CalendarMeeting {
  id: string;
  title: string;
  startTime: string;
  endTime: string;
  startLabel: string;
  endLabel: string;
  durationLabel: string;
  location: string | null;
  joinUrl: string | null;
  joinLabel: string | null;
  isAllDay: boolean;
}

export interface GmailThreadItem {
  id: string;
  senderName: string;
  senderEmail: string;
  subject: string;
  snippet: string;
  receivedLabel: string;
  threadUrl: string;
  isUnread: boolean;
  isStarred: boolean;
}

export type WorkspaceConnectionStatus = 'connected' | 'disconnected' | 'error' | 'mock';

export type WorkspaceDisconnectReason =
  | 'not_connected'
  | 'expired'
  | 'needs_config'
  | 'insufficient_scope';

export type WorkspaceConnectionHealth =
  | 'auto_sync'
  | 'session_only'
  | 'needs_config'
  | 'expired'
  | 'disconnected';

export interface WorkspaceCalendarBriefing {
  status: WorkspaceConnectionStatus;
  meetings: CalendarMeeting[];
  errorMessage?: string;
  reason?: WorkspaceDisconnectReason;
}

export interface WorkspaceGmailBriefing {
  status: WorkspaceConnectionStatus;
  threads: GmailThreadItem[];
  errorMessage?: string;
  reason?: WorkspaceDisconnectReason;
}

export interface WorkspaceBriefing {
  calendar: WorkspaceCalendarBriefing;
  gmail: WorkspaceGmailBriefing;
  health: WorkspaceConnectionHealth;
}

export type NewsRegion = 'finland' | 'europe' | 'japan' | 'world';

export type NewsSourcePlacement = NewsRegion | 'lead';

export type NewsSourcePriority = 'high' | 'normal' | 'low';

export interface NewsSourceConfig {
  id: string;
  name: string;
  shortName: string;
  url: string;
  placement: NewsSourcePlacement;
  enabled: boolean;
  priority?: NewsSourcePriority;
}

export interface DiscoveredNewsSource {
  name: string;
  shortName: string;
  url: string;
  domain: string;
  description: string;
  placement: NewsSourcePlacement;
  feedType: 'direct' | 'site';
}

export interface NewsDiscoveryResult {
  query: string;
  suggestedTopic: string;
  sources: DiscoveredNewsSource[];
  usedAi: boolean;
}

export interface NewsItem {
  id: string;
  region: NewsRegion;
  sourceName: string;
  shortSource: string;
  title: string;
  summary: string;
  url: string;
  publishedAt: string;
  publishedLabel: string;
  relativeTime: string;
  sourcePriority?: NewsSourcePriority;
  sourceRank?: number;
}

export interface NewsBriefing {
  regions: Record<NewsRegion, NewsItem[]>;
  regionSources?: Record<NewsRegion, string[]>;
  leadStory: NewsItem | null;
  leadHighlights: NewsItem[];
  fetchedAt: string;
  isMock: boolean;
}

export interface DailyBriefingSection {
  heading: string;
  body: string;
}

export interface DailyBriefingCitation {
  title: string;
  sourceName: string;
  url: string;
  relativeTime: string;
}

export interface DailyAiBriefing {
  editionDate: string;
  headline: string;
  deck: string;
  keyTakeaways: string[];
  sections: DailyBriefingSection[];
  citedSources: DailyBriefingCitation[];
  imageUrl: string | null;
  imageAlt: string;
  imageCaption: string;
  sourceCount: number;
  generatedAt: string;
  isAiGenerated: boolean;
}

export interface TickerConfig {
  symbol: string;
  yahooSymbol: string;
  name: string;
  exchange: string;
  enabled: boolean;
}

export interface MarketQuote {
  symbol: string;
  yahooSymbol: string;
  name: string;
  exchange: string;
  price: number;
  currency: string;
  formattedPrice: string;
  changePercent: number;
  sparkline: number[];
  isPositive: boolean;
  isMock: boolean;
}

export interface MarketsBriefing {
  quotes: MarketQuote[];
  allTickers: TickerConfig[];
  showMarkets: boolean;
  fetchedAt: string;
  isMock: boolean;
}

export interface DiscoveredMarketTicker {
  symbol: string;
  yahooSymbol: string;
  name: string;
  exchange: string;
  currency: string;
  formattedPrice: string;
  changePercent: number;
  isPositive: boolean;
  description: string;
  instrumentType: 'ETF' | 'STOCK' | 'INDEX';
}

export interface MarketDiscoveryResult {
  query: string;
  tickers: DiscoveredMarketTicker[];
  usedAi: boolean;
}

export interface UserPreferences {
  locationName: string;
  latitude: number;
  longitude: number;
  timezone: string;
  locationMode: LocationMode;
  locationSource?: LocationSource;
  electricityIncludeVat: boolean;
  electricityVatRate: number;
  electricityUnit: ElectricityUnit;
  trainingDashboardUrl: string;
  flapNotesUrl: string;
  tasksBoardId: string;
  showMarkets: boolean;
  watchlistTickers: TickerConfig[];
  newsTopics: string[];
  newsSources: NewsSourceConfig[];
}
