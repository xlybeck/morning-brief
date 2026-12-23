import { HELSINKI_TIMEZONE } from '@/lib/config';
import {
  calculateSunTimes,
  formatLocalTime,
  formatRelativeTime,
  getLocalDateParts,
  getRemainingQuarterHourSlots,
  localDateTimeToUtc,
} from '@/lib/time';
import type {
  CalendarMeeting,
  ElectricityBriefing,
  ElectricitySlot,
  GmailThreadItem,
  MarketQuote,
  NewsBriefing,
  TickerConfig,
  TodoItem,
  TodosBriefing,
  TrainingBriefing,
  UserPreferences,
  WeatherBriefing,
} from '@/types/briefing';

export function getMockWeather(prefs: UserPreferences, now: Date = new Date()): WeatherBriefing {
  const { sunrise, sunset } = calculateSunTimes(
    now,
    prefs.latitude,
    prefs.longitude,
    prefs.timezone || HELSINKI_TIMEZONE
  );
  const p = getLocalDateParts(now, prefs.timezone || HELSINKI_TIMEZONE);
  const baseHour = p.hour;

  const tempForOffset = (offsetH: number) => {
    const hr = (baseHour + offsetH) % 24;
    // Cool Nordic coastal winter curve
    const wave = Math.sin(((hr - 7) / 24) * Math.PI * 2) * 2.2;
    return Math.round((-3 + wave) * 10) / 10;
  };

  const currentTempC = Math.round(tempForOffset(0));
  const feelsLikeC = Math.round(currentTempC - 4);
  const slots = [0, 3, 6, 9].map((offsetH) => {
    const slotDate = new Date(now.getTime() + offsetH * 3_600_000);
    return {
      isoTime: slotDate.toISOString(),
      label: formatLocalTime(slotDate, prefs.timezone || HELSINKI_TIMEZONE),
      temperatureC: Math.round(tempForOffset(offsetH)),
      symbol: offsetH <= 3 ? ('partly_cloudy_day' as const) : ('cloudy' as const),
      precipitationMm: offsetH === 6 ? 0.2 : 0,
      windSpeedMs: Math.round((5.4 - offsetH * 0.2) * 10) / 10,
    };
  });

  const arcPoints = [0, 2, 4, 6, 8, 10].map((offsetH) => {
    const slotDate = new Date(now.getTime() + offsetH * 3_600_000);
    return {
      label: formatLocalTime(slotDate, prefs.timezone || HELSINKI_TIMEZONE),
      tempC: Math.round(tempForOffset(offsetH) * 10) / 10,
    };
  });

  const temps = arcPoints.map((pt) => pt.tempC);
  const tz = prefs.timezone || HELSINKI_TIMEZONE;
  const tomorrowNoon = new Date(
    localDateTimeToUtc(p.year, p.month, p.day, 12, 0, tz).getTime() + 24 * 3_600_000
  );
  const tomorrowParts = getLocalDateParts(tomorrowNoon, tz);
  const tomorrowSun = calculateSunTimes(tomorrowNoon, prefs.latitude, prefs.longitude, tz);
  const tomorrowSlots = [6, 12, 18, 21].map((hr) => {
    const slotDate = localDateTimeToUtc(
      tomorrowParts.year,
      tomorrowParts.month,
      tomorrowParts.day,
      hr,
      0,
      tz
    );
    const t = Math.round(-2 + Math.sin(((hr - 7) / 24) * Math.PI * 2) * 2.5);
    return {
      isoTime: slotDate.toISOString(),
      label: formatLocalTime(slotDate, tz),
      temperatureC: t,
      symbol: hr === 12 ? ('clear_day' as const) : ('partly_cloudy_day' as const),
      precipitationMm: 0,
      windSpeedMs: 4.1,
    };
  });

  return {
    locationName: prefs.locationName,
    updatedAt: now.toISOString(),
    updatedLabel: formatLocalTime(now, tz),
    currentTempC,
    feelsLikeC,
    minTempC: Math.round(Math.min(...temps)),
    maxTempC: Math.round(Math.max(...temps)),
    windSpeedMs: 5.4,
    windDirection: 'NNE',
    humidityPct: 78,
    precipitationOutlookMm: 0.2,
    symbol: 'partly_cloudy_day',
    conditionLabel: 'Partly cloudy',
    summary:
      'Overcast coastal air clearing briefly toward midday; light breeze from the northeast with dry frost holding until dusk.',
    sunrise,
    sunset,
    slots,
    arcPoints,
    tomorrow: {
      dayLabel: 'TOMORROW',
      dateIso: tomorrowParts.isoDate,
      headlineTempC: 0,
      feelsLikeC: -4,
      minTempC: -4,
      maxTempC: 1,
      windSpeedMs: 4.1,
      windDirection: 'NW',
      humidityPct: 72,
      precipitationOutlookMm: 0,
      symbol: 'clear_day',
      conditionLabel: 'Clear sky',
      summary:
        'Clear sky tomorrow, ranging between -4°C and 1°C. A light breeze from the NW at 4.1 m/s, staying mostly dry.',
      sunrise: tomorrowSun.sunrise,
      sunset: tomorrowSun.sunset,
      slots: tomorrowSlots,
      arcPoints: tomorrowSlots.map((s) => ({ label: s.label, tempC: s.temperatureC })),
    },
    isMock: true,
  };
}

