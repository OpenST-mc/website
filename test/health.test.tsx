import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { useHealthCheck } from '../src/hooks/useHealthCheck';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('health probes', () => {
  it('treats a failed health HTTP response as offline', async () => {
    vi.stubGlobal('fetch', async (url: string) => Response.json({}, { status: url.endsWith('/health') ? 503 : 200 }));
    const { result } = renderHook(() => useHealthCheck());
    await waitFor(() => expect(result.current.overall).not.toBe('loading'));
    expect(result.current.data.api.status).toBe('offline');
    expect(result.current.overall).toBe('partial_outage');
  });

  it('aborts outstanding probes when the health page unmounts', () => {
    const signals: AbortSignal[] = [];
    vi.stubGlobal('fetch', (_url: string, init?: RequestInit) => {
      if (init?.signal) signals.push(init.signal);
      return new Promise<Response>(() => {});
    });
    const { unmount } = renderHook(() => useHealthCheck());
    expect(signals).toHaveLength(3);
    unmount();
    expect(signals.every((signal) => signal.aborted)).toBe(true);
  });
});
