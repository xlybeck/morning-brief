import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const TEST_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

const mockGetUser = vi.fn();
const mockRpc = vi.fn();
const mockCookiesGet = vi.fn();

vi.mock('server-only', () => ({}));

vi.mock('@/lib/config', () => ({
  HELSINKI_TIMEZONE: 'Europe/Helsinki',
  isModuleMock: () => false,
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: mockGetUser },
    rpc: mockRpc,
  })),
}));

vi.mock('next/headers', () => ({
  cookies: vi.fn(async () => ({
    get: mockCookiesGet,
  })),
}));

import { encryptToken } from '@/lib/crypto';
import {
  fetchWorkspaceBriefing,
  resolveGoogleAccessToken,
} from '@/lib/integrations/googleWorkspace';

describe('googleWorkspace token lifecycle', () => {
  const originalEnv = { ...process.env };
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.TOKEN_ENCRYPTION_KEY = TEST_KEY;
    process.env.GOOGLE_CLIENT_ID = 'test-client-id';
    process.env.GOOGLE_CLIENT_SECRET = 'test-client-secret';
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-1' } } });
    mockCookiesGet.mockReturnValue(undefined);
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    global.fetch = originalFetch;
  });

  it('returns fresh DB access token without calling Google token endpoint', async () => {
    const fetchSpy = vi.fn();
    global.fetch = fetchSpy as typeof fetch;

    mockRpc.mockResolvedValueOnce({
      data: [
        {
          encrypted_access_token: encryptToken('fresh-token', TEST_KEY),
          encrypted_refresh_token: encryptToken('refresh-token', TEST_KEY),
          scopes: 'gmail.readonly calendar.readonly',
          expires_at: new Date(Date.now() + 30 * 60_000).toISOString(),
        },
      ],
      error: null,
    });

    const result = await resolveGoogleAccessToken();
    expect(result).toEqual({
      status: 'ok',
      token: 'fresh-token',
      hasRefreshToken: true,
      source: 'db',
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('refreshes expired DB token and persists encrypted replacement via RPC', async () => {
    const fetchSpy = vi.fn(async () =>
      new Response(
        JSON.stringify({
          access_token: 'new-access-token',
          expires_in: 3600,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    global.fetch = fetchSpy as typeof fetch;

    mockRpc
      .mockResolvedValueOnce({
        data: [
          {
            encrypted_access_token: encryptToken('old-token', TEST_KEY),
            encrypted_refresh_token: encryptToken('stored-refresh', TEST_KEY),
            scopes: 'gmail.readonly calendar.readonly',
            expires_at: new Date(Date.now() - 60_000).toISOString(),
          },
        ],
        error: null,
      })
      .mockResolvedValueOnce({ data: null, error: null });

    const result = await resolveGoogleAccessToken();
    expect(result).toEqual({
      status: 'ok',
      token: 'new-access-token',
      hasRefreshToken: true,
      source: 'refreshed',
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(mockRpc).toHaveBeenCalledWith(
      'upsert_google_oauth_token',
      expect.objectContaining({
        p_encrypted_access_token: expect.any(String),
        p_encrypted_refresh_token: null,
      })
    );
  });

  it('deletes stale DB token and returns expired on invalid_grant', async () => {
    global.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ error: 'invalid_grant' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      })
    ) as typeof fetch;

    mockRpc
      .mockResolvedValueOnce({
        data: [
          {
            encrypted_access_token: encryptToken('old-token', TEST_KEY),
            encrypted_refresh_token: encryptToken('revoked-refresh', TEST_KEY),
            scopes: 'gmail.readonly calendar.readonly',
            expires_at: new Date(Date.now() - 60_000).toISOString(),
          },
        ],
        error: null,
      })
      .mockResolvedValueOnce({ data: null, error: null });

    const result = await resolveGoogleAccessToken();
    expect(result).toEqual({ status: 'disconnected', reason: 'expired' });
    expect(mockRpc).toHaveBeenCalledWith('delete_google_oauth_token');
  });

  it('shares a single refresh request when forceRefresh is called concurrently', async () => {
    let tokenCalls = 0;
    global.fetch = vi.fn(async () => {
      tokenCalls += 1;
      await new Promise((r) => setTimeout(r, 25));
      return new Response(
        JSON.stringify({ access_token: 'single-flight-token', expires_in: 3600 }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    mockRpc.mockImplementation(async (name: string) => {
      if (name === 'get_google_oauth_token') {
        return {
          data: [
            {
              encrypted_access_token: encryptToken('stale-token', TEST_KEY),
              encrypted_refresh_token: encryptToken('refresh-token', TEST_KEY),
              scopes: 'gmail.readonly calendar.readonly',
              expires_at: new Date(Date.now() - 60_000).toISOString(),
            },
          ],
          error: null,
        };
      }
      return { data: null, error: null };
    });

    const [a, b] = await Promise.all([
      resolveGoogleAccessToken({ forceRefresh: true }),
      resolveGoogleAccessToken({ forceRefresh: true }),
    ]);

    expect(tokenCalls).toBe(1);
    expect(a).toEqual({
      status: 'ok',
      token: 'single-flight-token',
      hasRefreshToken: true,
      source: 'refreshed',
    });
    expect(b).toEqual(a);
  });

  it('retries Google Calendar and Gmail once after a 401 by refreshing token', async () => {
    let calendarAttempts = 0;
    let gmailAttempts = 0;
    let refreshAttempts = 0;

    global.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = input.toString();
      if (url.includes('oauth2.googleapis.com/token')) {
        refreshAttempts += 1;
        await new Promise((r) => setTimeout(r, 15));
        return new Response(
          JSON.stringify({ access_token: 'renewed-token', expires_in: 3600 }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('googleapis.com/calendar/v3')) {
        calendarAttempts += 1;
        if (calendarAttempts === 1) {
          return new Response('', { status: 401 });
        }
        return new Response(JSON.stringify({ items: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('gmail.googleapis.com/gmail/v1')) {
        gmailAttempts += 1;
        if (gmailAttempts === 1) {
          return new Response('', { status: 401 });
        }
        return new Response(JSON.stringify({ threads: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('', { status: 404 });
    }) as typeof fetch;

    mockRpc.mockImplementation(async (name: string) => {
      if (name === 'get_google_oauth_token') {
        return {
          data: [
            {
              encrypted_access_token: encryptToken('nearly-dead-token', TEST_KEY),
              encrypted_refresh_token: encryptToken('refresh-token', TEST_KEY),
              scopes: 'gmail.readonly calendar.readonly',
              expires_at: new Date(Date.now() + 20 * 60_000).toISOString(),
            },
          ],
          error: null,
        };
      }
      return { data: null, error: null };
    });

    const workspace = await fetchWorkspaceBriefing({
      now: new Date('2026-12-22T09:00:00Z'),
      timezone: 'Europe/Helsinki',
    });

    expect(refreshAttempts).toBe(1);
    expect(calendarAttempts).toBe(2);
    expect(gmailAttempts).toBe(2);
    expect(workspace.calendar.status).toBe('connected');
    expect(workspace.gmail.status).toBe('connected');
    expect(workspace.health).toBe('auto_sync');
  });

  it('falls back to cookie when client secrets are unset, and returns needs_config when expired', async () => {
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;

    mockRpc.mockResolvedValueOnce({
      data: [
        {
          encrypted_access_token: encryptToken('expired-token', TEST_KEY),
          encrypted_refresh_token: encryptToken('stored-refresh', TEST_KEY),
          scopes: 'gmail.readonly calendar.readonly',
          expires_at: new Date(Date.now() - 60_000).toISOString(),
        },
      ],
      error: null,
    });
    mockCookiesGet.mockReturnValueOnce({ value: 'cookie-access-token' });

    const withCookie = await resolveGoogleAccessToken();
    expect(withCookie).toEqual({
      status: 'ok',
      token: 'cookie-access-token',
      hasRefreshToken: false,
      source: 'cookie',
    });

    mockRpc.mockResolvedValueOnce({
      data: [
        {
          encrypted_access_token: encryptToken('expired-token', TEST_KEY),
          encrypted_refresh_token: encryptToken('stored-refresh', TEST_KEY),
          scopes: 'gmail.readonly calendar.readonly',
          expires_at: new Date(Date.now() - 60_000).toISOString(),
        },
      ],
      error: null,
    });
    mockCookiesGet.mockReturnValueOnce(undefined);

    const withoutCookie = await resolveGoogleAccessToken();
    expect(withoutCookie).toEqual({
      status: 'disconnected',
      reason: 'needs_config',
    });
  });
});
