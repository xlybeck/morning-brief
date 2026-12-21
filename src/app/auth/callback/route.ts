import { NextResponse } from 'next/server';
import { isAllowedIdentity } from '@/lib/auth';
import { encryptToken } from '@/lib/crypto';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const next = searchParams.get('next') ?? '/';
  const safeNext = next.startsWith('/') && !next.startsWith('//') ? next : '/';

  const forwardedHost = request.headers.get('x-forwarded-host');
  const forwardedProto = request.headers.get('x-forwarded-proto') || 'https';
  const baseOrigin =
    process.env.NODE_ENV === 'development'
      ? origin
      : forwardedHost
        ? `${forwardedProto}://${forwardedHost}`
        : origin;

  if (!code) {
    return NextResponse.redirect(`${baseOrigin}/login?error=missing_code`);
  }

  const supabase = await createClient();
  if (!supabase) {
    return NextResponse.redirect(`${baseOrigin}/login?error=unconfigured`);
  }

  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.session || !data.user) {
    return NextResponse.redirect(`${baseOrigin}/login?error=exchange_failed`);
  }

  // Strictly enforce single-owner access
  if (!isAllowedIdentity({ id: data.user.id, email: data.user.email })) {
    await supabase.auth.signOut();
    return NextResponse.redirect(`${baseOrigin}/login?error=unauthorized`);
  }

  const providerToken = data.session.provider_token;
  const providerRefreshToken = data.session.provider_refresh_token;

  const response = NextResponse.redirect(`${baseOrigin}${safeNext}`);

  // Store short-lived provider access token in an HttpOnly cookie for Calendar & Mail
  if (providerToken) {
    response.cookies.set('mb_google_access', providerToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 55 * 60,
    });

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

  return response;
}
