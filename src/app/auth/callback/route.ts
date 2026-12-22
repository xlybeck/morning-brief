import { NextResponse } from 'next/server';
import { isAllowedIdentity } from '@/lib/auth';
import { encryptToken } from '@/lib/crypto';
import { createClient } from '@/lib/supabase/server';

const GOOGLE_WORKSPACE_SCOPES =
  'https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/calendar.readonly';

function hasValidEncryptionKey(): boolean {
  return /^[0-9a-fA-F]{64}$/.test(process.env.TOKEN_ENCRYPTION_KEY ?? '');
}

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const intent = searchParams.get('intent');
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

  const destination = intent === 'workspace' && safeNext === '/' ? '/' : safeNext;
  const response = NextResponse.redirect(`${baseOrigin}${destination}`);

  if (providerToken) {
    response.cookies.set('mb_google_access', providerToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 55 * 60,
    });

    if (hasValidEncryptionKey()) {
      try {
        const { error: rpcError } = await supabase.rpc('upsert_google_oauth_token', {
          p_encrypted_access_token: encryptToken(providerToken),
          p_encrypted_refresh_token: providerRefreshToken
            ? encryptToken(providerRefreshToken)
            : null,
          p_scopes: GOOGLE_WORKSPACE_SCOPES,
          p_expires_at: new Date(Date.now() + 55 * 60_000).toISOString(),
        });
        if (rpcError) {
          console.error('[auth/callback] token persist failed:', rpcError.message);
        }
      } catch (err) {
        console.error('[auth/callback] token persist failed:', err);
      }
    }
  }

  return response;
}
