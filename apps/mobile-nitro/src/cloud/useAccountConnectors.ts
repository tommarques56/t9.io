import {
  readAccountConnectors,
  readPendingGithubCreates,
  type AccountConnectorSummary,
  type PendingGithubCreate,
} from "@t9.io/client-runtime/account/connectors";
import { useEffect, useState } from "react";

import { pullAccountSnapshot, readSupabaseSession } from "./supabaseClient.ts";

const EMPTY_CONNECTORS: AccountConnectorSummary = {
  githubAccount: null,
  githubAccounts: [],
  providers: [],
};

export function useAccountConnectors(signedIn: boolean) {
  const [connectors, setConnectors] = useState<AccountConnectorSummary>(EMPTY_CONNECTORS);
  const [pending, setPending] = useState<ReadonlyArray<PendingGithubCreate>>([]);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const requestKey = signedIn ? "in" : "";

  useEffect(() => {
    let cancelled = false;
    if (!signedIn) return;
    void readSupabaseSession()
      .then((session) => (session === null ? null : pullAccountSnapshot(session)))
      .then((snapshot) => {
        if (cancelled || snapshot === null) return;
        setConnectors(readAccountConnectors(snapshot.settings));
        setPending(readPendingGithubCreates(snapshot.settings));
        setLoadedKey(requestKey);
      })
      .catch(() => {
        if (!cancelled) setLoadedKey(requestKey);
      });
    return () => {
      cancelled = true;
    };
  }, [signedIn, requestKey]);

  const ready = signedIn && loadedKey === requestKey;
  return {
    connectors: ready ? connectors : EMPTY_CONNECTORS,
    pending: ready ? pending : [],
    loading: signedIn && !ready,
  };
}
