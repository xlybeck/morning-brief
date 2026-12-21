import 'server-only';
import { HELSINKI_TIMEZONE, getIntegrationEnvDefaults, isMockMode } from '@/lib/config';
import { getMockTraining } from '@/lib/mocks/morningData';
import { createClient } from '@/lib/supabase/server';
import { getLocalDateParts } from '@/lib/time';
import type { TrainingBriefing, TrainingMetric, UserPreferences } from '@/types/briefing';

export async function fetchTrainingBriefing(
  prefs: UserPreferences,
  now: Date = new Date()
): Promise<TrainingBriefing> {
  if (isMockMode()) {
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
        notes: payload.notes || 'Synced from your training webhook.',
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
      notes: 'Connect your account to pull today’s workout from Supabase, or open your training dashboard directly.',
      readinessScore: null,
      weekLabel: null,
      metrics: [],
      dashboardUrl,
      source: 'supabase',
      isMock: false,
    };
  }

  const today = getLocalDateParts(now, HELSINKI_TIMEZONE).isoDate;
  const { data, error } = await supabase
    .from('training_sessions')
    .select('*')
    .eq('user_id', user.id)
    .eq('session_date', today)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  if (!data) {
    return {
      title: 'Rest / Recovery Day',
      focus: 'Active Recovery',
      scheduledTime: null,
      durationMinutes: null,
      notes: 'No workout scheduled in Supabase for today. Light mobility or a coastal walk keeps the streak calm.',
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
