import 'server-only';
import { cookies } from 'next/headers';
import { HELSINKI_TIMEZONE, isModuleMock } from '@/lib/config';
import { decryptToken, encryptToken } from '@/lib/crypto';
import { getMockCalendarMeetings, getMockGmailThreads } from '@/lib/mocks/morningData';
import { createClient } from '@/lib/supabase/server';
import { formatLocalTime, getLocalDateParts, localDateTimeToUtc } from '@/lib/time';
import type {
  CalendarMeeting,
  GmailThreadItem,
  WorkspaceBriefing,
  WorkspaceCalendarBriefing,
  WorkspaceConnectionHealth,
  WorkspaceDisconnectReason,
  WorkspaceGmailBriefing,
} from '@/types/briefing';

export const GOOGLE_ACCESS_COOKIE = 'mb_google_access';
const GOOGLE_WORKSPACE_SCOPES =
  'https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/calendar.readonly';
const TOKEN_REFRESH_BUFFER_MS = 3 * 60_000;

interface StoredOAuthRow {
  encrypted_access_token: string;
  encrypted_refresh_token: string | null;
  scopes: string | null;
  expires_at: string | null;
  updated_at?: string | null;
}

export type TokenResolution =
  | {
      status: 'ok';
      token: string;
      hasRefreshToken: boolean;
      source: 'db' | 'refreshed' | 'cookie';
    }
  | {
      status: 'disconnected';
      reason: WorkspaceDisconnectReason;
    }
  | {
      status: 'error';
      message: string;
    };

// Single-flight refresh deduplication per user ID
const inflightRefreshes = new Map<string, Promise<TokenResolution>>();

function hasValidEncryptionKey(): boolean {
  return /^[0-9a-fA-F]{64}$/.test(process.env.TOKEN_ENCRYPTION_KEY ?? '');
}

function hasGoogleOAuthClientConfig(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

async function readCookieAccessToken(): Promise<string | null> {
  try {
    const cookieStore = await cookies();
    return cookieStore.get(GOOGLE_ACCESS_COOKIE)?.value || null;
  } catch {
    return null;
  }
}

async function clearStoredOAuthToken(
  supabase: NonNullable<Awaited<ReturnType<typeof createClient>>>
): Promise<void> {
  try {
    await supabase.rpc('delete_google_oauth_token');
  } catch {
    // Best-effort cleanup
  }
}

async function refreshWithGoogle(
  supabase: NonNullable<Awaited<ReturnType<typeof createClient>>>,
  refreshToken: string
): Promise<TokenResolution> {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    return { status: 'disconnected', reason: 'needs_config' };
  }

  try {
    const refreshRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
      }),
      signal: AbortSignal.timeout(7000),
    });

    if (refreshRes.ok) {
      const refreshed = (await refreshRes.json()) as {
        access_token: string;
        expires_in?: number;
        refresh_token?: string;
        scope?: string;
      };
      const newExpiresAt = new Date(
        Date.now() + (refreshed.expires_in ?? 3600) * 1000
      ).toISOString();

      if (hasValidEncryptionKey()) {
        try {
          await supabase.rpc('upsert_google_oauth_token', {
            p_encrypted_access_token: encryptToken(refreshed.access_token),
            p_encrypted_refresh_token: refreshed.refresh_token
              ? encryptToken(refreshed.refresh_token)
              : null,
            p_scopes: refreshed.scope ?? GOOGLE_WORKSPACE_SCOPES,
            p_expires_at: newExpiresAt,
          });
        } catch (err) {
          console.error('[googleWorkspace] failed to persist refreshed token:', err);
        }
      }

      return {
        status: 'ok',
        token: refreshed.access_token,
        hasRefreshToken: true,
        source: 'refreshed',
      };
    }

    let oauthError = '';
    try {
      const errBody = (await refreshRes.json()) as { error?: string };
      oauthError = errBody.error ?? '';
    } catch {
      oauthError = '';
    }

    if (
      refreshRes.status === 400 &&
      (oauthError === 'invalid_grant' || oauthError === 'unauthorized_client')
    ) {
      await clearStoredOAuthToken(supabase);
      return { status: 'disconnected', reason: 'expired' };
    }

    return {
      status: 'error',
      message: 'Unable to reach your calendar and mail right now.',
    };
  } catch {
    return {
      status: 'error',
      message: 'Unable to reach your calendar and mail right now.',
    };
  }
}