export function getMockElectricity(
  prefs: UserPreferences,
  now: Date = new Date()
): ElectricityBriefing {
  const tz = prefs.timezone || HELSINKI_TIMEZONE;
  const vatRate = prefs.electricityVatRate ?? 0.255;
  const remainingDates = getRemainingQuarterHourSlots(now, tz);
  const p = getLocalDateParts(now, tz);

  const rawSlots = remainingDates.map((slotDate, idx) => {
    const endDate = new Date(slotDate.getTime() + 15 * 60_000);
    const sp = getLocalDateParts(slotDate, tz);
    const h = sp.hour + sp.minute / 60;
    const morningPeak = 6.2 * Math.exp(-Math.pow((h - 8.5) / 1.6, 2));
    const middayDip = -2.9 * Math.exp(-Math.pow((h - 13.75) / 1.6, 2));
    const eveningPeak = 9.4 * Math.exp(-Math.pow((h - 18.25) / 1.9, 2));
    const ripple = Math.sin(h * 2.9) * 0.45 + Math.cos(h * 1.4) * 0.3;
    const noVat = Math.max(0.85, Math.min(16.8, 3.6 + morningPeak + middayDip + eveningPeak + ripple));
    const inclVat = noVat * (1 + vatRate);

    return {
      slotStart: slotDate.toISOString(),
      slotEnd: endDate.toISOString(),
      timeLabel: formatLocalTime(slotDate, tz),
      endTimeLabel: formatLocalTime(endDate, tz),
      priceCentsNoVat: Math.round(noVat * 100) / 100,
      priceCentsInclVat: Math.round(inclVat * 100) / 100,
      isCurrent: idx === 0,
      isLowest: false,
      isPeak: false,
      inLowestWindow: false,
    };
  });

  return finalizeElectricityBriefing(rawSlots, {
    region: 'FI',
    source: 'Spot Market',
    dateLabel: p.isoDate,
    vatRate,
    includeVatDefault: prefs.electricityIncludeVat,
    unitDefault: prefs.electricityUnit,
    fetchedAt: now.toISOString(),
    isMock: true,
  });
}

