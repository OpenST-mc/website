import GitHub from '@auth/core/providers/github';
import { Auth, type AuthConfig } from '@auth/core';

import { hasRepoPush } from './admin-policy';

// Configure Auth.js for the explicit Vercel Edge authentication
// routes.
// Store administrator status in the session and GitHub tokens only in
// encrypted HttpOnly JWTs; server proxies alone decode and forward
// them.
/**
 * Keep GitHub tokens server-side while exposing safe session data.
 */
export const authConfig: AuthConfig = {
  providers: [
    GitHub({
      clientId: process.env.AUTH_GITHUB_ID ?? '',
      clientSecret: process.env.AUTH_GITHUB_SECRET ?? '',
      authorization: { params: { scope: 'read:user user:email public_repo' } },
    }),
  ],
  secret: process.env.AUTH_SECRET,
  basePath: '/api/auth',
  trustHost: true,
  session: { strategy: 'jwt' },
  callbacks: {
    async jwt({ token, account, profile }) {
      if (account?.access_token) {
        token.ghToken = account.access_token;
        const login = (profile as { login?: string } | undefined)?.login;
        if (login) token.login = login;
        token.isAdmin = await hasRepoPush(account.access_token);
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        (session.user as { isAdmin?: boolean }).isAdmin = Boolean(token.isAdmin);
        const login = token.login as string | undefined;
        if (login) session.user.name = session.user.name ?? login;
      }
      return session;
    },
  },
};

// Share one handler across explicit auth routes; bare API catch-alls
// match a single segment on Vercel, so each route needs its own file.
/** Serve the explicit Auth.js routes through one configuration. */
export function authHandler(request: Request): Promise<Response> {
  return Auth(request, authConfig);
}