export async function resolveGoogleAccessToken(options?: {
  forceRefresh?: boolean;
}): Promise<TokenResolution> {
  const forceRefresh = options?.forceRefresh ?? false;
  const supabase = await createClient();
  if (!supabase) return { status: 'disconnected', reason: 'not_connected' };

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { status: 'disconnected', reason: 'not_connected' };

  const run = async (): Promise<TokenResolution> => {
    if (hasValidEncryptionKey()) {
      const { data: rows, error } = await supabase.rpc('get_google_oauth_token');
      const tokenRow =
        !error && Array.isArray(rows) && rows.length > 0
          ? (rows[0] as StoredOAuthRow)
          : null;

      if (tokenRow) {
        let accessToken: string | null = null;
        try {
          accessToken = decryptToken(tokenRow.encrypted_access_token);
        } catch {
          await clearStoredOAuthToken(supabase);
          return { status: 'disconnected', reason: 'expired' };
        }

        const expiresAtMs = tokenRow.expires_at
          ? new Date(tokenRow.expires_at).getTime()
          : 0;
        const isFresh = expiresAtMs > Date.now() + TOKEN_REFRESH_BUFFER_MS;

        if (!forceRefresh && isFresh && accessToken) {
          return {
            status: 'ok',
            token: accessToken,
            hasRefreshToken: Boolean(tokenRow.encrypted_refresh_token),
            source: 'db',
          };
        }

        if (tokenRow.encrypted_refresh_token) {
          if (!hasGoogleOAuthClientConfig()) {
            if (!forceRefresh) {
              const cookieToken = await readCookieAccessToken();
              if (cookieToken) {
                return {
                  status: 'ok',
                  token: cookieToken,
                  hasRefreshToken: false,
                  source: 'cookie',
                };
              }
            }
            return { status: 'disconnected', reason: 'needs_config' };
          }

          let refreshToken: string;
          try {
            refreshToken = decryptToken(tokenRow.encrypted_refresh_token);
          } catch {
            await clearStoredOAuthToken(supabase);
            return { status: 'disconnected', reason: 'expired' };
          }

          return refreshWithGoogle(supabase, refreshToken);
        }
      }
    }

    if (!forceRefresh) {
      const cookieToken = await readCookieAccessToken();
      if (cookieToken) {
        return {
          status: 'ok',
          token: cookieToken,
          hasRefreshToken: false,
          source: 'cookie',
        };
      }
    }

    return { status: 'disconnected', reason: 'not_connected' };
  };

  if (forceRefresh) {
    const existing = inflightRefreshes.get(user.id);
    if (existing) return existing;
    const promise = run().finally(() => {
      inflightRefreshes.delete(user.id);
    });
    inflightRefreshes.set(user.id, promise);
    return promise;
  }

  return run();
}

export async function getWorkspaceConnectionHealth(): Promise<WorkspaceConnectionHealth> {
  if (isModuleMock('workspace')) {
    return 'auto_sync';
  }

  const supabase = await createClient();
  if (!supabase) return 'disconnected';

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return 'disconnected';

  if (hasValidEncryptionKey()) {
    const { data: rows, error } = await supabase.rpc('get_google_oauth_token');
    const tokenRow =
      !error && Array.isArray(rows) && rows.length > 0
        ? (rows[0] as StoredOAuthRow)
        : null;

    if (tokenRow) {
      if (tokenRow.encrypted_refresh_token) {
        return hasGoogleOAuthClientConfig() ? 'auto_sync' : 'needs_config';
      }

      const expiresAtMs = tokenRow.expires_at
        ? new Date(tokenRow.expires_at).getTime()
        : 0;
      if (expiresAtMs > Date.now() + TOKEN_REFRESH_BUFFER_MS) {
        return 'session_only';
      }
      return 'expired';
    }
  }

  const cookieToken = await readCookieAccessToken();
  if (cookieToken) return 'session_only';

  return 'disconnected';
}

