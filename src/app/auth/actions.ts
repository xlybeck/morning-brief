'use server';

import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { ALLOWED_USER_EMAIL } from '@/lib/auth';
import { getPublicSiteUrl } from '@/lib/config';
import { createClient } from '@/lib/supabase/server';

const GOOGLE_WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/calendar.readonly',
].join(' ');

async function resolveOrigin(): Promise<string> {
  const h = await headers();
  const host = h.get('x-forwarded-host') || h.get('host');
  if (host) {
    const proto = h.get('x-forwarded-proto') || (host.includes('localhost') ? 'http' : 'https');
    return `${proto}://${host}`;
  }
  return getPublicSiteUrl();
}

export async function signInWithGoogle() {
  const supabase = await createClient();
  if (!supabase) {
    redirect('/login?error=unconfigured');
  }

  const origin = await resolveOrigin();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: `${origin}/auth/callback`,
      scopes: GOOGLE_WORKSPACE_SCOPES,
      queryParams: {
        access_type: 'offline',
        login_hint: ALLOWED_USER_EMAIL,
      },
    },
  });

  if (error || !data.url) {
    redirect('/login?error=oauth_error');
  }

  redirect(data.url);
}

export async function connectGoogleWorkspace() {
  const supabase = await createClient();
  if (!supabase) {
    redirect('/settings?auth=unconfigured');
  }

  const origin = await resolveOrigin();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: `${origin}/auth/callback?intent=workspace`,
      scopes: GOOGLE_WORKSPACE_SCOPES,
      queryParams: {
        access_type: 'offline',
        prompt: 'consent',
        login_hint: ALLOWED_USER_EMAIL,
      },
    },
  });

  if (error || !data.url) {
    redirect('/settings?auth=error');
  }

  redirect(data.url);
}

export async function disconnectGoogleWorkspace() {
  const cookieStore = await cookies();
  cookieStore.delete('mb_google_access');

  const supabase = await createClient();
  if (supabase) {
    try {
      await supabase.rpc('delete_google_oauth_token');
    } catch {
      // Safe to ignore if unauthenticated or no stored token
    }
  }

  redirect('/settings');
}

export async function signOut() {
  const cookieStore = await cookies();
  cookieStore.delete('mb_google_access');
  const supabase = await createClient();
  if (supabase) {
    await supabase.auth.signOut();
  }
  redirect('/login');
}