export function finalizeElectricityBriefing(
  slots: ElectricitySlot[],
  meta: {
    region: string;
    source: string;
    dateLabel: string;
    vatRate: number;
    includeVatDefault: boolean;
    unitDefault: 'c/kWh' | 'EUR/kWh';
    fetchedAt: string;
    isMock: boolean;
  }
): ElectricityBriefing {
  if (slots.length === 0) {
    return {
      ...meta,
      windowStartLabel: '23:45',
      windowEndLabel: '23:45',
      slots: [],
      nowPriceCentsNoVat: null,
      nowPriceCentsInclVat: null,
      remainingAvgCentsNoVat: null,
      remainingAvgCentsInclVat: null,
      peakSlot: null,
      lowestSlot: null,
      lowestWindow: null,
    };
  }

  let minIdx = 0;
  let maxIdx = 0;
  let sumNoVat = 0;
  let sumInclVat = 0;

  for (let i = 0; i < slots.length; i++) {
    sumNoVat += slots[i].priceCentsNoVat;
    sumInclVat += slots[i].priceCentsInclVat;
    if (slots[i].priceCentsInclVat < slots[minIdx].priceCentsInclVat) minIdx = i;
    if (slots[i].priceCentsInclVat > slots[maxIdx].priceCentsInclVat) maxIdx = i;
  }

  const windowSize = Math.min(4, slots.length); // Best contiguous 1h (4 x 15m) window
  let bestWinStart = 0;
  let bestWinSumNoVat = Number.POSITIVE_INFINITY;
  let bestWinSumInclVat = Number.POSITIVE_INFINITY;

  for (let i = 0; i <= slots.length - windowSize; i++) {
    let wNo = 0;
    let wIncl = 0;
    for (let j = 0; j < windowSize; j++) {
      wNo += slots[i + j].priceCentsNoVat;
      wIncl += slots[i + j].priceCentsInclVat;
    }
    if (wIncl < bestWinSumInclVat) {
      bestWinSumInclVat = wIncl;
      bestWinSumNoVat = wNo;
      bestWinStart = i;
    }
  }

  const annotated = slots.map((s, idx) => ({
    ...s,
    isCurrent: idx === 0,
    isLowest: idx === minIdx,
    isPeak: idx === maxIdx,
    inLowestWindow: idx >= bestWinStart && idx < bestWinStart + windowSize,
  }));

  const round2 = (n: number) => Math.round(n * 100) / 100;

  return {
    ...meta,
    windowStartLabel: annotated[0].timeLabel,
    windowEndLabel: '23:45',
    slots: annotated,
    nowPriceCentsNoVat: annotated[0].priceCentsNoVat,
    nowPriceCentsInclVat: annotated[0].priceCentsInclVat,
    remainingAvgCentsNoVat: round2(sumNoVat / annotated.length),
    remainingAvgCentsInclVat: round2(sumInclVat / annotated.length),
    peakSlot: annotated[maxIdx],
    lowestSlot: annotated[minIdx],
    lowestWindow: {
      startLabel: annotated[bestWinStart].timeLabel,
      endLabel: annotated[bestWinStart + windowSize - 1].endTimeLabel,
      avgCentsNoVat: round2(bestWinSumNoVat / windowSize),
      avgCentsInclVat: round2(bestWinSumInclVat / windowSize),
    },
  };
}

export function getMockTodos(now: Date = new Date()): TodosBriefing {
  const { isoDate } = getLocalDateParts(now, HELSINKI_TIMEZONE);
  const items: TodoItem[] = [
    {
      id: 'mock-1',
      source: 'mock',
      title: 'Review Q1 household budget and electricity contract renewal',
      tag: 'FINANCE · HIGH',
      priority: 'high',
      isCompleted: false,
      dueDate: isoDate,
      sortOrder: 1,
    },
    {
      id: 'mock-2',
      source: 'mock',
      title: 'Pick up running shoes from the repair shop before 18:00',
      tag: 'ERRAND · TODAY',
      priority: 'normal',
      isCompleted: false,
      dueDate: isoDate,
      sortOrder: 2,
    },
    {
      id: 'mock-3',
      source: 'mock',
      title: 'Confirm Kyoto hotel booking dates for February',
      tag: 'PERSONAL',
      priority: 'normal',
      isCompleted: false,
      dueDate: isoDate,
      sortOrder: 3,
    },
    {
      id: 'mock-4',
      source: 'mock',
      title: 'Book winter tire inspection for next week',
      tag: 'DONE · 06:15',
      priority: 'low',
      isCompleted: true,
      completedLabel: '06:15',
      dueDate: isoDate,
      sortOrder: 4,
    },
    {
      id: 'mock-5',
      source: 'mock',
      title: 'Order dark roast beans from Kaffa Roastery',
      tag: 'DONE · YESTERDAY',
      priority: 'low',
      isCompleted: true,
      completedLabel: 'YESTERDAY',
      dueDate: isoDate,
      sortOrder: 5,
    },
  ];

  return {
    items,
    source: 'mock',
    externalUrl: null,
    isMock: true,
  };
}