function detectVideoJoin(event: {
  hangoutLink?: string;
  location?: string;
  description?: string;
  conferenceData?: { entryPoints?: Array<{ entryPointType?: string; uri?: string }> };
}): { url: string | null; label: string | null } {
  if (event.hangoutLink) {
    return { url: event.hangoutLink, label: 'MEET' };
  }

  const videoEntry = event.conferenceData?.entryPoints?.find(
    (e) => e.entryPointType === 'video' && e.uri
  );
  if (videoEntry?.uri) {
    const uri = videoEntry.uri;
    if (uri.includes('zoom.us')) return { url: uri, label: 'ZOOM' };
    if (uri.includes('teams.microsoft.com')) return { url: uri, label: 'TEAMS' };
    if (uri.includes('meet.google.com')) return { url: uri, label: 'MEET' };
    return { url: uri, label: 'JOIN' };
  }

  const blob = `${event.location || ''} ${event.description || ''}`;
  const meetMatch = blob.match(/https:\/\/meet\.google\.com\/[a-z0-9-]+/i);
  if (meetMatch) return { url: meetMatch[0], label: 'MEET' };
  const zoomMatch = blob.match(/https:\/\/[a-z0-9.-]*zoom\.us\/j\/[0-9]+[^\s"'<>]*/i);
  if (zoomMatch) return { url: zoomMatch[0], label: 'ZOOM' };
  const teamsMatch = blob.match(/https:\/\/teams\.microsoft\.com\/l\/meetup-join\/[^\s"'<>]*/i);
  if (teamsMatch) return { url: teamsMatch[0], label: 'TEAMS' };

  return { url: null, label: null };
}

async function fetchCalendarWithAuth(
  initialAuth: TokenResolution,
  now: Date,
  timezone: string,
  hasRetried = false
): Promise<WorkspaceCalendarBriefing> {
  if (initialAuth.status === 'disconnected') {
    return { status: 'disconnected', meetings: [], reason: initialAuth.reason };
  }
  if (initialAuth.status === 'error') {
    return { status: 'error', meetings: [], errorMessage: initialAuth.message };
  }

  const p = getLocalDateParts(now, timezone);
  const timeMin = localDateTimeToUtc(p.year, p.month, p.day, 0, 0, timezone).toISOString();
  const timeMax = localDateTimeToUtc(p.year, p.month, p.day, 23, 59, timezone).toISOString();

  const url = new URL('https://www.googleapis.com/calendar/v3/calendars/primary/events');
  url.searchParams.set('singleEvents', 'true');
  url.searchParams.set('orderBy', 'startTime');
  url.searchParams.set('timeMin', timeMin);
  url.searchParams.set('timeMax', timeMax);
  url.searchParams.set('maxResults', '12');

  const res = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${initialAuth.token}` },
    cache: 'no-store',
    signal: AbortSignal.timeout(7000),
  });

  if (res.status === 401) {
    if (!hasRetried && initialAuth.source !== 'refreshed') {
      const refreshed = await resolveGoogleAccessToken({ forceRefresh: true });
      if (refreshed.status === 'ok') {
        return fetchCalendarWithAuth(refreshed, now, timezone, true);
      }
      if (refreshed.status === 'disconnected') {
        return { status: 'disconnected', meetings: [], reason: refreshed.reason };
      }
      return { status: 'error', meetings: [], errorMessage: refreshed.message };
    }
    return { status: 'disconnected', meetings: [], reason: 'expired' };
  }

  if (res.status === 403) {
    return { status: 'disconnected', meetings: [], reason: 'insufficient_scope' };
  }

  if (!res.ok) {
    return {
      status: 'error',
      meetings: [],
      errorMessage: 'Unable to load today\u0027s calendar right now.',
    };
  }

  const data = (await res.json()) as {
    items?: Array<{
      id: string;
      summary?: string;
      location?: string;
      description?: string;
      hangoutLink?: string;
      conferenceData?: { entryPoints?: Array<{ entryPointType?: string; uri?: string }> };
      start?: { dateTime?: string; date?: string };
      end?: { dateTime?: string; date?: string };
    }>;
  };

  const meetings: CalendarMeeting[] = (data.items ?? []).map((ev) => {
    const isAllDay = !ev.start?.dateTime;
    const startIso = ev.start?.dateTime || `${ev.start?.date || p.isoDate}T00:00:00Z`;
    const endIso = ev.end?.dateTime || startIso;
    const mins = isAllDay
      ? 0
      : Math.max(
          15,
          Math.round((new Date(endIso).getTime() - new Date(startIso).getTime()) / 60_000)
        );
    const join = detectVideoJoin(ev);

    return {
      id: ev.id,
      title: ev.summary || '(No title)',
      startTime: startIso,
      endTime: endIso,
      startLabel: isAllDay ? 'ALL DAY' : formatLocalTime(startIso, timezone),
      endLabel: isAllDay ? '' : formatLocalTime(endIso, timezone),
      durationLabel: isAllDay ? 'DAY' : `${mins}M`,
      location: ev.location || null,
      joinUrl: join.url,
      joinLabel: join.label,
      isAllDay,
    };
  });

  return { status: 'connected', meetings };
}

export async function fetchTodayCalendar(
  now: Date = new Date(),
  timezone: string = HELSINKI_TIMEZONE
): Promise<WorkspaceCalendarBriefing> {
  if (isModuleMock('workspace')) {
    return { status: 'mock', meetings: getMockCalendarMeetings(now) };
  }

  const auth = await resolveGoogleAccessToken();
  return fetchCalendarWithAuth(auth, now, timezone);
}

function parseFromHeader(raw?: string): { name: string; email: string } {
  if (!raw) return { name: 'Unknown Sender', email: '' };
  const match = raw.match(/^(.*?)\s*<([^>]+)>$/);
  if (match) {
    return {
      name: match[1].replace(/^["']|["']$/g, '').trim() || match[2],
      email: match[2].trim(),
    };
  }
  return { name: raw.trim(), email: raw.trim() };
}

async function fetchGmailWithAuth(
  initialAuth: TokenResolution,
  timezone: string,
  hasRetried = false
): Promise<WorkspaceGmailBriefing> {
  if (initialAuth.status === 'disconnected') {
    return { status: 'disconnected', threads: [], reason: initialAuth.reason };
  }
  if (initialAuth.status === 'error') {
    return { status: 'error', threads: [], errorMessage: initialAuth.message };
  }

  const listUrl = new URL('https://gmail.googleapis.com/gmail/v1/users/me/threads');
  listUrl.searchParams.set(
    'q',
    'in:inbox (is:unread OR is:starred) (is:important OR label:CATEGORY_PERSONAL) -category:promotions -category:social newer_than:7d'
  );
  listUrl.searchParams.set('maxResults', '5');

  const listRes = await fetch(listUrl.toString(), {
    headers: { Authorization: `Bearer ${initialAuth.token}` },
    cache: 'no-store',
    signal: AbortSignal.timeout(7000),
  });

  if (listRes.status === 401) {
    if (!hasRetried && initialAuth.source !== 'refreshed') {
      const refreshed = await resolveGoogleAccessToken({ forceRefresh: true });
      if (refreshed.status === 'ok') {
        return fetchGmailWithAuth(refreshed, timezone, true);
      }
      if (refreshed.status === 'disconnected') {
        return { status: 'disconnected', threads: [], reason: refreshed.reason };
      }
      return { status: 'error', threads: [], errorMessage: refreshed.message };
    }
    return { status: 'disconnected', threads: [], reason: 'expired' };
  }

  if (listRes.status === 403) {
    return { status: 'disconnected', threads: [], reason: 'insufficient_scope' };
  }

  if (!listRes.ok) {
    return {
      status: 'error',
      threads: [],
      errorMessage: 'Unable to load priority messages right now.',
    };
  }

  const listData = (await listRes.json()) as {
    threads?: Array<{ id: string; snippet?: string }>;
  };
  const threadRefs = listData.threads ?? [];

  const detailResults = await Promise.allSettled(
    threadRefs.map(async (ref): Promise<GmailThreadItem | null> => {
      const detailUrl = new URL(
        `https://gmail.googleapis.com/gmail/v1/users/me/threads/${encodeURIComponent(ref.id)}`
      );
      detailUrl.searchParams.set('format', 'metadata');
      detailUrl.searchParams.append('metadataHeaders', 'From');
      detailUrl.searchParams.append('metadataHeaders', 'Subject');
      detailUrl.searchParams.append('metadataHeaders', 'Date');

      const dRes = await fetch(detailUrl.toString(), {
        headers: { Authorization: `Bearer ${initialAuth.token}` },
        cache: 'no-store',
        signal: AbortSignal.timeout(6000),
      });
      if (!dRes.ok) return null;

      const dData = (await dRes.json()) as {
        id: string;
        snippet?: string;
        messages?: Array<{
          snippet?: string;
          labelIds?: string[];
          payload?: { headers?: Array<{ name: string; value: string }> };
        }>;
      };
      const lastMsg = dData.messages?.[dData.messages.length - 1];
      const headers = lastMsg?.payload?.headers ?? [];
      const headerVal = (name: string) =>
        headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value;

      const from = parseFromHeader(headerVal('From'));
      const dateStr = headerVal('Date');
      const d = dateStr ? new Date(dateStr) : new Date();
      const todayIso = getLocalDateParts(new Date(), timezone).isoDate;
      const msgIso = Number.isNaN(d.getTime())
        ? todayIso
        : getLocalDateParts(d, timezone).isoDate;

      const labelIds = lastMsg?.labelIds ?? [];
      return {
        id: dData.id,
        senderName: from.name,
        senderEmail: from.email,
        subject: headerVal('Subject') || '(No subject)',
        snippet: (lastMsg?.snippet || ref.snippet || '').slice(0, 140),
        receivedLabel:
          msgIso === todayIso && !Number.isNaN(d.getTime())
            ? formatLocalTime(d, timezone)
            : 'EARLIER',
        threadUrl: `https://mail.google.com/mail/u/0/#inbox/${dData.id}`,
        isUnread: labelIds.includes('UNREAD'),
        isStarred: labelIds.includes('STARRED'),
      };
    })
  );

  const threads = detailResults
    .filter((r): r is PromiseFulfilledResult<GmailThreadItem | null> => r.status === 'fulfilled')
    .map((r) => r.value)
    .filter((t): t is GmailThreadItem => t !== null);

  return { status: 'connected', threads };
}

