import { getCORSHeaders } from './http.js';

let uploading = false;

/** Bound live multipart buffers across one isolate's uploads. */
export async function withUploadSlot(request, upload) {
  if (uploading) {
    // Drain without retaining bytes so HTTP can finish cleanly.
    try {
      await request.body?.pipeTo(new WritableStream());
    } catch {
      // Disconnected clients still receive no storage writes.
    }
    return Response.json(
      { error: 'Upload busy; please retry shortly' },
      {
        status: 503,
        headers: { ...getCORSHeaders(request), 'Retry-After': '1', 'Cache-Control': 'no-store' },
      },
    );
  }
  uploading = true;
  try {
    return await upload();
  } finally {
    uploading = false;
  }
}
