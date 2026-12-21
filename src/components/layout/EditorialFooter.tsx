import Link from 'next/link';

export function EditorialFooter({ isMock: _isMock }: { isMock?: boolean }) {
  return (
    <footer className="border-t border-outline-variant bg-surface-container-lowest">
      <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin py-gutter-lg flex flex-col sm:flex-row items-center justify-between gap-gutter-md">
        <span className="font-mono text-label-sm uppercase text-outline">
          The Morning Edition · Helsinki
        </span>
        <div className="flex flex-wrap items-center gap-gutter-md font-mono text-label-sm uppercase text-outline">
          <span>Weather · Tasks · Training · Dispatches · Electricity</span>
          <Link
            href="/settings"
            className="text-on-surface-variant hover:text-primary transition-colors duration-120 ease-out"
          >
            Preferences
          </Link>
        </div>
      </div>
    </footer>
  );
}
