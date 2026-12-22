import {
  readAccountConnectors,
  readPendingGithubCreates,
  type AccountConnectorSummary,
  type PendingGithubCreate,
} from "@t9.io/client-runtime/account/connectors";
import { useEffect, useState } from "react";

import { pullAccountSnapshot, readSupabaseSession } from "../cloud/supabaseClient";
import { useAccountSession } from "./useAccountSession";

const EMPTY_CONNECTORS: AccountConnectorSummary = {
  githubAccount: null,
  githubAccounts: [],
  providers: [],
};

export function useAccountConnectors() {
  const account = useAccountSession();
  const [connectors, setConnectors] = useState<AccountConnectorSummary>(EMPTY_CONNECTORS);
  const [pending, setPending] = useState<ReadonlyArray<PendingGithubCreate>>([]);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const requestKey = account.signedIn ? (account.accountId ?? "") : "";

  // oxlint-disable-next-line t9io/no-unreasoned-state-sync -- connector names live on the signed-in account snapshot
  useEffect(() => {
    let cancelled = false;
    if (!account.signedIn) return;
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
  }, [account.signedIn, requestKey]);

  const ready = account.signedIn && loadedKey === requestKey;
  return {
    signedIn: account.signedIn,
    connectors: ready ? connectors : EMPTY_CONNECTORS,
    pending: ready ? pending : [],
    loading: account.signedIn && !ready,
  };
}
