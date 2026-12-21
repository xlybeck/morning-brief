import { ArrowUpRight } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import type { TrainingBriefing } from '@/types/briefing';

export function TrainingWidget({ training }: { training: TrainingBriefing }) {
  const headerMeta = training.readinessScore !== null
    ? `READINESS ${training.readinessScore}%`
    : training.durationMinutes
      ? `${training.durationMinutes} MIN`
      : 'SCHEDULED';

  const kicker = [training.scheduledTime, training.focus.toUpperCase()]
    .filter(Boolean)
    .join(' · ');

  return (
    <Card variant="action" className="h-full">
      <div className="flex flex-col gap-gutter-md">
        <header className="flex items-baseline justify-between gap-gutter-sm pb-gutter-sm border-b border-outline-variant">
          <h2 className="font-headline text-headline-md text-on-surface">
            Today&apos;s Training
          </h2>
          <span className="font-mono text-label-sm uppercase text-success tabular-nums">
            {headerMeta}
          </span>
        </header>

        <div className="flex flex-col gap-gutter-xs">
          {kicker ? (
            <span className="font-mono text-label-sm uppercase text-primary tabular-nums">
              {kicker}
            </span>
          ) : null}
          <h3 className="font-title text-title-md text-on-surface">
            {training.title}
          </h3>
          {training.notes ? (
            <p className="font-body text-body-sm text-on-surface-variant text-pretty">
              {training.notes}
            </p>
          ) : null}
        </div>

        {training.metrics.length > 0 ? (
          <div className="grid grid-cols-3 gap-gutter-sm pt-gutter-sm border-t border-outline-variant">
            {training.metrics.map((metric) => (
              <div key={metric.label} className="flex flex-col gap-0.5">
                <span className="font-mono text-label-sm text-outline">
                  {metric.label}
                </span>
                <span className="font-mono text-mono-md text-on-surface tabular-nums">
                  {metric.value}
                </span>
              </div>
            ))}
          </div>
        ) : null}
      </div>

      <footer className="pt-gutter-sm border-t border-outline-variant flex items-center justify-between gap-gutter-sm">
        <span className="font-mono text-label-sm text-outline">
          {training.weekLabel || 'TRAINING LOG'}
        </span>
        <a
          href={training.dashboardUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-surface-container border border-outline-variant text-on-surface font-label text-label-lg transition-colors duration-120 ease-out hover:border-primary hover:text-primary focus-visible:outline focus-visible:outline-1 focus-visible:outline-primary"
        >
          <span>Training Dashboard</span>
          <ArrowUpRight className="w-4 h-4 text-primary" aria-hidden="true" />
        </a>
      </footer>
    </Card>
  );
}
