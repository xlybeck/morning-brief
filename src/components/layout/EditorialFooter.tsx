import Link from 'next/link';

export function EditorialFooter({ isMock }: { isMock: boolean }) {
  return (
    <footer className="border-t border-outline-variant bg-surface-container-lowest">
      <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin py-gutter-lg flex flex-col sm:flex-row items-center justify-between gap-gutter-md">
        <div className="flex flex-wrap items-center gap-gutter-sm font-mono text-label-sm uppercase text-outline">
          <span>Morning Edition · Vercel · Supabase · GitHub</span>
          {isMock ? (
            <span className="text-primary">· Preview Mock Data</span>
          ) : null}
        </div>
        <div className="flex items-center gap-gutter-md font-mono text-label-sm uppercase text-outline">
          <span>yr.no · FI 15m Spot · Flap Notes · Gmail</span>
          <Link
            href="/settings"
            className="text-on-surface-variant hover:text-primary transition-colors duration-120 ease-out"
          >
            Configure
          </Link>
        </div>
      </div>
    </footer>
  );
}
