import { GUEST_ACCOUNT, type AccountSessionSnapshot } from "@t9.io/client-runtime/account/session";
import { useEffect, useState } from "react";

import { setHostedModelsSignedIn } from "../cloud/hostedModelsGate";
import {
  getSupabaseClient,
  readSupabaseSession,
  syncAccountSnapshot,
} from "../cloud/supabaseClient";

export function useAccountSession(): AccountSessionSnapshot & { refresh: () => void } {
  const [snapshot, setSnapshot] = useState<AccountSessionSnapshot>(GUEST_ACCOUNT);
  const [generation, setGeneration] = useState(0);

  // oxlint-disable-next-line t9io/no-unreasoned-state-sync -- keeps the account snapshot in step with the Supabase auth client while mounted
  useEffect(() => {
    let cancelled = false;
    const applySession = (session: Awaited<ReturnType<typeof readSupabaseSession>>) => {
      if (cancelled) return;
      if (session === null) {
        setHostedModelsSignedIn(false);
        setSnapshot(GUEST_ACCOUNT);
        return;
      }
      setHostedModelsSignedIn(true);
      setSnapshot({
        signedIn: true,
        accountId: session.user.id,
        email: session.user.email ?? null,
        accessToken: session.access_token,
      });
      void syncAccountSnapshot(session).catch(() => undefined);
    };
    void readSupabaseSession().then(applySession);
    const supabase = getSupabaseClient();
    const subscription = supabase?.auth.onAuthStateChange((_event, session) => {
      applySession(session);
    }).data.subscription;
    return () => {
      cancelled = true;
      subscription?.unsubscribe();
    };
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- generation is the refresh trigger, not a value the effect reads
  }, [generation]);

  return {
    ...snapshot,
    refresh: () => setGeneration((value) => value + 1),
  };
}
