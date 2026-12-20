import type { ReactNode } from "react";

import { ErrorBoundary } from "../components/feedback/ErrorBoundary";
import { Toaster } from "../components/feedback/Toaster";

// Wrap every page with render error recovery and shared notices.
/** Provide page error recovery and shared client notifications. */
export default function Wrapper({ children }: { children: ReactNode }) {
  return (
    <ErrorBoundary>
      {children}
      <Toaster />
    </ErrorBoundary>
  );
}
