'use client';

import { ArrowUpRight, RefreshCw, X } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';
import { formatLocalTime } from '@/lib/time';
import type { DailyAiBriefing } from '@/types/briefing';

interface BriefingModalProps {
  briefing: DailyAiBriefing;
  editionNumber: number;
  locationName: string;
  open: boolean;
  onClose: () => void;
  onRegenerate: () => void;
  isRegenerating: boolean;
  regenError?: string | null;
}

export function BriefingModal({
  briefing,
  editionNumber,
  locationName,
  open,
  onClose,
  onRegenerate,
  isRegenerating,
  regenError,
}: BriefingModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      onClose();
    };
    dialog.addEventListener('close', handleClose);

    // Safari fallback for <dialog closedby="any"> light-dismiss
    let cleanupLightDismiss: (() => void) | undefined;
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const outside = (e: PointerEvent) => {
        const r = dialog.getBoundingClientRect();
        return (
          e.clientX < r.left ||
          e.clientX > r.right ||
          e.clientY < r.top ||
          e.clientY > r.bottom
        );
      };
      let pressedOutside = false;
      const onPointerDown = (e: PointerEvent) => {
        pressedOutside = outside(e);
      };
      const onPointerUp = (e: PointerEvent) => {
        if (pressedOutside && outside(e) && dialog.open) {
          dialog.close();
        }
        pressedOutside = false;
      };
      dialog.addEventListener('pointerdown', onPointerDown);
      dialog.addEventListener('pointerup', onPointerUp);
      cleanupLightDismiss = () => {
        dialog.removeEventListener('pointerdown', onPointerDown);
        dialog.removeEventListener('pointerup', onPointerUp);
      };
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      cleanupLightDismiss?.();
    };
  }, [onClose]);

  const updatedTime = formatLocalTime(briefing.generatedAt, 'Europe/Helsinki');

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
      className="m-auto max-w-3xl w-[calc(100%-1.5rem)] max-h-[88dvh] bg-surface-container-low border border-outline-variant rounded-md text-on-surface p-0 overflow-hidden shadow-2xl"
    >
      <div className="flex flex-col max-h-[88dvh]">
        {/* Sticky modal header */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-gutter-md px-gutter-md md:px-gutter-lg py-3 bg-surface-container/95 backdrop-blur-sm border-b border-outline-variant">
          <span className="font-mono text-label-sm uppercase text-primary tabular-nums truncate">
            NO. {editionNumber} · {locationName.toUpperCase()} · BRIEFING
          </span>
          <form method="dialog">
            <button
              type="submit"
              autoFocus
              aria-label="Close briefing"
              className="inline-flex items-center justify-center min-h-[38px] min-w-[38px] rounded-sm border border-outline-variant bg-surface-container-low text-on-surface-variant hover:border-primary hover:text-primary focus-visible:outline focus-visible:outline-1 focus-visible:outline-primary transition-colors duration-120 cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </form>
        </div>

        {/* Scrollable reading body */}
        <div className="overflow-y-auto px-gutter-md md:px-gutter-xl py-gutter-lg flex flex-col gap-gutter-lg">
          {briefing.imageUrl ? (
            <figure className="flex flex-col gap-2">
              <div className="relative aspect-[16/9] w-full overflow-hidden rounded border border-outline-variant bg-surface-container-lowest">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={briefing.imageUrl}
                  alt={briefing.imageAlt}
                  className="w-full h-full object-cover"
                />
              </div>
              {briefing.imageCaption ? (
                <figcaption className="font-mono text-label-sm text-outline">
                  {briefing.imageCaption}
                </figcaption>
              ) : null}
            </figure>
          ) : null}

          <div className="flex flex-col gap-gutter-sm">
            <span className="font-mono text-label-sm uppercase text-tertiary tabular-nums">
              GLOBAL FINANCE &amp; TECH · {briefing.sourceCount} SOURCES · UPDATED {updatedTime}
            </span>
            <h1
              id={titleId}
              className="font-display text-display-lg-mobile md:text-headline-lg text-on-surface leading-[1.1] text-balance"
            >
              {briefing.headline}
            </h1>
            <p className="font-body text-title-md text-on-surface-variant leading-relaxed text-pretty">
              {briefing.deck}
            </p>
          </div>

          {briefing.keyTakeaways.length > 0 ? (
            <section className="bg-surface-container border border-outline-variant rounded p-gutter-md md:p-gutter-lg flex flex-col gap-gutter-sm">
              <h2 className="font-mono text-label-sm uppercase text-primary">
                Key Takeaways
              </h2>
              <ul className="flex flex-col gap-2">
                {briefing.keyTakeaways.map((point, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-2.5 font-body text-body-md text-on-surface leading-relaxed"
                  >
                    <span
                      className="mt-2 w-1.5 h-1.5 rounded-full bg-primary shrink-0"
                      aria-hidden="true"
                    />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <div className="flex flex-col gap-gutter-lg">
            {briefing.sections.map((section, idx) => (
              <section key={idx} className="flex flex-col gap-gutter-xs">
                <h2 className="font-headline text-headline-md text-on-surface border-b border-outline-variant pb-1.5">
                  {section.heading}
                </h2>
                <p className="font-body text-body-md text-on-surface-variant leading-[1.68] text-pretty whitespace-pre-line">
                  {section.body}
                </p>
              </section>
            ))}
          </div>

          {briefing.citedSources.length > 0 ? (
            <section className="flex flex-col gap-gutter-sm pt-gutter-md border-t border-outline-variant">
              <h2 className="font-mono text-label-sm uppercase text-outline">
                Sources &amp; Further Reading
              </h2>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
                {briefing.citedSources.map((src) => (
                  <li key={src.url}>
                    <a
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group flex flex-col gap-0.5 rounded-sm border border-outline-variant bg-surface-container-lowest/70 p-3 hover:border-primary transition-colors duration-120"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-label-sm uppercase text-primary truncate">
                          {src.sourceName}
                        </span>
                        <span className="inline-flex items-center gap-0.5 font-mono text-label-sm text-outline shrink-0 tabular-nums">
                          {src.relativeTime}
                          <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                        </span>
                      </div>
                      <span className="font-body text-body-sm text-on-surface group-hover:text-primary transition-colors duration-120 line-clamp-2">
                        {src.title}
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {regenError ? (
            <p className="font-mono text-label-sm text-error">{regenError}</p>
          ) : null}

          <footer className="pt-gutter-md border-t border-outline-variant flex flex-wrap items-center justify-between gap-gutter-sm">
            <button
              type="button"
              onClick={onRegenerate}
              disabled={isRegenerating}
              className="inline-flex items-center gap-2 min-h-[40px] px-4 rounded-sm border border-outline-variant bg-surface-container text-on-surface-variant hover:border-primary hover:text-primary font-mono text-label-sm uppercase transition-colors duration-120 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isRegenerating ? 'animate-spin text-primary' : ''}`}
                aria-hidden="true"
              />
              <span>{isRegenerating ? 'Regenerating' : 'Regenerate Briefing'}</span>
            </button>

            <form method="dialog">
              <button
                type="submit"
                className="inline-flex items-center justify-center min-h-[40px] px-5 rounded-sm bg-primary text-on-primary hover:bg-primary-container font-mono text-label-sm uppercase transition-colors duration-120 cursor-pointer"
              >
                Close
              </button>
            </form>
          </footer>
        </div>
      </div>
    </dialog>
  );
}
