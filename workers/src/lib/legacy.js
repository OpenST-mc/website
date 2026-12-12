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

// The deployed page embeds this HTTPS marker in its issue.
// Replace the whole link before forwarding to GitHub.
export const reviewMarker = 'https://api.openstmc.com/#telegram-review';

export function replaceLegacyReviewLink(body) {
  return body.replace(
    `> **存档审核直连下载 (国内加速)**: [点击下载投稿全量包](${reviewMarker})`,
    '> **存档审核**: 请在 Telegram 审核群下载投稿全量包。',
  );
}
