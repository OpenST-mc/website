import { useCallback, useEffect, useRef, useState } from 'react';
import generation from '../../../../data/archive-history-generation.json' with { type: 'json' };
import { parseArchiveHistory, parseArchiveHistoryGeneration } from '../../../lib/contracts/archive-history';
import type { ArchiveHistoryDocument } from '../../../lib/contracts/archive-history';

interface HistoryState {
  key: string;
  attempt: number;
  status: 'idle' | 'loading' | 'success' | 'error';
  document: ArchiveHistoryDocument | null;
}

/** Load expanded history and isolate canceled or stale responses. */
export function useArchiveHistory(subId: string, enabled: boolean) {
  const key = `${generation.revision}/${generation.generation}/${subId}`;
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<HistoryState>({ key, attempt, status: 'idle', document: null });
  const cache = useRef<{ key: string; document: ArchiveHistoryDocument } | null>(null);
  const retry = useCallback(() => {
    cache.current = null;
    setAttempt((value) => value + 1);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const cached = cache.current;
    if (cached?.key === key) {
      setState({ key, attempt, status: 'success', document: cached.document });
      return;
    }
    const controller = new AbortController();
    let active = true;
    // Keep cancellation and timeout attached through response
    // body parsing.
    const timeout = setTimeout(() => controller.abort(), 10000);
    setState({ key, attempt, status: 'loading', document: null });
    const load = async () => {
      try {
        const descriptor = parseArchiveHistoryGeneration(generation);
        const response = await fetch(
          `/archive/data/history/${descriptor.generation}/${encodeURIComponent(subId)}.json`,
          { signal: controller.signal },
        );
        if (!response.ok) throw new Error('稿件历史请求失败');
        const document = parseArchiveHistory(await response.json(), { ...descriptor, subId });
        if (!active || controller.signal.aborted) return;
        cache.current = { key, document };
        setState({ key, attempt, status: 'success', document });
      } catch {
        if (active) setState({ key, attempt, status: 'error', document: null });
      } finally {
        clearTimeout(timeout);
      }
    };
    void load();
    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [subId, key, enabled, attempt]);

  const current = state.key === key && state.attempt === attempt;
  return {
    status: !enabled ? 'idle' : current ? state.status : 'loading',
    document: enabled && current ? state.document : null,
    retry,
  };
}
