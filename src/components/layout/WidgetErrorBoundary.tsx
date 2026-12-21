'use client';

import { Component, type ReactNode } from 'react';
import { Button } from '@/components/ui/Button';

interface Props {
  title: string;
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

function formatSafeErrorMessage(error: Error): string {
  const msg = error?.message?.trim() || '';
  if (
    !msg ||
    /Minified React error|react\.dev\/errors|Server Components render/i.test(msg)
  ) {
    return 'This section is temporarily unavailable.';
  }
  return msg;
}

export class WidgetErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: formatSafeErrorMessage(error),
    };
  }

  componentDidCatch() {
    // Error isolated to this widget boundary
  }

  render() {
    if (this.state.hasError) {
      return (
        <article className="h-full bg-surface-container-low border border-outline-variant rounded p-gutter-lg flex flex-col justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-sm">
            <h3 className="font-headline text-headline-md text-on-surface">
              {this.props.title}
            </h3>
            <p className="font-body text-body-sm text-on-surface-variant">
              {this.state.message}
            </p>
          </div>
          <div>
            <Button
              variant="secondary"
              onClick={() => this.setState({ hasError: false, message: '' })}
            >
              Try again
            </Button>
          </div>
        </article>
      );
    }

    return this.props.children;
  }
}