export function getMockTraining(prefs: UserPreferences): TrainingBriefing {
  return {
    title: '5 × 4 min @ 4:05 /km (90s jog)',
    focus: 'Threshold Intervals',
    scheduledTime: '17:30',
    durationMinutes: 55,
    notes:
      '12 min warm-up + 5 threshold blocks on indoor track or cleared coastal path. Target HR 164-172 bpm.',
    readinessScore: 86,
    weekLabel: 'WEEK 11 · BUILD',
    metrics: [
      { label: 'VOLUME', value: '11.4 km' },
      { label: 'HRV', value: '68 ms' },
      { label: 'SLEEP', value: '7h 42m' },
    ],
    dashboardUrl: prefs.trainingDashboardUrl || 'https://training.example.com',
    source: 'mock',
    isMock: true,
  };
}

export function getMockCalendarMeetings(now: Date = new Date()): CalendarMeeting[] {
  const p = getLocalDateParts(now, HELSINKI_TIMEZONE);
  const make = (
    id: string,
    title: string,
    sh: number,
    sm: number,
    eh: number,
    em: number,
    joinUrl: string | null,
    joinLabel: string | null,
    location: string | null
  ): CalendarMeeting => {
    const start = localDateTimeToUtc(p.year, p.month, p.day, sh, sm, HELSINKI_TIMEZONE);
    const end = localDateTimeToUtc(p.year, p.month, p.day, eh, em, HELSINKI_TIMEZONE);
    const mins = Math.max(15, Math.round((end.getTime() - start.getTime()) / 60_000));
    return {
      id,
      title,
      startTime: start.toISOString(),
      endTime: end.toISOString(),
      startLabel: `${String(sh).padStart(2, '0')}:${String(sm).padStart(2, '0')}`,
      endLabel: `${String(eh).padStart(2, '0')}:${String(em).padStart(2, '0')}`,
      durationLabel: `${mins}M`,
      location,
      joinUrl,
      joinLabel,
      isAllDay: false,
    };
  };

  return [
    make(
      'meet-1',
      'Weekly Planning Check-in',
      9,
      30,
      10,
      0,
      'https://meet.google.com/new',
      'MEET',
      'Video Call'
    ),
    make(
      'meet-2',
      'Coffee & Project Catch-up',
      13,
      0,
      13,
      45,
      null,
      null,
      'Punavuori'
    ),
    make(
      'meet-3',
      'Quarterly Review Call',
      15,
      30,
      16,
      0,
      'https://zoom.us',
      'ZOOM',
      'Video Call'
    ),
  ];
}

export function getMockGmailThreads(): GmailThreadItem[] {
  return [
    {
      id: 'thread-1',
      senderName: 'Hotel Granvia Kyoto',
      senderEmail: 'reservations@example.jp',
      subject: 'Confirmation request for your February arrival time',
      snippet: 'Please confirm your estimated check-in window so we can prepare your room early.',
      receivedLabel: '05:42',
      threadUrl: 'https://mail.google.com/mail/u/0/#inbox',
      isUnread: true,
      isStarred: true,
    },
    {
      id: 'thread-2',
      senderName: 'Nordic Running Club',
      senderEmail: 'club@example.fi',
      subject: 'Indoor track lane schedule updated for Thursday evening',
      snippet: 'Threshold groups will start in lane 3 from 17:30. Warm-up corridor opens at 17:10.',
      receivedLabel: 'YESTERDAY',
      threadUrl: 'https://mail.google.com/mail/u/0/#inbox',
      isUnread: true,
      isStarred: false,
    },
  ];
}

