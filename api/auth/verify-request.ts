import { authHandler } from "../../src/lib/auth/auth-server";

// Explicit Auth.js route for /api/auth/verify-request.
/** Run this endpoint on the Vercel Edge runtime. */
export const config = { runtime: "edge" as const };

export default authHandler;
