import 'server-only';
import { HELSINKI_TIMEZONE, getIntegrationEnvDefaults, isModuleMock } from '@/lib/config';
import { getMockTraining } from '@/lib/mocks/morningData';
import { createClient } from '@/lib/supabase/server';
import { getLocalDateParts } from '@/lib/time';
import type { TrainingBriefing, TrainingMetric, UserPreferences } from '@/types/briefing';

export interface SportsPlanRow {
  start_date: string;
  end_date: string;
  plan?: {
    days?: Array<{
      date?: string;
      weekday?: string;
      is_rest_day?: boolean;
      sessions?: Array<{
        sport?: string;
        title?: string;
        intensity?: string;
        duration_min?: number;
        description?: string;
        structure?: string[];
        zone?: string;
      }>;
    }>;
  } | null;
}

export interface GarminDailyRow {
  date: string;
  data?: {
    hrv_ms?: number;
    sleep_hours?: number;
    sleep_score?: number;
    body_battery_high?: number;
    resting_hr_bpm?: number;
  } | null;
}

export interface SportsActivityRow {
  name?: string | null;
  type?: string | null;
  start_date_local?: string | null;
  distance?: number | null;
  moving_time?: number | null;
  average_heartrate?: number | null;
}

function titleCase(str: string): string {
  return str
    .replace(/[_-]+/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatDurationHm(totalSeconds: number): string {
  const mins = Math.max(0, Math.round(totalSeconds / 60));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

function formatSleepHours(hours: number): string {
  const totalMins = Math.max(0, Math.round(hours * 60));
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

/**
 * Pure helper (exported for unit tests): builds a TrainingBriefing from
 * sports_dashboard plans, daily biometric history, and recent activities.
 */
export function buildTrainingFromSportsDashboard(input: {
  plans: SportsPlanRow[];
  garmin: GarminDailyRow[];
  activities: SportsActivityRow[];
  todayIso: string;
  dashboardUrl: string;
}): TrainingBriefing {
  const { plans, garmin, activities, todayIso, dashboardUrl } = input;

  const latestGarmin = garmin.find((g) => g.data)?.data ?? null;
  const totalMovingSec = activities.reduce(
    (acc, act) => acc + (typeof act.moving_time === 'number' ? act.moving_time : 0),
    0
  );

  const metrics: TrainingMetric[] = [];
  if (totalMovingSec > 0) {
    metrics.push({ label: '7D VOLUME', value: formatDurationHm(totalMovingSec) });
  }
  if (typeof latestGarmin?.hrv_ms === 'number' && Number.isFinite(latestGarmin.hrv_ms)) {
    metrics.push({ label: 'HRV', value: `${Math.round(latestGarmin.hrv_ms)} ms` });
  }
  if (
    typeof latestGarmin?.sleep_hours === 'number' &&
    Number.isFinite(latestGarmin.sleep_hours)
  ) {
    metrics.push({ label: 'SLEEP', value: formatSleepHours(latestGarmin.sleep_hours) });
  }

  const rawReadiness =
    typeof latestGarmin?.sleep_score === 'number'
      ? latestGarmin.sleep_score
      : typeof latestGarmin?.body_battery_high === 'number'
        ? latestGarmin.body_battery_high
        : null;
  const readinessScore =
    rawReadiness !== null && Number.isFinite(rawReadiness)
      ? Math.max(0, Math.min(100, Math.round(rawReadiness)))
      : null;

  // 1. Find today's scheduled plan day
  let matchedDay: NonNullable<SportsPlanRow['plan']>['days'] extends Array<infer D> | undefined
    ? D | null
    : never = null;
  let matchedPlan: SportsPlanRow | null = null;

  for (const planRow of plans) {
    const days = planRow.plan?.days ?? [];
    const hit = days.find((d) => d.date === todayIso);
    if (hit) {
      matchedDay = hit;
      matchedPlan = planRow;
      break;
    }
  }

  const weekLabel = matchedPlan
    ? `PLAN · ${matchedPlan.start_date.slice(5)} TO ${matchedPlan.end_date.slice(5)}`
    : garmin[0]?.date
      ? `UPDATED ${garmin[0].date.slice(5)}`
      : null;

  if (matchedDay) {
    const sessions = matchedDay.sessions ?? [];
    if (sessions.length > 0) {
      const primary = sessions[0];
      const focus =
        [primary.sport, primary.intensity]
          .filter((v): v is string => Boolean(v && v.trim()))
          .map(titleCase)
          .join(' · ') || 'Training';
      const extraNote =
        sessions.length > 1 && sessions[1].title
          ? ` Also scheduled: ${sessions[1].title}.`
          : '';
      const baseNotes =
        primary.description?.trim() ||
        (primary.structure ?? []).slice(0, 2).join(' · ');

      return {
        title: primary.title || 'Scheduled Session',
        focus,
        scheduledTime: null,
        durationMinutes:
          typeof primary.duration_min === 'number' ? primary.duration_min : null,
        notes: `${baseNotes}${extraNote}`.trim(),
        readinessScore,
        weekLabel,
        metrics,
        dashboardUrl,
        source: 'supabase',
        isMock: false,
      };
    }

    if (matchedDay.is_rest_day) {
      return {
        title: 'Rest & Recovery Day',
        focus: 'Active Recovery',
        scheduledTime: null,
        durationMinutes: null,
        notes:
          'Scheduled recovery day. Keep movement light and focus on sleep and mobility.',
        readinessScore,
        weekLabel,
        metrics,
        dashboardUrl,
        source: 'supabase',
        isMock: false,
      };
    }
  }

  // 2. Otherwise show today's completed activity if logged
  const todayActivity = activities.find((a) =>
    (a.start_date_local || '').startsWith(todayIso)
  );
  if (todayActivity) {
    const distKm =
      typeof todayActivity.distance === 'number' && todayActivity.distance > 100
        ? `${(todayActivity.distance / 1000).toFixed(1)} km`
        : null;
    const avgHr =
      typeof todayActivity.average_heartrate === 'number'
        ? `Avg HR ${Math.round(todayActivity.average_heartrate)} bpm`
        : null;
    const detail = [distKm, avgHr].filter(Boolean).join(' · ');

    return {
      title: todayActivity.name || titleCase(todayActivity.type || 'Workout'),
      focus: `${titleCase(todayActivity.type || 'Training')} · Completed`,
      scheduledTime: null,
      durationMinutes:
        typeof todayActivity.moving_time === 'number'
          ? Math.max(1, Math.round(todayActivity.moving_time / 60))
          : null,
      notes: detail || 'Logged earlier today.',
      readinessScore,
      weekLabel,
      metrics,
      dashboardUrl,
      source: 'supabase',
      isMock: false,
    };
  }

  // 3. Calm open-day fallback with live biometrics
  return {
    title: 'No Session Planned',
    focus: 'Open Day',
    scheduledTime: null,
    durationMinutes: null,
    notes:
      'No workout scheduled for today. Open your training dashboard to plan or log a session.',
    readinessScore,
    weekLabel,
    metrics,
    dashboardUrl,
    source: 'supabase',
    isMock: false,
  };
}

export async function fetchTrainingBriefing(
  prefs: UserPreferences,
  now: Date = new Date()
): Promise<TrainingBriefing> {
  if (isModuleMock('training')) {
    return getMockTraining(prefs);
  }

  const env = getIntegrationEnvDefaults();
  const dashboardUrl = prefs.trainingDashboardUrl || env.trainingDashboardUrl;

  if (env.trainingWebhookUrl) {
    const res = await fetch(env.trainingWebhookUrl, {
      next: { revalidate: 600 },
      signal: AbortSignal.timeout(6000),
    });
    if (res.ok) {
      const payload = (await res.json()) as Partial<TrainingBriefing>;
      return {
        title: payload.title || 'Scheduled Session',
        focus: payload.focus || 'Training',
        scheduledTime: payload.scheduledTime ?? null,
        durationMinutes: payload.durationMinutes ?? null,
        notes: payload.notes || 'Synced from your training schedule.',
        readinessScore: payload.readinessScore ?? null,
        weekLabel: payload.weekLabel ?? null,
        metrics: Array.isArray(payload.metrics) ? payload.metrics : [],
        dashboardUrl: payload.dashboardUrl || dashboardUrl,
        source: 'webhook',
        isMock: false,
      };
    }
  }

  const supabase = await createClient();
  if (!supabase) {
    return getMockTraining(prefs);
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      title: 'No session loaded',
      focus: 'Sign in to sync',
      scheduledTime: null,
      durationMinutes: null,
      notes: 'Sign in to load today’s workout, or open your training dashboard directly.',
      readinessScore: null,
      weekLabel: null,
      metrics: [],
      dashboardUrl,
      source: 'supabase',
      isMock: false,
    };
  }

  const today = getLocalDateParts(now, HELSINKI_TIMEZONE).isoDate;
  const sevenDaysAgoIso = new Date(now.getTime() - 7 * 86_400_000).toISOString();

  // Check sports_dashboard schema first for live plans, biometrics, and activities
  try {
    const sportsDb = supabase.schema('sports_dashboard');
    const [plansRes, garminRes, activitiesRes] = await Promise.allSettled([
      sportsDb
        .from('training_plans')
        .select('start_date, end_date, plan, generated_at')
        .eq('user_id', user.id)
        .order('end_date', { ascending: false })
        .order('generated_at', { ascending: false })
        .limit(3),
      sportsDb
        .from('garmin_daily_history')
        .select('date, data')
        .eq('user_id', user.id)
        .order('date', { ascending: false })
        .limit(2),
      sportsDb
        .from('activities')
        .select('name, type, start_date_local, distance, moving_time, average_heartrate')
        .eq('user_id', user.id)
        .gte('start_date', sevenDaysAgoIso)
        .order('start_date', { ascending: false })
        .limit(30),
    ]);

    const plans =
      plansRes.status === 'fulfilled' && !plansRes.value.error
        ? ((plansRes.value.data ?? []) as SportsPlanRow[])
        : [];
    const garmin =
      garminRes.status === 'fulfilled' && !garminRes.value.error
        ? ((garminRes.value.data ?? []) as GarminDailyRow[])
        : [];
    const activities =
      activitiesRes.status === 'fulfilled' && !activitiesRes.value.error
        ? ((activitiesRes.value.data ?? []) as SportsActivityRow[])
        : [];

    if (plans.length > 0 || garmin.length > 0 || activities.length > 0) {
      return buildTrainingFromSportsDashboard({
        plans,
        garmin,
        activities,
        todayIso: today,
        dashboardUrl,
      });
    }
  } catch {
    // Fall through cleanly to morning_brief.training_sessions
  }

  const { data, error } = await supabase
    .from('training_sessions')
    .select('*')
    .eq('user_id', user.id)
    .eq('session_date', today)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error('Unable to load training schedule right now.');
  }

  if (!data) {
    return {
      title: 'Rest / Recovery Day',
      focus: 'Active Recovery',
      scheduledTime: null,
      durationMinutes: null,
      notes:
        'No workout scheduled for today. Light mobility or a coastal walk keeps the streak calm.',
      readinessScore: null,
      weekLabel: null,
      metrics: [],
      dashboardUrl,
      source: 'supabase',
      isMock: false,
    };
  }

  const rawMetrics = (data.metrics || {}) as Record<string, unknown>;
  const metrics: TrainingMetric[] = Object.entries(rawMetrics)
    .slice(0, 3)
    .map(([k, v]) => ({
      label: k.toUpperCase(),
      value: String(v),
    }));

  if (metrics.length === 0 && data.duration_minutes) {
    metrics.push({ label: 'DURATION', value: `${data.duration_minutes} min` });
  }

  return {
    title: String(data.title),
    focus: data.focus ? String(data.focus) : 'Training',
    scheduledTime: data.scheduled_time ? String(data.scheduled_time) : null,
    durationMinutes: data.duration_minutes ? Number(data.duration_minutes) : null,
    notes: data.notes ? String(data.notes) : '',
    readinessScore:
      typeof data.readiness_score === 'number' ? data.readiness_score : null,
    weekLabel: data.week_label ? String(data.week_label) : null,
    metrics,
    dashboardUrl: data.external_url ? String(data.external_url) : dashboardUrl,
    source: 'supabase',
    isMock: false,
  };
}
