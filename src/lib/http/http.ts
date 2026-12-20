// Normalize HTTP failures and enforce AbortController timeouts.
// Retry only idempotent reads with bounded backoff; never retry
// writes.

/** Normalized HTTP failure categories for callers and notices. */
export type HttpErrorCode = "timeout" | "aborted" | "network" | "invalid-json";

/** Carry normalized request failures and their response metadata. */
export class HttpError extends Error {
  readonly code: HttpErrorCode;
  readonly status: number;
  readonly url: string;

  constructor(
    message: string,
    options: { code: HttpErrorCode; url: string; status?: number; cause?: unknown },
  ) {
    super(message, { cause: options.cause });
    this.name = "HttpError";
    this.code = options.code;
    this.status = options.status ?? 0;
    this.url = options.url;
  }
}

/** Timeout and bounded retry options for idempotent requests. */
export interface HttpOptions extends RequestInit {
  /** Timeout per attempt in milliseconds; defaults to 10000. */
  timeoutMs?: number;
  /** Retries after the first idempotent attempt; defaults to zero. */
  retries?: number;
  /** Initial exponential backoff in milliseconds; defaults to 300. */
  retryDelayMs?: number;
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

async function attempt(url: string, timeoutMs: number, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const external = init.signal;
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onExternalAbort = (): void => controller.abort();
  if (external) {
    if (external.aborted) controller.abort();
    else external.addEventListener("abort", onExternalAbort, { once: true });
  }

  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (error) {
    if (timedOut)
      throw new HttpError(`请求超时（${timeoutMs}ms）`, { code: "timeout", url, cause: error });
    if (external?.aborted || (error instanceof DOMException && error.name === "AbortError")) {
      throw new HttpError("请求已取消", { code: "aborted", url, cause: error });
    }
    throw new HttpError("网络请求失败", { code: "network", url, cause: error });
  } finally {
    clearTimeout(timer);
    external?.removeEventListener("abort", onExternalAbort);
  }
}

/**
 * Normalize fetch errors and timeouts; retry GET/HEAD only when
 * requested.
 */
export async function httpFetch(url: string, options: HttpOptions = {}): Promise<Response> {
  const { timeoutMs = 10000, retries = 0, retryDelayMs = 300, ...init } = options;
  const method = (init.method ?? "GET").toUpperCase();
  const idempotent = method === "GET" || method === "HEAD";
  const maxAttempts = idempotent ? Math.max(1, retries + 1) : 1;

  let lastError: unknown;
  for (let attemptIndex = 0; attemptIndex < maxAttempts; attemptIndex += 1) {
    if (attemptIndex > 0) await sleep(retryDelayMs * 2 ** (attemptIndex - 1));
    try {
      const response = await attempt(url, timeoutMs, init);
      if (idempotent && response.status >= 500 && attemptIndex < maxAttempts - 1) continue;
      return response;
    } catch (error) {
      lastError = error;
      const retryable = error instanceof HttpError && error.code === "network";
      if (!retryable || attemptIndex === maxAttempts - 1) throw error;
    }
  }
  throw lastError;
}

/**
 * Read JSON or throw HttpError, including for successful non-JSON
 * responses.
 */
export async function fetchJson<T = unknown>(
  url: string,
  options: HttpOptions = {},
): Promise<{ data: T; response: Response }> {
  const response = await httpFetch(url, options);
  const text = await response.text();
  try {
    return { data: JSON.parse(text) as T, response };
  } catch (error) {
    throw new HttpError("响应不是合法 JSON", {
      code: "invalid-json",
      url,
      status: response.status,
      cause: error,
    });
  }
}

/**
 * Read optional JSON; return undefined on failure instead of
 * throwing.
 */
export async function readJsonSafe(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}
