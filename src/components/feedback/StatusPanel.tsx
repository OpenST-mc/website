import type { ReactNode } from "react";

interface StatusPanelProps {
  variant: "loading" | "empty" | "error";
  title: ReactNode;
  description?: ReactNode;
  onRetry?: () => void;
  retryLabel?: string;
}

// Share loading, empty and retryable failure panels across pages.
/**
 * Present loading, empty and retryable failure states consistently.
 */
export function StatusPanel({
  variant,
  title,
  description,
  onRetry,
  retryLabel = "重试",
}: StatusPanelProps) {
  return (
    <div
      role={variant === "error" ? "alert" : "status"}
      aria-live={variant === "error" ? "assertive" : "polite"}
      className="flex flex-col items-center gap-3 py-20 text-center"
    >
      {variant === "loading" ? (
        <div
          aria-hidden="true"
          className="h-8 w-8 animate-spin rounded-full border-2 border-white/10 border-t-white/60"
        />
      ) : null}
      <p className={`text-sm ${variant === "error" ? "text-red-300" : "text-gray-400"}`}>{title}</p>
      {description ? (
        <p className="max-w-sm text-xs leading-relaxed text-gray-400">{description}</p>
      ) : null}
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className={
            "mt-2 rounded-lg border border-white/10 bg-white/5 px-4 py-2 text-xs " +
            "font-bold text-white/80 hover:bg-white/10 hover:text-white " +
            "transition-colors"
          }
        >
          {retryLabel}
        </button>
      ) : null}
    </div>
  );
}
