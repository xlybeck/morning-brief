import { redirect } from 'next/navigation';
import { signInWithGoogle } from '@/app/auth/actions';
import { ParallaxBand } from '@/components/layout/ParallaxBand';
import { BrandMark } from '@/components/ui/BrandMark';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { isAllowedIdentity } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const ERROR_MESSAGES: Record<string, string> = {
  unauthorized: 'This account does not have access to this briefing.',
  exchange_failed: 'Sign-in could not be completed. Please try again.',
  missing_code: 'Sign-in was interrupted. Please try again.',
  oauth_error: 'Unable to start sign-in right now. Please try again.',
  unconfigured: 'Sign-in is temporarily unavailable.',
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
            <BrandMark className="w-11 h-11 mb-1" />
            <h1 className="font-display text-display-lg-mobile md:text-headline-lg text-on-surface tracking-tight">
              The Morning Edition
            </h1>
            <p className="font-body text-body-md text-on-surface-variant text-pretty">
              Sign in to read today&apos;s briefing, tasks, schedule, electricity rates, and curated dispatches.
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
            <Button type="submit" variant="primary" className="w-full py-2.5 gap-2">
              <svg
                viewBox="0 0 24 24"
                className="w-4 h-4 shrink-0"
                aria-hidden="true"
              >
                <path
                  fill="currentColor"
                  d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
                />
              </svg>
              <span>Continue with Google</span>
            </Button>
          </form>

          <footer className="pt-gutter-sm border-t border-outline-variant flex items-center justify-center font-mono text-label-sm uppercase text-outline">
            <span>PRIVATE ACCESS</span>
          </footer>
        </Card>
      </div>
    </ParallaxBand>
  );
}
