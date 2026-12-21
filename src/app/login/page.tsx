import { redirect } from 'next/navigation';
import { signInWithGoogle } from '@/app/auth/actions';
import { ParallaxBand } from '@/components/layout/ParallaxBand';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ALLOWED_USER_EMAIL, isAllowedIdentity } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const ERROR_MESSAGES: Record<string, string> = {
  unauthorized: 'This private briefing is restricted to the authorized account.',
  exchange_failed: 'Google sign-in could not be completed. Please try again.',
  missing_code: 'Missing authorization code from Google sign-in.',
  oauth_error: 'Unable to start Google sign-in. Please verify OAuth settings.',
  unconfigured: 'Supabase authentication is not configured yet.',
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  const supabase = await createClient();

  if (supabase) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user && isAllowedIdentity({ id: user.id, email: user.email })) {
      redirect('/');
    }
  }

  const errorMessage = error ? ERROR_MESSAGES[error] || ERROR_MESSAGES.oauth_error : null;

  return (
    <ParallaxBand
      backdropSrc="/images/morning_horizon_parallax.jpg"
      backdropOpacity={0.62}
      midgroundSrc="/images/parallax/baltic-archipelago-mid.webp"
      midgroundClassName="object-cover object-right-bottom"
      midgroundOpacity={0.95}
      veilVariant="masthead"
      className="min-h-screen flex items-center justify-center px-gutter-md"
    >
      <div className="w-full max-w-md py-gutter-xl">
        <Card translucent variant="elevated" className="gap-gutter-lg p-gutter-xl">
          <div className="flex flex-col gap-gutter-sm">
            <div className="flex items-center gap-gutter-sm">
              <Badge variant="dot" ariaLabel="Private edition" />
              <span className="font-mono text-label-sm uppercase text-primary">
                PRIVATE EDITION
              </span>
            </div>
            <h1 className="font-display text-display-lg-mobile md:text-headline-lg text-on-surface tracking-tight">
              The Morning Edition
            </h1>
            <p className="font-body text-body-md text-on-surface-variant text-pretty">
              Sign in with Google to access your personal daily briefing, live 15-minute spot curves, tasks, and curated dispatches.
            </p>
          </div>

          {errorMessage ? (
            <div
              role="alert"
              className="rounded-sm border border-error/50 bg-error-container/35 px-gutter-md py-gutter-sm font-body text-body-sm text-error"
            >
              {errorMessage}
            </div>
          ) : null}

          <form action={signInWithGoogle} className="flex flex-col gap-gutter-sm">
            <Button type="submit" variant="primary" className="w-full py-2.5">
              Continue with Google
            </Button>
          </form>

          <footer className="pt-gutter-sm border-t border-outline-variant flex items-center justify-between gap-gutter-sm font-mono text-label-sm text-outline">
            <span>AUTHORIZED ACCESS ONLY</span>
            <span className="truncate">{ALLOWED_USER_EMAIL}</span>
          </footer>
        </Card>
      </div>
    </ParallaxBand>
  );
}
