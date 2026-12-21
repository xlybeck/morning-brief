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
      <div className="flex flex-wrap items-center gap-x-gutter-md gap-y-1 font-mono text-label-sm uppercase tabular-nums">
        <span className="text-primary">
          NO. {editionNumber} · {locationName.toUpperCase()}
        </span>
        <span className="text-outline">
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
