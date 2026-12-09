"use client";

import { Component, type ReactNode } from "react";
import { Mishap, mishapButton } from "@/components/paper/Mishap";
import * as Sentry from "@sentry/nextjs";

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error("ErrorBoundary caught:", error, info.componentStack);
    Sentry.captureException(error, {
      extra: { componentStack: info.componentStack },
    });
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null });
  };

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) return this.props.fallback;
      return (
        <Mishap
          kicker="SOMETHING BROKE"
          title="This screen hit a snag."
          actions={
            <button type="button" onClick={this.handleReset} style={mishapButton(true)}>
              Try again
            </button>
          }
        >
          Your entries are safe on this device.
        </Mishap>
      );
    }
    return this.props.children;
  }
}
