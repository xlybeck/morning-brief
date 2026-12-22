'use client';

import { ArrowUpRight, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { connectGoogleWorkspace } from '@/app/auth/actions';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import type {
  WorkspaceBriefing,
  WorkspaceDisconnectReason,
} from '@/types/briefing';

interface WorkspaceWidgetProps {
  initial: WorkspaceBriefing;
}

function getDisconnectedCopy(reason?: WorkspaceDisconnectReason): {
  description: string;
  buttonLabel: string;
} {
  switch (reason) {
    case 'expired':
      return {
        description:
          'Your calendar and mail connection expired. Reconnect once to resume automatic daily updates.',
        buttonLabel: 'Reconnect Calendar & Mail',
      };
    case 'insufficient_scope':
      return {
        description:
          'Calendar and mail permissions need to be granted once before meetings and messages can appear.',
        buttonLabel: 'Grant Calendar & Mail Access',
      };
    case 'needs_config':
      return {
        description:
          'Session access expired. Reconnect to load today\u0027s schedule and priority mail.',
        buttonLabel: 'Reconnect Calendar & Mail',
      };
    default:
      return {
        description:
          'Connect your account with read-only access to view today\u0027s meetings with video links and priority messages needing a reply.',
        buttonLabel: 'Connect Calendar & Mail',
      };
  }
}

export function WorkspaceWidget({ initial }: WorkspaceWidgetProps) {
  const [data, setData] = useState<WorkspaceBriefing>(initial);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const { calendar, gmail } = data;
  const isDisconnected =
    calendar.status === 'disconnected' && gmail.status === 'disconnected';

  const handleRefresh = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      const res = await fetch('/api/google/workspace', { cache: 'no-store' });
      if (res.ok) {
        const refreshed = (await res.json()) as WorkspaceBriefing;
        setData(refreshed);
      }
    } finally {
      setIsRefreshing(false);
    }
  };

  if (isDisconnected) {
    const reason = calendar.reason || gmail.reason;
    const copy = getDisconnectedCopy(reason);
    const statusLabel = reason === 'expired' ? 'EXPIRED' : 'OFFLINE';

    return (
      <Card variant="action" className="h-full">
        <div className="flex flex-col gap-gutter-md">
          <header className="flex items-baseline justify-between gap-gutter-sm pb-gutter-sm border-b border-outline-variant">
            <h2 className="font-headline text-headline-md text-on-surface">
              Schedule &amp; Mail
            </h2>
            <span className="font-mono text-label-sm uppercase text-outline">
              {statusLabel}
            </span>
          </header>
          <p className="font-body text-body-sm text-on-surface-variant text-pretty">
            {copy.description}
          </p>
        </div>
        <footer className="pt-gutter-sm border-t border-outline-variant">
          <form action={connectGoogleWorkspace}>
            <Button type="submit" variant="primary" className="w-full">
              {copy.buttonLabel}
            </Button>
          </form>
        </footer>
      </Card>
    );
  }

  return (
    <Card variant="elevated" className="h-full gap-gutter-lg">
      <div className="flex flex-col gap-gutter-lg md:grid md:grid-cols-2 md:gap-gutter-xl lg:flex lg:flex-col lg:gap-gutter-lg">
        {/* Today's Scheduled Meetings */}
        <div className="flex flex-col gap-gutter-sm">
          <header className="flex items-center justify-between gap-gutter-sm pb-gutter-sm border-b border-outline-variant">
            <h2 className="font-headline text-headline-md text-on-surface">
              Today&apos;s Meetings
            </h2>
            <div className="flex items-center gap-gutter-xs shrink-0">
              <span className="font-mono text-label-sm uppercase text-outline tabular-nums">
                {calendar.meetings.length} SCHEDULED
              </span>
              <button
                type="button"
                onClick={() => void handleRefresh()}
                disabled={isRefreshing}
                aria-label="Refresh schedule and mail"
                title="Refresh schedule and mail"
                className="inline-flex items-center justify-center min-h-[36px] min-w-[36px] rounded-sm text-outline hover:text-primary focus-visible:outline focus-visible:outline-1 focus-visible:outline-primary transition-colors duration-120 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-primary' : ''}`}
                  aria-hidden="true"
                />
              </button>
            </div>
          </header>

          {calendar.status === 'disconnected' ? (
            <div className="flex flex-col gap-2 py-2">
              <p className="font-body text-body-sm text-on-surface-variant">
                {getDisconnectedCopy(calendar.reason).description}
              </p>
              <form action={connectGoogleWorkspace}>
                <button
                  type="submit"
                  className="font-mono text-label-sm uppercase text-primary hover:underline cursor-pointer"
                >
                  Reconnect
                </button>
              </form>
            </div>
          ) : calendar.status === 'error' ? (
            <div className="flex items-center justify-between gap-gutter-sm py-2">
              <p className="font-body text-body-sm text-error">
                {calendar.errorMessage || 'Unable to load today\u0027s calendar.'}
              </p>
              <button
                type="button"
                onClick={() => void handleRefresh()}
                className="font-mono text-label-sm uppercase text-primary hover:underline shrink-0 cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : calendar.meetings.length === 0 ? (
            <p className="font-body text-body-sm text-outline py-2">
              No meetings scheduled on your primary calendar today.
            </p>
          ) : (
            <ul className="flex flex-col divide-y divide-outline-variant">
              {calendar.meetings.map((meeting, idx) => (
                <li
                  key={meeting.id}
                  className="py-2.5 flex items-baseline justify-between gap-gutter-sm"
                >
                  <div className="flex items-baseline gap-gutter-sm min-w-0">
                    <span
                      className={`font-mono text-mono-md tabular-nums shrink-0 ${
                        idx === 0 ? 'text-primary' : 'text-on-surface-variant'
                      }`}
                    >
                      {meeting.startLabel}
                    </span>
                    <span className="font-body text-body-md text-on-surface truncate">
                      {meeting.title}
                    </span>
                  </div>
                  {meeting.joinUrl ? (
                    <a
                      href={meeting.joinUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-0.5 font-mono text-label-sm uppercase text-primary hover:underline shrink-0"
                    >
                      {meeting.joinLabel || 'JOIN'}
                      <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                    </a>
                  ) : (
                    <span className="font-mono text-label-sm uppercase text-outline shrink-0 tabular-nums">
                      {meeting.durationLabel}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Priority Mail */}
        <div className="flex flex-col gap-gutter-sm">
          <header className="flex items-baseline justify-between gap-gutter-sm pb-gutter-sm border-b border-outline-variant">
            <h2 className="font-headline text-headline-md text-on-surface">
              Priority Mail
            </h2>
            <Badge variant="numeric">{gmail.threads.length}</Badge>
          </header>

          {gmail.status === 'disconnected' ? (
            <div className="flex flex-col gap-2 py-2">
              <p className="font-body text-body-sm text-on-surface-variant">
                {getDisconnectedCopy(gmail.reason).description}
              </p>
              <form action={connectGoogleWorkspace}>
                <button
                  type="submit"
                  className="font-mono text-label-sm uppercase text-primary hover:underline cursor-pointer"
                >
                  Reconnect
                </button>
              </form>
            </div>
          ) : gmail.status === 'error' ? (
            <div className="flex items-center justify-between gap-gutter-sm py-2">
              <p className="font-body text-body-sm text-error">
                {gmail.errorMessage || 'Unable to load priority messages.'}
              </p>
              <button
                type="button"
                onClick={() => void handleRefresh()}
                className="font-mono text-label-sm uppercase text-primary hover:underline shrink-0 cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : gmail.threads.length === 0 ? (
            <p className="font-body text-body-sm text-outline py-2">
              Inbox clear. No priority messages awaiting follow-up.
            </p>
          ) : (
            <ul className="flex flex-col divide-y divide-outline-variant">
              {gmail.threads.map((thread) => (
                <li key={thread.id} className="py-2.5">
                  <a
                    href={thread.threadUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group flex flex-col gap-0.5"
                  >
                    <div className="flex items-center justify-between gap-gutter-sm">
                      <span className="font-title text-title-md text-on-surface group-hover:text-primary transition-colors duration-120 truncate">
                        {thread.senderName}
                      </span>
                      <span className="font-mono text-label-sm text-outline tabular-nums shrink-0">
                        {thread.receivedLabel}
                      </span>
                    </div>
                    <p className="font-body text-body-sm text-on-surface-variant group-hover:text-on-surface transition-colors duration-120 line-clamp-2">
                      {thread.subject}
                    </p>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Card>
  );
}
