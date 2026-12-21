import 'server-only';
import { cookies } from 'next/headers';
import { HELSINKI_TIMEZONE, isModuleMock } from '@/lib/config';
import { decryptToken, encryptToken } from '@/lib/crypto';
import { getMockCalendarMeetings, getMockGmailThreads } from '@/lib/mocks/morningData';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { formatLocalTime, getLocalDateParts, localDateTimeToUtc } from '@/lib/time';
import type {
  CalendarMeeting,
  GmailThreadItem,
  WorkspaceCalendarBriefing,
  WorkspaceGmailBriefing,
} from '@/types/briefing';

export const GOOGLE_ACCESS_COOKIE = 'mb_google_access';

interface StoredOAuthRow {
  user_id: string;
  encrypted_access_token: string;
  encrypted_refresh_token: string | null;
  expires_at: string | null;
}

async function getValidGoogleAccessToken(): Promise<
  { status: 'ok'; token: string } | { status: 'disconnected' } | { status: 'error'; message: string }
> {
  const supabase = await createClient();
  if (!supabase) return { status: 'disconnected' };

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { status: 'disconnected' };

  const admin = createAdminClient();
  if (admin && process.env.TOKEN_ENCRYPTION_KEY) {
    const { data: tokenRow, error } = await admin
      .schema('morning_brief_internal')
      .from('user_oauth_tokens')
      .select('user_id, encrypted_access_token, encrypted_refresh_token, expires_at')
      .eq('user_id', user.id)
      .maybeSingle<StoredOAuthRow>();

    if (!error && tokenRow) {
      const expiresAtMs = tokenRow.expires_at
        ? new Date(tokenRow.expires_at).getTime()
        : 0;
      const isFresh = expiresAtMs > Date.now() + 5 * 60_000;

      if (isFresh) {
        return { status: 'ok', token: decryptToken(tokenRow.encrypted_access_token) };
      }

      if (tokenRow.encrypted_refresh_token) {
        const refreshToken = decryptToken(tokenRow.encrypted_refresh_token);
        const clientId = process.env.GOOGLE_CLIENT_ID;
        const clientSecret = process.env.GOOGLE_CLIENT_SECRET;

        if (clientId && clientSecret) {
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
            };
            const newExpiresAt = new Date(
              Date.now() + (refreshed.expires_in ?? 3600) * 1000
            ).toISOString();

            await admin
              .schema('morning_brief_internal')
              .from('user_oauth_tokens')
              .update({
                encrypted_access_token: encryptToken(refreshed.access_token),
                expires_at: newExpiresAt,
              })
              .eq('user_id', user.id);

            return { status: 'ok', token: refreshed.access_token };
          }
        }
      }
    }
  }

  // Fallback to short-lived HttpOnly provider token cookie set on auth callback
  try {
    const cookieStore = await cookies();
    const cookieToken = cookieStore.get(GOOGLE_ACCESS_COOKIE)?.value;
    if (cookieToken) {
      return { status: 'ok', token: cookieToken };
    }
  } catch {
    // Ignore outside request context
  }

  return { status: 'disconnected' };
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

export async function fetchTodayCalendar(
  now: Date = new Date()
): Promise<WorkspaceCalendarBriefing> {
  if (isModuleMock('workspace')) {
    return { status: 'mock', meetings: getMockCalendarMeetings(now) };
  }

  const auth = await getValidGoogleAccessToken();
  if (auth.status === 'disconnected') return { status: 'disconnected', meetings: [] };
  if (auth.status === 'error') {
    return { status: 'error', meetings: [], errorMessage: auth.message };
  }

  const p = getLocalDateParts(now, HELSINKI_TIMEZONE);
  const timeMin = localDateTimeToUtc(p.year, p.month, p.day, 0, 0, HELSINKI_TIMEZONE).toISOString();
  const timeMax = localDateTimeToUtc(p.year, p.month, p.day, 23, 59, HELSINKI_TIMEZONE).toISOString();

  const url = new URL('https://www.googleapis.com/calendar/v3/calendars/primary/events');
  url.searchParams.set('singleEvents', 'true');
  url.searchParams.set('orderBy', 'startTime');
  url.searchParams.set('timeMin', timeMin);
  url.searchParams.set('timeMax', timeMax);
  url.searchParams.set('maxResults', '12');

  const res = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${auth.token}` },
    cache: 'no-store',
    signal: AbortSignal.timeout(7000),
  });

  if (res.status === 401 || res.status === 403) {
    return { status: 'disconnected', meetings: [] };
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
      startLabel: isAllDay ? 'ALL DAY' : formatLocalTime(startIso, HELSINKI_TIMEZONE),
      endLabel: isAllDay ? '' : formatLocalTime(endIso, HELSINKI_TIMEZONE),
      durationLabel: isAllDay ? 'DAY' : `${mins}M`,
      location: ev.location || null,
      joinUrl: join.url,
      joinLabel: join.label,
      isAllDay,
    };
  });

  return { status: 'connected', meetings };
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

export async function fetchPriorityGmail(): Promise<WorkspaceGmailBriefing> {
  if (isModuleMock('workspace')) {
    return { status: 'mock', threads: getMockGmailThreads() };
  }

  const auth = await getValidGoogleAccessToken();
  if (auth.status === 'disconnected') return { status: 'disconnected', threads: [] };
  if (auth.status === 'error') {
    return { status: 'error', threads: [], errorMessage: auth.message };
  }

  const listUrl = new URL('https://gmail.googleapis.com/gmail/v1/users/me/threads');
  listUrl.searchParams.set(
    'q',
    'in:inbox (is:unread OR is:starred) (is:important OR label:CATEGORY_PERSONAL) -category:promotions -category:social newer_than:7d'
  );
  listUrl.searchParams.set('maxResults', '5');

  const listRes = await fetch(listUrl.toString(), {
    headers: { Authorization: `Bearer ${auth.token}` },
    cache: 'no-store',
    signal: AbortSignal.timeout(7000),
  });

  if (listRes.status === 401 || listRes.status === 403) {
    return { status: 'disconnected', threads: [] };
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
        headers: { Authorization: `Bearer ${auth.token}` },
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
      const todayIso = getLocalDateParts(new Date(), HELSINKI_TIMEZONE).isoDate;
      const msgIso = Number.isNaN(d.getTime())
        ? todayIso
        : getLocalDateParts(d, HELSINKI_TIMEZONE).isoDate;

      const labelIds = lastMsg?.labelIds ?? [];
      return {
        id: dData.id,
        senderName: from.name,
        senderEmail: from.email,
        subject: headerVal('Subject') || '(No subject)',
        snippet: (lastMsg?.snippet || ref.snippet || '').slice(0, 140),
        receivedLabel:
          msgIso === todayIso && !Number.isNaN(d.getTime())
            ? formatLocalTime(d, HELSINKI_TIMEZONE)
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