export function getMockNews(now: Date = new Date()): NewsBriefing {
  const ago = (minutes: number) => {
    const d = new Date(now.getTime() - minutes * 60_000);
    return {
      publishedAt: d.toISOString(),
      publishedLabel: formatLocalTime(d, HELSINKI_TIMEZONE),
      relativeTime: formatRelativeTime(d, now),
    };
  };

  const leadStory = {
    id: 'lead-mock-1',
    region: 'world' as const,
    sourceName: 'MIT Technology Review',
    shortSource: 'MIT Tech Review',
    title: 'Next-generation reasoning models shift focus toward low-latency local inference',
    summary:
      'Hardware vendors and open-weight labs are pairing quantized models with dedicated memory bandwidth to run responsive AI workflows outside hyperscale clusters.',
    url: 'https://www.technologyreview.com',
    ...ago(26),
  };

  const leadHighlights = [
    {
      id: 'lead-mock-2',
      region: 'world' as const,
      sourceName: 'Ars Technica',
      shortSource: 'Ars Technica',
      title: 'European fabs expand silicon photonics packaging lines for AI interconnects',
      summary:
        'New optical chip-to-chip links target major reductions in data center energy consumption.',
      url: 'https://arstechnica.com',
      ...ago(54),
    },
    {
      id: 'lead-mock-3',
      region: 'world' as const,
      sourceName: 'TechCrunch',
      shortSource: 'TechCrunch',
      title: 'Nordic robotics startups raise fresh funding for cold-weather autonomous inspection',
      summary:
        'Field systems are being deployed along wind corridors and winter rail switches.',
      url: 'https://techcrunch.com',
      ...ago(82),
    },
  ];

  return {
    fetchedAt: now.toISOString(),
    isMock: true,
    leadStory,
    leadHighlights,
    regions: {
      finland: [
        {
          id: 'fi-1',
          region: 'finland',
          sourceName: 'Yle News',
          shortSource: 'Yle',
          title: 'Wind capacity across Ostrobothnia steadies morning grid',
          summary:
            'Fingrid reports high coastal output keeping daytime wholesale tariffs below winter averages.',
          url: 'https://yle.fi/news',
          ...ago(32),
        },
        {
          id: 'fi-2',
          region: 'finland',
          sourceName: 'Helsingin Sanomat',
          shortSource: 'HS',
          title: 'Helsinki expands winter rail maintenance ahead of solstice freeze',
          summary:
            'Commuter lines add heated switch inspections across Pasila and Leppavaara corridors.',
          url: 'https://www.hs.fi',
          ...ago(58),
        },
        {
          id: 'fi-3',
          region: 'finland',
          sourceName: 'Yle News',
          shortSource: 'Yle',
          title: 'Baltic ferry operators adjust schedules for moderate northern swell',
          summary: 'Morning departures between Helsinki and Tallinn remain on time with slight delays.',
          url: 'https://yle.fi/news',
          ...ago(94),
        },
        {
          id: 'fi-4',
          region: 'finland',
          sourceName: 'Helsingin Sanomat',
          shortSource: 'HS',
          title: 'District heating storage projects accelerate across Uusimaa municipalities',
          summary: 'New thermal cavern sites aim to flatten seasonal winter demand spikes.',
          url: 'https://www.hs.fi',
          ...ago(135),
        },
      ],
      europe: [
        {
          id: 'eu-1',
          region: 'europe',
          sourceName: 'Politico Europe',
          shortSource: 'Politico',
          title: 'Brussels finalises cross-border 15-minute electricity settlement rules',
          summary:
            'Member states align on intraday balancing windows to integrate intermittent renewables.',
          url: 'https://www.politico.eu',
          ...ago(44),
        },
        {
          id: 'eu-2',
          region: 'europe',
          sourceName: 'Euronews',
          shortSource: 'Euronews',
          title: 'Eurozone industrial orders edge higher on Nordic clean-tech demand',
          summary:
            'Grid equipment and subsea cable manufacturers lead fourth-quarter export backlogs.',
          url: 'https://www.euronews.com',
          ...ago(76),
        },
        {
          id: 'eu-3',
          region: 'europe',
          sourceName: 'BBC Europe',
          shortSource: 'BBC',
          title: 'Alpine rail corridors test upgraded overnight sleeper rolling stock',
          summary: 'New cabin layouts target higher cross-border passenger capacity next winter.',
          url: 'https://www.bbc.com/news/world/europe',
          ...ago(122),
        },
        {
          id: 'eu-4',
          region: 'europe',
          sourceName: 'Politico Europe',
          shortSource: 'Politico',
          title: 'EU semiconductor hubs coordinate packaging investments for 2027',
          summary: 'Consortium members expand photonics testing facilities across four capitals.',
          url: 'https://www.politico.eu',
          ...ago(180),
        },
      ],
      japan: [
        {
          id: 'jp-1',
          region: 'japan',
          sourceName: 'NHK World',
          shortSource: 'NHK',
          title: 'Bank of Japan signals steady policy path as Tokyo CPI moderates',
          summary:
            'Core inflation eases slightly in December, keeping the yen stable in early Asian trading.',
          url: 'https://www3.nhk.or.jp/nhkworld/',
          ...ago(51),
        },
        {
          id: 'jp-2',
          region: 'japan',
          sourceName: 'The Japan Times',
          shortSource: 'Japan Times',
          title: 'JR East tests autonomous winter track inspection units in Nagano',
          summary:
            'LiDAR-equipped railcars detect frost heave and overhead line wear before first morning service.',
          url: 'https://www.japantimes.co.jp',
          ...ago(98),
        },
        {
          id: 'jp-3',
          region: 'japan',
          sourceName: 'NHK World',
          shortSource: 'NHK',
          title: 'Hokkaido offshore wind transmission study enters final phase',
          summary: 'Grid planners outline high-voltage DC routes connecting northern generation south.',
          url: 'https://www3.nhk.or.jp/nhkworld/',
          ...ago(142),
        },
        {
          id: 'jp-4',
          region: 'japan',
          sourceName: 'The Japan Times',
          shortSource: 'Japan Times',
          title: 'Kyoto expands early-morning transit guidance for winter visitors',
          summary: 'Updated digital signage redirects bus demand toward subway interchange nodes.',
          url: 'https://www.japantimes.co.jp',
          ...ago(195),
        },
      ],
      world: [
        {
          id: 'wd-1',
          region: 'world',
          sourceName: 'Reuters',
          shortSource: 'Reuters',
          title: 'Global shipping corridors report smoother year-end container turnarounds',
          summary:
            'Port congestion indices fall to a 14-month low across Northern European and East Asian hubs.',
          url: 'https://www.reuters.com',
          ...ago(39),
        },
        {
          id: 'wd-2',
          region: 'world',
          sourceName: 'Associated Press',
          shortSource: 'AP',
          title: 'Astronomers mark winter solstice with new Arctic observatory array',
          summary:
            'High-latitude radio dishes begin continuous polar sky mapping during peak winter darkness.',
          url: 'https://apnews.com',
          ...ago(84),
        },
        {
          id: 'wd-3',
          region: 'world',
          sourceName: 'BBC World',
          shortSource: 'BBC',
          title: 'Subsea fiber capacity between Europe and Asia reaches new milestone',
          summary: 'Redundant northern and southern routes cut average round-trip latency across hubs.',
          url: 'https://www.bbc.com/news/world',
          ...ago(129),
        },
        {
          id: 'wd-4',
          region: 'world',
          sourceName: 'The Guardian',
          shortSource: 'Guardian',
          title: 'Battery recycling plants scale up cathode recovery for grid storage',
          summary: 'Industrial facilities report higher purity yields on retired EV lithium packs.',
          url: 'https://www.theguardian.com/world',
          ...ago(168),
        },
      ],
    },
  };
}

