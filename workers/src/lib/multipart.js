import { MAX_ARCHIVE_BYTES } from './validation.js';

/** Enforce actual multipart bytes while parsing a bounded stream. */
export async function readArchiveForm(request) {
  if (Number(request.headers.get('Content-Length')) > MAX_ARCHIVE_BYTES) return null;
  let bytes = 0;
  const body = request.body?.pipeThrough(
    new TransformStream({
      transform(chunk, controller) {
        bytes += chunk.byteLength;
        if (bytes > MAX_ARCHIVE_BYTES) {
          controller.error(new Error('Payload Too Large'));
          return;
        }
        controller.enqueue(chunk);
      },
    }),
  );
  try {
    // Avoid collecting a second complete multipart Blob first.
    return await new Response(body, { headers: request.headers }).formData();
  } catch (error) {
    if (bytes > MAX_ARCHIVE_BYTES) return null;
    throw error;
  }
}
