import { decode } from '@auth/core/jwt';

export async function openAdminGrant(request, env, action) {
  const grant = request.headers.get('authorization')?.match(/^Upload (\S+)$/)?.[1];
  if (!grant || !env.UPLOAD_TOKEN_SECRET) return null;
  try {
    const claims = await decode({ token: grant, secret: env.UPLOAD_TOKEN_SECRET, salt: 'openst-admin-upload-v1' });
    return claims?.action === action && claims.exp > Date.now() / 1000 ? claims : null;
  } catch {
    return null;
  }
}
