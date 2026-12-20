// OpenST API Hub V5.1 "Universal Portal" (Security Enhanced)
import { getConfig } from './lib/config.js';
import { verifyWorkerProxy } from './lib/crypto.js';
import { getCORSHeaders, handleCORS } from './lib/http.js';
import { withUploadSlot } from './lib/upload-slot.js';
import { handleCheckAdmin, handleExchangeToken, handleLogout, handleSession } from './routes/auth.js';
import { handleAdmin } from './routes/admin.js';
import { handleTemporaryDownload } from './routes/temporary.js';
import {
  handleArchiveUpload,
  handleDownload,
  handleHealth,
  handleSubmitIssue,
  handleWikiSubmit,
} from './routes/public.js';

export default {
  async fetch(request, env, ctx) {
    try {
      return await route(request, env, ctx);
    } catch {
      // Hide internal error details in production responses.
      return Response.json({ error: 'Internal Server Error' }, { status: 500, headers: getCORSHeaders(request) });
    }
  },
};

async function route(request, env, ctx) {
  // Reject abusive requests before routing them to application
  // handlers.
  const cf = request.cf || {};
  const asn = cf.asn || cf.geoip?.asnum;

  // Read comma-separated blocked ASNs from runtime configuration.
  const blacklistAsns = (env.BLACKLIST_ASNS || '132203,133478')
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => !isNaN(n));
  if (blacklistAsns.includes(asn)) {
    // Include CORS and ASN diagnostics so blocked visitors can
    // investigate.
    return new Response(JSON.stringify({ error: 'Blocked Infrastructure', asn: asn }), {
      status: 403,
      headers: { ...getCORSHeaders(request), 'Content-Type': 'application/json' },
    });
  }

  const url = new URL(request.url);

  if (request.method === 'OPTIONS') {
    return handleCORS(request);
  }

  // Load secrets from the environment rather than source code.
  const config = getConfig(env);

  if (url.pathname.startsWith('/tmp/submissions/')) {
    return handleTemporaryDownload({ request, env, url });
  }

  // Verify service signatures from the authenticated site proxy.
  let proxy = null;
  if (url.pathname.startsWith('/api/admin/') || url.pathname === '/api/submit-issue') {
    proxy = await verifyWorkerProxy(request, env);
    if (!proxy && request.headers.has('x-openst-proxy-v2')) {
      return new Response('Invalid proxy signature', { status: 403, headers: getCORSHeaders(request) });
    }
  }

  // Exchange OAuth tokens into HttpOnly cookies; never expose tokens
  // to clients.
  if (url.pathname === '/api/exchange-token') {
    return handleExchangeToken({ request, url, config });
  }

  // Read user and permission data through the HttpOnly session
  // cookie.
  if (url.pathname === '/api/session') {
    return handleSession({ request, config });
  }

  // Clear the HttpOnly cookie when signing out.
  if (url.pathname === '/api/logout' && request.method === 'POST') {
    return handleLogout({ request });
  }

  // Keep the WAF-compatible session alias and its logout=1 option.
  if (url.pathname === '/api/check-admin') {
    return handleCheckAdmin({ request, url, config });
  }

  if (url.pathname.startsWith('/api/admin/') && request.method === 'POST') {
    return handleAdmin({ request, env, config, proxy });
  }

  // Require short-lived Vercel upload authorization for submission
  // relays.
  if (
    request.method === 'POST' &&
    (url.pathname === '/api/archive-upload' || url.pathname === '/api/archive-upload/')
  ) {
    return withUploadSlot(request, () => handleArchiveUpload({ request, env, url }));
  }

  // Resolve download targets dynamically through the relay.
  if (url.pathname.startsWith('/dl/')) {
    return handleDownload({ request, url, config });
  }

  // Proxy Issue creation so browsers never need GitHub tokens.
  if (url.pathname === '/api/submit-issue' && request.method === 'POST') {
    return handleSubmitIssue({ request, proxyToken: proxy?.token });
  }

  // Expose a lightweight health endpoint.
  if (url.pathname === '/health') {
    return handleHealth({ request, ctx });
  }

  // Handle Wiki submissions separately from archive submissions.
  if (url.pathname === '/api/wiki/submit-archive' && request.method === 'POST') {
    return withUploadSlot(request, () => handleWikiSubmit({ request, env, url }));
  }

  return new Response('OpenST Hub Online', { headers: getCORSHeaders(request) });
}
