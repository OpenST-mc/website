import type { NoticeKind } from "./notify";

/** Shared layout classes for declarative and imperative notices. */
export const noticeClasses = {
  container: "fixed bottom-6 right-6 z-[999] flex flex-col gap-3 w-[min(24rem,calc(100vw-3rem))]",
  notice:
    "flex items-start gap-3 rounded-xl border px-4 py-3 shadow-2xl backdrop-blur-md bg-black/80",
  message: "text-sm leading-relaxed break-words flex-1",
  dismiss: "shrink-0 text-white/60 hover:text-white transition-colors text-sm leading-none mt-0.5",
};

/** Visual styles associated with each notice severity. */
export const noticeKindStyles: Record<NoticeKind, string> = {
  info: "border-sky-500/30 bg-sky-500/10 text-sky-200",
  success: "border-emerald-500/30 bg-emerald-500/10 text-emerald-200",
  error: "border-red-500/30 bg-red-500/10 text-red-200",
};
