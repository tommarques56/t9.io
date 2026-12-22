import { GUEST_ACCOUNT, type AccountSessionSnapshot } from "@t9.io/client-runtime/account/session";
import { useEffect, useState, useSyncExternalStore } from "react";

import { setHostedModelsSignedIn } from "../cloud/hostedModelsGate";
import { syncAccountSnapshot, type Session } from "../cloud/supabaseClient";
import {
  getMobileAuthSnapshot,
  restoreMobileSupabaseSession,
  subscribeMobileAuth,
} from "../features/cloud/supabaseAuth";

function snapshotFromSession(session: Session | null): AccountSessionSnapshot {
  if (session === null) return GUEST_ACCOUNT;
  return {
    signedIn: true,
    accountId: session.user.id,
    email: session.user.email ?? null,
    accessToken: session.access_token,
  };
}

function accountSessionFromAuth(): Session | null {
  const current = getMobileAuthSnapshot().session;
  if (current === null) return null;
  return {
    access_token: current.access_token,
    user: { id: current.user.id, email: current.user.email ?? null },
  };
}

export function useAccountSession(): AccountSessionSnapshot & { refresh: () => void } {
  const auth = useSyncExternalStore(
    subscribeMobileAuth,
    getMobileAuthSnapshot,
    getMobileAuthSnapshot,
  );
  const [generation, setGeneration] = useState(0);
  const session = auth.loaded ? accountSessionFromAuth() : null;
  const snapshot = snapshotFromSession(session);

  // oxlint-disable-next-line t9io/no-unreasoned-state-sync -- hosted models and the account snapshot follow the signed-in Supabase session
  useEffect(() => {
    setHostedModelsSignedIn(auth.session !== null);
    if (!auth.loaded || auth.session === null) return;
    void syncAccountSnapshot({
      access_token: auth.session.access_token,
      user: { id: auth.session.user.id, email: auth.session.user.email ?? null },
    }).catch(() => undefined);
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- refresh() bumps generation to re-sync the account snapshot
  }, [auth.loaded, auth.session, generation]);

  return {
    ...snapshot,
    refresh: () => {
      void restoreMobileSupabaseSession();
      setGeneration((value) => value + 1);
    },
  };
}
