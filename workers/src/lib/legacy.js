// Worker-first rollout: the deployed site uses the root key for both
// signatures, and sends unversioned editor writes through its proxy.
export function verifyLegacySignature(verify, secret, payload, signature) {
  return signature ? verify(secret, payload, signature) : false;
}

export async function readLegacyAdminUpload(request) {
  const form = await request.formData();
  const file = form.get('file');
  if (!(file instanceof File)) return null;
  return { folder: form.get('folder'), name: file.name, size: file.size, body: file.stream() };
}

export function adminRevision(input, proxy, current) {
  return proxy?.legacy && input.revision === undefined ? current : input.revision;
}
