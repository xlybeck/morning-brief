import { Badge } from '@/components/ui/Badge';

interface MastheadHeroProps {
  editionNumber: number;
  locationName: string;
  sunrise: string;
  sunset: string;
  headline: string;
  subhead: string;
}

export function MastheadHero({
  editionNumber,
  locationName,
  sunrise,
  sunset,
  headline,
  subhead,
}: MastheadHeroProps) {
  return (
    <div className="lg:col-span-7 flex flex-col gap-gutter-md">
      <div className="flex flex-wrap items-center gap-gutter-sm">
        <Badge variant="accent">
          NO. {editionNumber} · {locationName.toUpperCase()} EDITION
        </Badge>
        <span className="font-mono text-label-sm uppercase text-outline tabular-nums">
          SUNRISE {sunrise} · SUNSET {sunset}
        </span>
      </div>

      <h1 className="font-display text-display-lg-mobile md:text-display-lg text-on-surface text-balance">
        {headline}
      </h1>

      <p className="font-body text-body-md text-on-surface-variant max-w-prose text-pretty">
        {subhead}
      </p>
    </div>
  );
}
