import Link from 'next/link';
import { BrandMark } from '@/components/ui/BrandMark';

export function EditorialFooter({ isMock }: { isMock?: boolean }) {
  void isMock;
  return (
    <footer className="border-t border-outline-variant bg-surface-container-lowest">
      <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin pt-gutter-lg pb-[max(1.5rem,env(safe-area-inset-bottom))] flex flex-col sm:flex-row items-center justify-between gap-gutter-md">
        <span className="inline-flex items-center gap-2 font-mono text-label-sm uppercase text-outline">
          <BrandMark className="w-4 h-4 shrink-0" />
          <span>The Morning Edition · Helsinki</span>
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
