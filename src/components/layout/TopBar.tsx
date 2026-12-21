'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { LogOut, RefreshCw, SlidersHorizontal } from 'lucide-react';
import { useEffect, useState, useTransition } from 'react';
import { signOut } from '@/app/auth/actions';
import { BrandMark } from '@/components/ui/BrandMark';
import { formatMastheadDate } from '@/lib/time';

interface TopBarProps {
  initialTimestamp: string;
  showMarkets: boolean;
  isMock?: boolean;
  timezone?: string;
}

export function TopBar({
  initialTimestamp,
  showMarkets,
  timezone = 'Europe/Helsinki',
}: TopBarProps) {
  const router = useRouter();
  const pathname = usePathname();
  const isSettings = pathname === '/settings';
  const [clockLabel, setClockLabel] = useState(initialTimestamp);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    const tick = () => {
      setClockLabel(formatMastheadDate(new Date(), timezone));
    };
    tick();
    const timer = setInterval(tick, 30_000);
    return () => clearInterval(timer);
  }, [timezone]);

  const handleRefresh = () => {
    startTransition(() => {
      router.refresh();
    });
  };

  return (
    <header className="sticky top-0 z-40 bg-surface/92 backdrop-blur-md border-b border-outline-variant pt-[env(safe-area-inset-top)]">
      <div className="max-w-7xl mx-auto pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] md:px-page-margin h-14 flex items-center justify-between gap-gutter-md">
        <div className="flex items-center gap-gutter-sm min-w-0">
          <Link
            href="/"
            aria-label="The Morning Edition home"
            className="inline-flex items-center shrink-0 rounded-sm focus-visible:outline focus-visible:outline-1 focus-visible:outline-primary"
          >
            <BrandMark className="w-5 h-5 shrink-0" />
          </Link>
          <span
            suppressHydrationWarning
            className="font-mono text-label-sm uppercase text-on-surface-variant tabular-nums truncate"
          >
            {clockLabel}
          </span>
        </div>

        <Link
          href="/"
          className="font-headline text-headline-md text-on-surface tracking-tight hidden sm:inline-block hover:text-primary transition-colors duration-120 ease-out whitespace-nowrap"
        >
          The Morning Edition
        </Link>

        <nav aria-label="Primary navigation" className="flex items-center gap-gutter-md shrink-0">
          {!isSettings ? (
            <>
              <a
                href="#telemetry"
                className="hidden lg:inline-block font-mono text-label-sm uppercase text-on-surface-variant hover:text-primary transition-colors duration-120 ease-out"
              >
                Briefing
              </a>
              {showMarkets ? (
                <a
                  href="#markets"
                  className="hidden lg:inline-block font-mono text-label-sm uppercase text-on-surface-variant hover:text-primary transition-colors duration-120 ease-out"
                >
                  Markets
                </a>
              ) : null}
              <a
                href="#dispatches"
                className="hidden lg:inline-block font-mono text-label-sm uppercase text-on-surface-variant hover:text-primary transition-colors duration-120 ease-out"
              >
                Dispatches
              </a>
              <a
                href="#electricity"
                className="hidden lg:inline-block font-mono text-label-sm uppercase text-on-surface-variant hover:text-primary transition-colors duration-120 ease-out"
              >
                Grid
              </a>
            </>
          ) : (
            <Link
              href="/"
              className="font-mono text-label-sm uppercase text-on-surface-variant hover:text-primary transition-colors duration-120 ease-out"
            >
              Front Page
            </Link>
          )}

          <Link
            href="/settings"
            aria-label="Open preferences"
            className={`inline-flex items-center gap-1.5 font-mono text-label-sm uppercase transition-colors duration-120 ease-out ${
              isSettings ? 'text-primary' : 'text-on-surface-variant hover:text-primary'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden md:inline">Preferences</span>
          </Link>

          <button
            type="button"
            onClick={handleRefresh}
            disabled={isPending}
            aria-label="Refresh morning briefing"
            className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] lg:min-h-[32px] lg:min-w-[32px] rounded bg-surface-container-low border border-outline-variant text-on-surface-variant transition-colors duration-120 ease-out hover:border-primary hover:text-primary focus-visible:outline focus-visible:outline-1 focus-visible:outline-primary cursor-pointer disabled:opacity-60"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isPending ? 'animate-spin text-primary' : ''}`}
              aria-hidden="true"
            />
          </button>

          <form action={signOut}>
            <button
              type="submit"
              aria-label="Sign out"
              title="Sign out"
              className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] lg:min-h-[32px] lg:min-w-[32px] rounded bg-surface-container-low border border-outline-variant text-on-surface-variant transition-colors duration-120 ease-out hover:border-primary hover:text-primary focus-visible:outline focus-visible:outline-1 focus-visible:outline-primary cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </form>
        </nav>
      </div>
    </header>
  );
}
