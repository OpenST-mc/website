import { act, cleanup, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import HealthPage from "../../src/features/health/HealthPage";
import { useHealthCheck } from "../../src/features/health/hooks/useHealthCheck";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("health probes", () => {
  it("treats a failed health HTTP response as offline", async () => {
    vi.stubGlobal("fetch", async (url: string) =>
      Response.json({}, { status: url.endsWith("/health") ? 503 : 200 }),
    );
    const { result } = renderHook(() => useHealthCheck());
    await waitFor(() => expect(result.current.overall).not.toBe("loading"));
    expect(result.current.data.api.status).toBe("offline");
    expect(result.current.overall).toBe("partial_outage");
  });

  it("aborts outstanding probes when the health page unmounts", () => {
    const signals: AbortSignal[] = [];
    vi.stubGlobal("fetch", (_url: string, init?: RequestInit) => {
      if (init?.signal) signals.push(init.signal);
      return new Promise<Response>(() => {});
    });
    const { unmount } = renderHook(() => useHealthCheck());
    expect(signals).toHaveLength(3);
    unmount();
    expect(signals.every((signal) => signal.aborted)).toBe(true);
  });
});

it.each([
  [200, 200, 200, "operational"],
  [503, 503, 503, "major_outage"],
  [200, 200, 404, "partial_outage"],
])("combines portal %i, API %i and CDN %i responses as %s", async (portal, api, cdn, overall) => {
  vi.stubGlobal("fetch", async (url: string) =>
    Response.json({}, { status: url === "/" ? portal : url.endsWith("/health") ? api : cdn }),
  );
  const { result } = renderHook(() => useHealthCheck());
  await waitFor(() => expect(result.current.overall).toBe(overall));
});

it("keeps an opaque CDN response unverified after the CORS probe fails", async () => {
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    if (!url.startsWith("https://cdn.openstmc.com/")) return Response.json({ region: "TEST" });
    if (init?.mode !== "no-cors") throw new TypeError("CORS unavailable");
    const response = new Response(null);
    Object.defineProperty(response, "type", { value: "opaque" });
    return response;
  });
  vi.stubGlobal("fetch", fetcher);
  const { result } = renderHook(() => useHealthCheck());
  await waitFor(() => expect(result.current.overall).toBe("unverified"));
  expect(result.current.data.cdn).toEqual({ status: "unverified", ping: null });
  expect(result.current.data.api.region).toBe("TEST");
  expect(fetcher).toHaveBeenCalledTimes(4);
});

it("aborts the CDN fallback when the health page unmounts", async () => {
  let fallbackSignal: AbortSignal | null | undefined;
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (!url.startsWith("https://cdn.openstmc.com/")) return Response.json({});
    if (init?.mode !== "no-cors") throw new TypeError("CORS unavailable");
    fallbackSignal = init.signal;
    return new Promise<Response>(() => {});
  });
  const { unmount } = renderHook(() => useHealthCheck());
  await waitFor(() => expect(fallbackSignal).toBeDefined());
  expect(fallbackSignal?.aborted).toBe(false);
  unmount();
  expect(fallbackSignal?.aborted).toBe(true);
});

it("clears successful endpoint states after the browser goes offline", async () => {
  vi.stubGlobal("fetch", async () => Response.json({}));
  const { result } = renderHook(() => useHealthCheck());
  await waitFor(() => expect(result.current.overall).toBe("operational"));
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  act(() => result.current.refresh());
  expect(result.current.overall).toBe("offline");
  for (const endpoint of Object.values(result.current.data))
    expect(endpoint.status).toBe("offline");
});

it("renders the original local-offline badge and clears endpoint availability", async () => {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  render(<HealthPage />);
  expect(await screen.findByText("LOCAL OFFLINE", { exact: true })).toBeTruthy();
  expect(screen.getAllByText("UNAVAILABLE", { exact: true })).toHaveLength(3);
});
