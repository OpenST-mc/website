import { useCallback, useEffect, useRef, useState } from "react";

import { parseHealthExtra } from "../../../lib/contracts/schema";
import { notify } from "../../../lib/feedback/notify";
import { readJsonSafe } from "../../../lib/http/http";

const portalUrl = "/";
const apiHealthUrl = "https://api.openstmc.com/health";
const cdnHealthUrl =
  "https://cdn.openstmc.com/https:/raw.githubusercontent.com/OpenST-mc/archive/main/README.md";

/** Availability state of one probed endpoint. */
export type EndpointStatus = "unknown" | "unverified" | "online" | "offline";
/** Combined service state displayed by the health page. */
export type OverallStatus =
  | "loading"
  | "unverified"
  | "operational"
  | "partial_outage"
  | "major_outage"
  | "offline";

/** Latest result and latency for a health endpoint. */
export interface EndpointState {
  status: EndpointStatus;
  ping: number | null;
}

/** Probe results shared by the health page controls. */
export interface HealthData {
  portal: EndpointState;
  api: EndpointState & { region?: string; upstream?: string };
  cdn: EndpointState;
}

const initial: HealthData = {
  portal: { status: "unknown", ping: null },
  api: { status: "unknown", ping: null },
  cdn: { status: "unknown", ping: null },
};

const offlineEndpoint: EndpointState = { status: "offline", ping: null };

async function probe(url: string, signal: AbortSignal): Promise<HealthData["api"]> {
  const start = Date.now();
  const options: RequestInit = {
    method: url === apiHealthUrl ? "GET" : "HEAD",
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.any([signal, AbortSignal.timeout(6000)]),
  };

  try {
    const response = await fetch(url, options).catch((error: unknown) => {
      if (url !== cdnHealthUrl || !(error instanceof TypeError)) throw error;
      // CDN error pages can omit CORS headers. Keep opaque responses
      // unverified; no-cors requests must allow redirects.
      return fetch(url, { ...options, mode: "no-cors", redirect: "follow" });
    });
    if (response.type === "opaque") return { status: "unverified", ping: null };
    if (!response.ok) return offlineEndpoint;
    const ping = Date.now() - start;
    const extra = url === apiHealthUrl ? parseHealthExtra(await readJsonSafe(response)) : {};
    return { status: "online", ping, ...extra };
  } catch {
    return offlineEndpoint;
  }
}

/** Health probe state and actions exposed to page components. */
export interface HealthCheck {
  data: HealthData;
  overall: OverallStatus;
  refresh: () => void;
  copyDebug: () => void;
}

// Probe the portal, API and CDN every 30 seconds; keep effects
// client-side and surface failures through shared notices.
/** Poll service availability and expose refresh and debug actions. */
export function useHealthCheck(): HealthCheck {
  const [data, setData] = useState<HealthData>(initial);
  const [overall, setOverall] = useState<OverallStatus>("loading");
  const inFlight = useRef<AbortController | null>(null);

  const check = useCallback(async () => {
    if (inFlight.current) return;
    const controller = new AbortController();
    inFlight.current = controller;
    const signal = controller.signal;
    try {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        setData({ portal: offlineEndpoint, api: offlineEndpoint, cdn: offlineEndpoint });
        setOverall("offline");
        return;
      }

      const [portal, api, cdn] = await Promise.all([
        probe(portalUrl, signal),
        probe(apiHealthUrl, signal),
        probe(cdnHealthUrl, signal),
      ]);
      if (signal.aborted) return;
      setData({ portal, api, cdn });

      const statuses = [portal.status, api.status, cdn.status];
      if (statuses.every((status) => status === "offline")) setOverall("major_outage");
      else if (statuses.includes("offline")) setOverall("partial_outage");
      else if (statuses.includes("unverified")) setOverall("unverified");
      else setOverall("operational");
    } finally {
      if (inFlight.current === controller) inFlight.current = null;
    }
  }, []);

  useEffect(() => {
    void check();
    const id = window.setInterval(() => void check(), 30000);
    return () => {
      window.clearInterval(id);
      inFlight.current?.abort();
      inFlight.current = null;
    };
  }, [check]);

  const copyDebug = useCallback(() => {
    const d = data;
    const statusText = (endpoint: EndpointState) =>
      endpoint.status === "online" ? `${endpoint.ping}ms` : endpoint.status;
    const info = [
      "OpenST Status Report",
      "---",
      `Portal: ${statusText(d.portal)}`,
      `API: ${statusText(d.api)}`,
      `CDN: ${statusText(d.cdn)}`,
      `Node: ${d.api.region || "Unknown"}`,
      `Upstream: ${d.api.upstream || "Unknown"}`,
      `Time: ${new Date().toISOString()}`,
    ].join("\n");
    navigator.clipboard
      .writeText(info)
      .then(() => notify("success", "诊断信息已复制到剪贴板"))
      .catch(() => notify("error", "复制失败，请检查浏览器剪贴板权限"));
  }, [data]);

  return { data, overall, refresh: () => void check(), copyDebug };
}
