import { getCORSHeaders } from '../lib/http.js';
import { isExpired, submissionBucket, SubmissionStorageError } from '../lib/submission-storage.js';

/** Stream only unexpired objects from the temporary namespace. */
export async function handleTemporaryDownload({ request, env, url }) {
  const headers = new Headers({
    ...getCORSHeaders(request),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  const fail = (status, error) => {
    headers.set('Content-Type', 'application/json');
    return new Response(request.method === 'HEAD' ? null : JSON.stringify({ error }), { status, headers });
  };
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    headers.set('Allow', 'GET, HEAD, OPTIONS');
    return fail(405, 'Method Not Allowed');
  }
  const path = url.pathname.match(
    /^\/tmp\/submissions\/([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/(archive\.zip|preview\.(?:png|jpg|jpeg|webp))$/,
  );
  if (!path) return fail(400, 'Invalid temporary file path');

  try {
    const bucket = submissionBucket(env);
    const key = `submissions/tmp/${path[1]}/${path[2]}`;
    const object = await (request.method === 'HEAD' ? bucket.head(key) : bucket.get(key));
    if (!object || isExpired(object)) {
      await object?.body?.cancel();
      return fail(410, 'Temporary file expired or unavailable');
    }
    headers.set('Content-Type', object.httpMetadata.contentType);
    headers.set('Content-Disposition', object.httpMetadata.contentDisposition);
    headers.set('Content-Length', String(object.size));
    return new Response(request.method === 'HEAD' ? null : object.body, { headers });
  } catch (error) {
    return fail(
      error instanceof SubmissionStorageError ? error.status : 502,
      error instanceof SubmissionStorageError ? error.message : 'Temporary storage read failed',
    );
  }
}
