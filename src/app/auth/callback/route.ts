import { NextResponse } from 'next/server';
import { encryptToken } from '@/lib/crypto';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const next = searchParams.get('next') ?? '/';
  const safeNext = next.startsWith('/') && !next.startsWith('//') ? next : '/';

  if (!code) {
    return NextResponse.redirect(`${origin}/settings?auth=missing_code`);
  }

  const supabase = await createClient();
  if (!supabase) {
    return NextResponse.redirect(`${origin}/settings?auth=unconfigured`);
  }

  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.session || !data.user) {
    return NextResponse.redirect(`${origin}/settings?auth=exchange_failed`);
  }

  const providerToken = data.session.provider_token;
  const providerRefreshToken = data.session.provider_refresh_token;

  // Store Google OAuth tokens encrypted in the non-exposed `private` schema
  if (providerToken) {
    const admin = createAdminClient();
    if (admin && process.env.TOKEN_ENCRYPTION_KEY) {
      const payload: Record<string, unknown> = {
        user_id: data.user.id,
        provider: 'google',
        encrypted_access_token: encryptToken(providerToken),
        scopes:
          'https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/calendar.readonly',
        expires_at: new Date(Date.now() + 55 * 60_000).toISOString(),
      };
      if (providerRefreshToken) {
        payload.encrypted_refresh_token = encryptToken(providerRefreshToken);
      }

      await admin
        .schema('morning_brief_internal')
        .from('user_oauth_tokens')
        .upsert(payload, { onConflict: 'user_id' });
    }
  }

  const forwardedHost = request.headers.get('x-forwarded-host');
  const isLocal = process.env.NODE_ENV === 'development';

  if (isLocal) {
    return NextResponse.redirect(`${origin}${safeNext}`);
  }
  if (forwardedHost) {
    return NextResponse.redirect(`https://${forwardedHost}${safeNext}`);
  }
  return NextResponse.redirect(`${origin}${safeNext}`);
}