const PRESET_MOCK_QUOTES: Record<
  string,
  { price: number; currency: string; changePercent: number; sparkline: number[] }
> = {
  OMXH25: { price: 4682.15, currency: '', changePercent: 0.64, sparkline: [4648, 4656, 4651, 4668, 4665, 4675, 4682] },
  STOXX600: { price: 524.9, currency: '', changePercent: 0.38, sparkline: [522.1, 522.8, 523.5, 523.1, 524.2, 524.4, 524.9] },
  N225: { price: 39140.5, currency: '', changePercent: -0.22, sparkline: [39280, 39250, 39290, 39205, 39215, 39165, 39140] },
  SPX: { price: 6042.3, currency: '', changePercent: 0.81, sparkline: [5990, 6002, 6008, 6021, 6019, 6034, 6042] },
  'NOKIA.HE': { price: 4.28, currency: 'EUR', changePercent: 1.42, sparkline: [4.19, 4.21, 4.23, 4.24, 4.26, 4.27, 4.28] },
  'KNEBV.HE': { price: 49.12, currency: 'EUR', changePercent: -0.45, sparkline: [49.45, 49.38, 49.4, 49.28, 49.22, 49.24, 49.12] },
  NVDA: { price: 141.6, currency: 'USD', changePercent: 2.14, sparkline: [137.8, 138.6, 138.2, 139.8, 140.5, 141.1, 141.6] },
  '7203.T': { price: 2845, currency: 'JPY', changePercent: 0.52, sparkline: [2824, 2828, 2826, 2834, 2838, 2842, 2845] },
  'FORTUM.HE': { price: 14.32, currency: 'EUR', changePercent: 0.91, sparkline: [14.12, 14.16, 14.15, 14.21, 14.25, 14.28, 14.32] },
  'SAMPO.HE': { price: 41.88, currency: 'EUR', changePercent: 0.48, sparkline: [41.6, 41.65, 41.7, 41.68, 41.75, 41.82, 41.88] },
  'NESTE.HE': { price: 13.74, currency: 'EUR', changePercent: -0.86, sparkline: [13.92, 13.88, 13.9, 13.84, 13.79, 13.77, 13.74] },
  'NDA-FI.HE': { price: 11.24, currency: 'EUR', changePercent: 0.36, sparkline: [11.18, 11.19, 11.21, 11.2, 11.22, 11.23, 11.24] },
  AAPL: { price: 248.35, currency: 'USD', changePercent: 0.55, sparkline: [246.4, 246.9, 247.1, 247.4, 247.8, 248.0, 248.35] },
  MSFT: { price: 446.8, currency: 'USD', changePercent: 0.72, sparkline: [443.1, 443.8, 444.5, 444.9, 445.6, 446.1, 446.8] },
  'EUR/USD': { price: 1.0482, currency: '', changePercent: 0.14, sparkline: [1.0462, 1.0468, 1.0465, 1.0472, 1.0475, 1.0479, 1.0482] },
  'BTC-USD': { price: 96420, currency: 'USD', changePercent: 1.85, sparkline: [94200, 94650, 95100, 94800, 95550, 96020, 96420] },
};

