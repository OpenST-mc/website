import { Component, type ErrorInfo, type ReactNode } from "react";

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
}

// Recover from render errors with a retryable page fallback.
/** Recover from page render errors through a retryable fallback. */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("[ErrorBoundary]", error, info.componentStack);
  }

  private readonly reset = (): void => {
    this.setState({ error: null });
  };

  override render(): ReactNode {
    if (this.state.error) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-black p-6 text-gray-300">
          <div className="space-y-4 text-center">
            <h1 className="text-2xl font-bold text-white">页面渲染出错</h1>
            <p className="text-sm break-all text-gray-500">{this.state.error.message}</p>
            <button
              type="button"
              onClick={this.reset}
              className="rounded bg-white px-4 py-2 text-black transition hover:bg-gray-200"
            >
              重试
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
