import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { pathToFileURL } from 'node:url';
import type { DownloadManifest } from '../data/download-contract.ts';

type Middleware = (request: IncomingMessage, response: ServerResponse, next?: () => void) => void;

/** Mirror the production download API and asset rewrite locally. */
export function downloadMiddleware(root: string, assets: string): Middleware {
  const manifest: DownloadManifest = JSON.parse(
    fs.readFileSync(path.join(root, 'data/litematic-downloads.json'), 'utf8'),
  );
  const hashes = new Set(Object.values(manifest.files).map((file) => file.sha256));
  return (request, response, next) => {
    const serve = async () => {
      const url = new URL(request.url ?? '/', 'http://localhost');
      if (url.pathname === '/api/download') {
        const query = Object.fromEntries(
          [...new Set(url.searchParams.keys())].map((key) => {
            const values = url.searchParams.getAll(key);
            return [key, values.length === 1 ? values[0] : values];
          }),
        );
        const module = await import(/* @vite-ignore */ pathToFileURL(path.join(root, 'api/download.js')).href);
        await module.default(Object.assign(request, { query }), response);
        return;
      }
      if (!url.pathname.startsWith('/downloads/')) {
        if (next) next();
        else {
          response.statusCode = 404;
          response.end();
        }
        return;
      }
      const [, hash, encodedName] = url.pathname.match(/^\/downloads\/([a-f0-9]{64})\/([^/]+)$/) ?? [];
      let filename = '';
      try {
        filename = decodeURIComponent(encodedName ?? '');
      } catch {
        // Invalid escapes cannot become a download filename.
      }
      if (
        !hash ||
        !hashes.has(hash) ||
        !filename ||
        /[/\\]/.test(filename) ||
        Array.from(filename).some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)
      ) {
        response.statusCode = 404;
        response.end();
        return;
      }
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        response.statusCode = 405;
        response.setHeader('Allow', 'GET, HEAD');
        response.end();
        return;
      }
      const file = path.join(assets, hash);
      const info = fs.statSync(file);
      const encoded = encodeURIComponent(filename).replace(
        /[!'()*]/g,
        (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase(),
      );
      response.setHeader('Content-Type', 'application/octet-stream');
      response.setHeader('Content-Length', info.size);
      response.setHeader('Content-Disposition', "attachment; filename*=UTF-8''" + encoded);
      response.setHeader('X-Content-SHA256', hash);
      response.setHeader('ETag', '"' + hash + '"');
      response.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      if (request.method === 'HEAD') response.end();
      else
        fs.createReadStream(file)
          .on('error', () => response.destroy())
          .pipe(response);
    };
    void serve().catch(() => {
      if (response.headersSent) response.destroy();
      else {
        response.statusCode = 500;
        response.end('Download unavailable');
      }
    });
  };
}
