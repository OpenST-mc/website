import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
if (process.platform !== 'win32') throw new Error('Process high-water measurement currently requires Windows');
await mkdir('.vitest/r2', { recursive: true });
const require = createRequire(import.meta.url);
const wranglerRequire = createRequire(require.resolve('wrangler/package.json'));
const { Miniflare, convertV4MiniflareOptions } = wranglerRequire('miniflare');
const workerBuild = await build({
  entryPoints: ['workers/src/index.js'],
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'browser',
});
const authBuild = await build({
  entryPoints: ['src/lib/auth/proxy-sign.ts'],
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'node',
});
await writeFile('.vitest/r2/r2-memory-auth.mjs', authBuild.outputFiles[0].text);
const { signUploadToken } = await import(pathToFileURL(path.resolve('.vitest/r2/r2-memory-auth.mjs')).href);
const secret = 'local-memory-measurement-only';

function processes() {
  const raw = execFileSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      'ConvertTo-Json -Compress -InputObject @(Get-Process workerd -ErrorAction SilentlyContinue | Select-Object Id,WorkingSet64,PeakWorkingSet64,PrivateMemorySize64)',
    ],
    { encoding: 'utf8', windowsHide: true },
  );
  return JSON.parse(raw);
}

async function connect(url) {
  const ws = new WebSocket(url);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  let nextId = 0;
  const pending = new Map();
  ws.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    const request = pending.get(message.id);
    if (!request) return;
    pending.delete(message.id);
    if (message.error) request.reject(new Error(JSON.stringify(message.error)));
    else request.resolve(message.result);
  };
  return {
    ws,
    call(method, params = {}) {
      const id = ++nextId;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(id);
          reject(new Error(`Inspector timeout: ${method}`));
        }, 10000);
        pending.set(id, {
          resolve: (value) => {
            clearTimeout(timer);
            resolve(value);
          },
          reject,
        });
        ws.send(JSON.stringify({ id, method, params }));
      });
    },
  };
}

function multipart(size) {
  const prefix = new TextEncoder().encode(
    '--memory\r\nContent-Disposition: form-data; name="name"\r\n\r\nMemory\r\n' +
      '--memory\r\nContent-Disposition: form-data; name="preview"; filename="preview.png"\r\n' +
      'Content-Type: image/png\r\n\r\np\r\n' +
      '--memory\r\nContent-Disposition: form-data; name="zip"; filename="archive.zip"\r\nContent-Type: application/zip\r\n\r\n',
  );
  const suffix = new TextEncoder().encode('\r\n--memory--\r\n');
  const fileSize = size - prefix.byteLength - suffix.byteLength;
  let remaining = fileSize;
  let state = 0;
  const chunk = new Uint8Array(64 * 1024).fill(42);
  return {
    fileSize,
    body: new ReadableStream({
      pull(controller) {
        if (state === 0) {
          state = 1;
          controller.enqueue(prefix);
          return;
        }
        if (remaining > 0) {
          const count = Math.min(remaining, chunk.length);
          controller.enqueue(chunk.subarray(0, count));
          remaining -= count;
          return;
        }
        controller.enqueue(suffix);
        controller.close();
      },
    }),
  };
}

async function scenario(concurrency) {
  console.log('starting scenario', concurrency);
  const before = processes().map(({ Id }) => Id);
  const script = workerBuild.outputFiles[0].text;
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      name: 'memory',
      modules: true,
      script,
      compatibilityDate: '2026-02-06',
      inspectorPort: 0,
      r2Buckets: ['SUBMISSION_BUCKET'],
      bindings: { WORKER_PROXY_SECRET: secret },
    }),
  );
  let inspector;
  try {
    const ready = await mf.ready;
    const inspectorUrl = await mf.getInspectorURL();
    inspectorUrl.protocol = 'http:';
    const targets = await (await fetch(new URL('/json/list', inspectorUrl))).json();
    inspector = await connect(targets.find(({ id }) => id === 'core:user:memory').webSocketDebuggerUrl);
    console.log('inspector connected');
    await inspector.call('Runtime.enable');
    const send = async (size, check = false) => {
      const { token } = await signUploadToken(secret, 'memory-user');
      const { body, fileSize } = multipart(size);
      const response = await fetch(new URL('/api/archive-upload', ready), {
        method: 'POST',
        body,
        duplex: 'half',
        signal: globalThis.AbortSignal.timeout(30000),
        headers: {
          origin: 'https://openstmc.com',
          'content-type': 'multipart/form-data; boundary=memory',
          'content-length': String(size),
          'x-openst-upload-token': token,
          'x-openst-upload-user': 'memory-user',
        },
      });
      const text = await response.text();
      if (response.status === 503 && concurrency > 1) return { status: 503, fileSize };
      if (!response.ok) throw new Error(`Upload ${response.status}: ${text}`);
      const result = JSON.parse(text);
      if (check) {
        const download = await fetch(result.downloadUrl);
        if (Number(download.headers.get('content-length')) !== fileSize) throw new Error('Stored length mismatch');
        let length = 0;
        for await (const bytes of download.body) {
          length += bytes.length;
          if (bytes.some((value) => value !== 42)) throw new Error('Stored bytes mismatch');
        }
        if (length !== fileSize) throw new Error('Downloaded length mismatch');
      }
      return { status: response.status, fileSize, result };
    };
    await send(2048);
    console.log('warm upload complete');
    const baseline = await inspector.call('Runtime.getHeapUsage');
    const processBaseline = processes().filter(({ Id }) => !before.includes(Id));
    let peak = { ...baseline };
    let peakAccountedBytes = 0;
    let sampling = true;
    let samples = 0;
    const sampler = (async () => {
      while (sampling) {
        const usage = await inspector.call('Runtime.getHeapUsage');
        for (const [key, value] of Object.entries(usage)) peak[key] = Math.max(peak[key] ?? 0, value);
        peakAccountedBytes = Math.max(
          peakAccountedBytes,
          usage.usedSize + usage.embedderHeapUsedSize + usage.backingStorageSize,
        );
        samples += 1;
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
    })();
    let results;
    try {
      results = await Promise.all(Array.from({ length: concurrency }, () => send(50 * 1024 * 1024)));
    } finally {
      sampling = false;
      await sampler;
    }
    const processAfter = processes().filter(({ Id }) => !before.includes(Id));
    const verification = await send(50 * 1024 * 1024, true);
    const report = {
      concurrency,
      parser: 'bounded-direct-formData',
      multipartBytes: 50 * 1024 * 1024,
      baseline,
      peak,
      peakAccountedBytes,
      samples,
      processBaseline,
      processAfter,
      statuses: results.map(({ status }) => status),
      verifiedArchiveBytes: verification.fileSize,
    };
    console.log(JSON.stringify(report));
    return report;
  } finally {
    inspector?.ws.close();
    await mf.dispose();
  }
}

const reports = [];
for (const concurrency of [1, 2]) reports.push(await scenario(concurrency));
await writeFile('.vitest/r2/r2-memory-guarded-report.json', JSON.stringify(reports, null, 2));
