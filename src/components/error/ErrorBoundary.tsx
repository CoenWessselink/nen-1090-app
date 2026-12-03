import { Component, ErrorInfo, PropsWithChildren, ReactNode } from 'react';
import { ApplicationErrorPanel } from '@/components/error/ApplicationErrorPanel';
import { captureClientException } from '@/lib/sentry';

type State = {
  error: Error | null;
};

export class ErrorBoundary extends Component<PropsWithChildren, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error("Frontend error boundary", error, errorInfo);
    void captureClientException(error, { componentStack: errorInfo.componentStack });
  }

  override render(): ReactNode {
    if (this.state.error) {
      return <ApplicationErrorPanel error={this.state.error} />;
    }

    return this.props.children;
  }
}
