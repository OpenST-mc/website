import { decode } from "@auth/core/jwt";

import {
  adminGrantSalt,
  adminUploadKey,
  deriveWorkerKey,
} from "../../../src/lib/auth/worker-keys.ts";

export async function openAdminGrant(request, env, action) {
  const grant = request.headers.get("authorization")?.match(/^Upload (\S+)$/)?.[1];
  if (!grant || !env.WORKER_PROXY_SECRET) return null;
  try {
    const secret = await deriveWorkerKey(env.WORKER_PROXY_SECRET, adminUploadKey);
    const claims = await decode({ token: grant, secret, salt: adminGrantSalt });
    return claims?.action === action && claims.exp > Date.now() / 1000 ? claims : null;
  } catch {
    return null;
  }
}
