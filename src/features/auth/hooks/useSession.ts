import { useCallback, useEffect, useRef, useState } from "react";

import { getSession } from "../../../lib/auth/auth";
import type { Session, SessionUser } from "../../../lib/contracts/types";

/** Client session loading and authentication state. */
export type SessionStatus = "loading" | "authenticated" | "unauthenticated";

/** Session data and authentication actions for client consumers. */
export interface UseSessionResult {
  user: SessionUser | null;
  isAdmin: boolean;
  status: SessionStatus;
  refresh: () => void;
}

// Read sessions in useEffect so SSG never accesses browser state.
/** Load client session data while ignoring stale request results. */
export function useSession(): UseSessionResult {
  const [session, setSession] = useState<Session | null>(null);
  const [status, setStatus] = useState<SessionStatus>("loading");
  const requestId = useRef(0);

  const refresh = useCallback(() => {
    const id = ++requestId.current;
    setStatus("loading");
    getSession()
      .then((s) => {
        // Only the most recent request may update the session state.
        if (requestId.current !== id) return;
        setSession(s);
        setStatus(s?.user ? "authenticated" : "unauthenticated");
      })
      .catch(() => {
        if (requestId.current !== id) return;
        setSession(null);
        setStatus("unauthenticated");
      });
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return {
    user: session?.user ?? null,
    isAdmin: Boolean(session?.user?.isAdmin),
    status,
    refresh,
  };
}