export async function fetchPriorityGmail(
  timezone: string = HELSINKI_TIMEZONE
): Promise<WorkspaceGmailBriefing> {
  if (isModuleMock('workspace')) {
    return { status: 'mock', threads: getMockGmailThreads() };
  }

  const auth = await resolveGoogleAccessToken();
  return fetchGmailWithAuth(auth, timezone);
}

function deriveHealth(
  auth: TokenResolution,
  calendar: WorkspaceCalendarBriefing,
  gmail: WorkspaceGmailBriefing
): WorkspaceConnectionHealth {
  const calReason = calendar.reason;
  const mailReason = gmail.reason;

  if (calReason === 'needs_config' || mailReason === 'needs_config') {
    return 'needs_config';
  }
  if (calReason === 'expired' || mailReason === 'expired') {
    return 'expired';
  }
  if (calendar.status === 'disconnected' && gmail.status === 'disconnected') {
    if (auth.status === 'disconnected' && auth.reason === 'needs_config') {
      return 'needs_config';
    }
    if (auth.status === 'disconnected' && auth.reason === 'expired') {
      return 'expired';
    }
    return 'disconnected';
  }
  if (auth.status === 'ok') {
    return auth.hasRefreshToken ? 'auto_sync' : 'session_only';
  }
  return 'disconnected';
}

export async function fetchWorkspaceBriefing(options?: {
  now?: Date;
  timezone?: string;
}): Promise<WorkspaceBriefing> {
  const now = options?.now ?? new Date();
  const timezone = options?.timezone ?? HELSINKI_TIMEZONE;

  if (isModuleMock('workspace')) {
    return {
      calendar: { status: 'mock', meetings: getMockCalendarMeetings(now) },
      gmail: { status: 'mock', threads: getMockGmailThreads() },
      health: 'auto_sync',
    };
  }

  const auth = await resolveGoogleAccessToken();
  const [calendar, gmail] = await Promise.all([
    fetchCalendarWithAuth(auth, now, timezone),
    fetchGmailWithAuth(auth, timezone),
  ]);

  return {
    calendar,
    gmail,
    health: deriveHealth(auth, calendar, gmail),
  };
}
