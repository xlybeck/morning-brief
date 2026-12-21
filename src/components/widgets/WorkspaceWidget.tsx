import { ArrowUpRight } from 'lucide-react';
import { connectGoogleWorkspace } from '@/app/auth/actions';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import type {
  WorkspaceCalendarBriefing,
  WorkspaceGmailBriefing,
} from '@/types/briefing';

interface WorkspaceWidgetProps {
  calendar: WorkspaceCalendarBriefing;
  gmail: WorkspaceGmailBriefing;
}

export function WorkspaceWidget({ calendar, gmail }: WorkspaceWidgetProps) {
  const isDisconnected =
    calendar.status === 'disconnected' && gmail.status === 'disconnected';

  if (isDisconnected) {
    return (
      <Card variant="action" className="h-full">
        <div className="flex flex-col gap-gutter-md">
          <header className="flex items-baseline justify-between gap-gutter-sm pb-gutter-sm border-b border-outline-variant">
            <h2 className="font-headline text-headline-md text-on-surface">
              Google Workspace
            </h2>
            <span className="font-mono text-label-sm uppercase text-outline">
              OFFLINE
            </span>
          </header>
          <p className="font-body text-body-sm text-on-surface-variant text-pretty">
            Connect Google Workspace with read-only access to view today&apos;s scheduled meetings with video links and priority Gmail threads requiring a reply.
          </p>
          <ul className="font-mono text-label-sm text-outline flex flex-col gap-1">
            <li>· gmail.readonly</li>
            <li>· calendar.readonly</li>
          </ul>
        </div>
        <footer className="pt-gutter-sm border-t border-outline-variant">
          <form action={connectGoogleWorkspace}>
            <Button type="submit" variant="primary" className="w-full">
              Connect Google Workspace
            </Button>
          </form>
        </footer>
      </Card>
    );
  }

  return (
    <Card variant="elevated" className="h-full gap-gutter-lg">
      {/* Today's Scheduled Meetings */}
      <div className="flex flex-col gap-gutter-sm">
        <header className="flex items-baseline justify-between gap-gutter-sm pb-gutter-sm border-b border-outline-variant">
          <h2 className="font-headline text-headline-md text-on-surface">
            Today&apos;s Meetings
          </h2>
          <span className="font-mono text-label-sm uppercase text-outline tabular-nums">
            {calendar.meetings.length} SCHEDULED
          </span>
        </header>

        {calendar.status === 'error' ? (
          <p className="font-body text-body-sm text-error py-2">
            {calendar.errorMessage || 'Unable to reach Google Calendar.'}
          </p>
        ) : calendar.meetings.length === 0 ? (
          <p className="font-body text-body-sm text-outline py-2">
            No meetings scheduled on your primary calendar today.
          </p>
        ) : (
          <ul className="flex flex-col divide-y divide-outline-variant">
            {calendar.meetings.map((meeting, idx) => (
              <li
                key={meeting.id}
                className="py-gutter-sm flex items-baseline justify-between gap-gutter-sm"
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

      {/* Gmail Priority Inbox */}
      <div className="flex flex-col gap-gutter-sm">
        <header className="flex items-baseline justify-between gap-gutter-sm pb-gutter-sm border-b border-outline-variant">
          <h2 className="font-headline text-headline-md text-on-surface">
            Gmail · Reply Needed
          </h2>
          <Badge variant="numeric">{gmail.threads.length}</Badge>
        </header>

        {gmail.status === 'error' ? (
          <p className="font-body text-body-sm text-error py-2">
            {gmail.errorMessage || 'Unable to reach Gmail.'}
          </p>
        ) : gmail.threads.length === 0 ? (
          <p className="font-body text-body-sm text-outline py-2">
            Inbox clear — no priority threads awaiting follow-up.
          </p>
        ) : (
          <ul className="flex flex-col divide-y divide-outline-variant">
            {gmail.threads.map((thread) => (
              <li key={thread.id} className="py-gutter-sm">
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
    </Card>
  );
}
