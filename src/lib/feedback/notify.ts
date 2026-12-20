// Use shared notices instead of blocking browser alerts.
// Subscribe through useSyncExternalStore; imports stay safe during
// SSG.

/** Notice severity used for appearance and display duration. */
export type NoticeKind = "info" | "success" | "error";

/** Visible notification data shared by all notice renderers. */
export interface Notice {
  id: number;
  kind: NoticeKind;
  message: string;
}

const holdMs: Record<NoticeKind, number> = { info: 6000, success: 6000, error: 10000 };

let snapshot: readonly Notice[] = [];
const listeners = new Set<() => void>();
const timers = new Map<number, ReturnType<typeof setTimeout>>();
let nextId = 1;

function emit(): void {
  for (const listener of listeners) listener();
}

/** Publish a notice and schedule its severity-specific expiration. */
export function notify(kind: NoticeKind, message: string): number {
  const id = nextId++;
  snapshot = [...snapshot, { id, kind, message }];
  timers.set(
    id,
    setTimeout(() => dismissNotice(id), holdMs[kind]),
  );
  emit();
  return id;
}

/** Remove a notice and cancel its pending expiration timer. */
export function dismissNotice(id: number): void {
  const timer = timers.get(id);
  if (timer !== undefined) {
    clearTimeout(timer);
    timers.delete(id);
  }
  const next = snapshot.filter((notice) => notice.id !== id);
  if (next.length !== snapshot.length) {
    snapshot = next;
    emit();
  }
}

/** Read the stable snapshot used by notice subscribers. */
export function getNotices(): readonly Notice[] {
  return snapshot;
}

/** Subscribe to notice changes and return an unsubscribe function. */
export function subscribeNotices(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Stable empty snapshot shared by SSG and the first client render.
 */
export const emptyNotices: readonly Notice[] = [];

/** Clear notices and pending timers between tests. */
export function resetNotices(): void {
  for (const timer of timers.values()) clearTimeout(timer);
  timers.clear();
  snapshot = [];
  emit();
}
