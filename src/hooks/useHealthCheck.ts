import { useCallback, useEffect, useRef, useState } from 'react';
import { readJsonSafe } from '../lib/http';
import { notify } from '../lib/notify';
import { parseHealthExtra } from '../lib/schema';

const PORTAL_URL = '/';
const API_HEALTH_URL = 'https://api.openstmc.com/health';
const CDN_HEALTH_URL = 'https://cdn.openstmc.com/https:/raw.githubusercontent.com/OpenST-mc/archive/main/README.md';

export type EndpointStatus = 'unknown' | 'unverified' | 'online' | 'offline';
export type OverallStatus = 'loading' | 'unverified' | 'operational' | 'partial_outage' | 'major_outage' | 'offline';

export interface EndpointState {
  status: EndpointStatus;
  ping: number | null;
}

export interface HealthData {
  portal: EndpointState;
  api: EndpointState & { region?: string; upstream?: string };
  cdn: EndpointState;
}

const INITIAL: HealthData = {
  portal: { status: 'unknown', ping: null },
  api: { status: 'unknown', ping: null },
  cdn: { status: 'unknown', ping: null },
};

const OFFLINE: EndpointState = { status: 'offline', ping: null };

async function probe(url: string): Promise<HealthData['api']> {
  const start = Date.now();
  const options: RequestInit = {
    method: url === API_HEALTH_URL ? 'GET' : 'HEAD',
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(6000),
  };

  try {
    const response = await fetch(url, options).catch((error: unknown) => {
      if (url !== CDN_HEALTH_URL || !(error instanceof TypeError)) throw error;
      // CDN 错误页可能没有 CORS 头。参见 src/hooks/opaque-health-is-unverified.adr.md。
      // 浏览器要求 no-cors 请求允许重定向。
      return fetch(url, { ...options, mode: 'no-cors', redirect: 'follow' });
    });
    if (response.type === 'opaque') return { status: 'unverified', ping: null };
    if (!response.ok) return OFFLINE;
    const ping = Date.now() - start;
    const extra = url === API_HEALTH_URL ? parseHealthExtra(await readJsonSafe(response)) : {};
    return { status: 'online', ping, ...extra };
  } catch {
    return OFFLINE;
  }
}

export interface HealthCheck {
  data: HealthData;
  overall: OverallStatus;
  refresh: () => void;
  copyDebug: () => void;
}

// 系统状态拨测：主站 / API / CDN，30s 轮询。副作用限定在 effect；失败有统一提示。
export function useHealthCheck(): HealthCheck {
  const [data, setData] = useState<HealthData>(INITIAL);
  const [overall, setOverall] = useState<OverallStatus>('loading');
  const dataRef = useRef(data);
  dataRef.current = data;
  const inFlight = useRef(false);

  const check = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setData({ portal: OFFLINE, api: OFFLINE, cdn: OFFLINE });
        setOverall('offline');
        return;
      }

      const [portal, api, cdn] = await Promise.all([probe(PORTAL_URL), probe(API_HEALTH_URL), probe(CDN_HEALTH_URL)]);
      setData({ portal, api, cdn });

      const statuses = [portal.status, api.status, cdn.status];
      if (statuses.every((status) => status === 'offline')) setOverall('major_outage');
      else if (statuses.includes('offline')) setOverall('partial_outage');
      else if (statuses.includes('unverified')) setOverall('unverified');
      else setOverall('operational');
    } finally {
      inFlight.current = false;
    }
  }, []);

  useEffect(() => {
    void check();
    const id = window.setInterval(() => void check(), 30000);
    return () => window.clearInterval(id);
  }, [check]);

  const copyDebug = useCallback(() => {
    const d = dataRef.current;
    const statusText = (endpoint: EndpointState) =>
      endpoint.status === 'online' ? `${endpoint.ping}ms` : endpoint.status;
    const info = `OpenST Status Report\n---\nPortal: ${statusText(d.portal)}\nAPI: ${statusText(d.api)}\nCDN: ${statusText(d.cdn)}\nNode: ${d.api.region || 'Unknown'}\nUpstream: ${d.api.upstream || 'Unknown'}\nTime: ${new Date().toISOString()}`;
    navigator.clipboard
      .writeText(info)
      .then(() => notify('success', '诊断信息已复制到剪贴板'))
      .catch(() => notify('error', '复制失败，请检查浏览器剪贴板权限'));
  }, []);

  return { data, overall, refresh: () => void check(), copyDebug };
}