function seededRandom(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h += 0x6d2b79f5;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function formatMarketPrice(price: number, currency: string): string {
  const isFx = price > 0.5 && price < 2.5 && currency === '';
  const maxDigits = isFx ? 4 : 2;
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: currency === 'JPY' ? 0 : isFx ? 4 : 2,
    maximumFractionDigits: currency === 'JPY' ? 0 : maxDigits,
  }).format(price);

  if (currency === 'EUR') return `€${formatted}`;
  if (currency === 'USD') return `$${formatted}`;
  if (currency === 'JPY') return `¥${formatted}`;
  if (currency === 'GBP') return `£${formatted}`;
  if (currency === 'GBp' || currency === 'GBX') return `${formatted}p`;
  if (currency === 'SEK' || currency === 'DKK' || currency === 'NOK') return `${formatted} kr`;
  if (currency === 'CHF') return `CHF ${formatted}`;
  return formatted;
}

export function getMockMarketQuote(ticker: TickerConfig): MarketQuote {
  const preset = PRESET_MOCK_QUOTES[ticker.symbol.toUpperCase()];
  if (preset) {
    return {
      symbol: ticker.symbol,
      yahooSymbol: ticker.yahooSymbol,
      name: ticker.name,
      exchange: ticker.exchange,
      price: preset.price,
      currency: preset.currency,
      formattedPrice: formatMarketPrice(preset.price, preset.currency),
      changePercent: preset.changePercent,
      sparkline: preset.sparkline,
      isPositive: preset.changePercent >= 0,
      isMock: true,
    };
  }

  const rng = seededRandom(ticker.symbol.toUpperCase());
  const basePrice = Math.round((12 + rng() * 320) * 100) / 100;
  const changePercent = Math.round((rng() * 4.4 - 1.8) * 100) / 100;
  const currency = ticker.symbol.endsWith('.HE')
    ? 'EUR'
    : ticker.symbol.endsWith('.T')
      ? 'JPY'
      : 'USD';

  const sparkline: number[] = [];
  let cursor = basePrice * (1 - changePercent / 100);
  for (let i = 0; i < 6; i++) {
    sparkline.push(Math.round(cursor * 100) / 100);
    cursor += (basePrice - cursor) * 0.35 + (rng() - 0.5) * basePrice * 0.012;
  }
  sparkline.push(basePrice);

  return {
    symbol: ticker.symbol,
    yahooSymbol: ticker.yahooSymbol,
    name: ticker.name,
    exchange: ticker.exchange,
    price: basePrice,
    currency,
    formattedPrice: formatMarketPrice(basePrice, currency),
    changePercent,
    sparkline,
    isPositive: changePercent >= 0,
    isMock: true,
  };
}
