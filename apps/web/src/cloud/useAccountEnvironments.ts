import type { LinkedEnvironmentRecord } from "@t9.io/client-runtime/account/sync";
import { useEffect, useState } from "react";

import { useAccountSession } from "../hooks/useAccountSession";
import { listAccountEnvironments, readSupabaseSession } from "./supabaseClient";

export function useAccountEnvironments() {
  const account = useAccountSession();
  const [environments, setEnvironments] = useState<ReadonlyArray<LinkedEnvironmentRecord>>([]);
  const [error, setError] = useState<string | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const requestKey = account.signedIn ? (account.accountId ?? "") : "";

  // oxlint-disable-next-line t9io/no-unreasoned-state-sync -- account environments live in Supabase and refresh when the signed-in session changes
  useEffect(() => {
    let cancelled = false;
    if (!account.signedIn || account.accountId === null || tick < 0) return;
    void readSupabaseSession()
      .then((session) => (session === null ? [] : listAccountEnvironments(session)))
      .then((next) => {
        if (cancelled) return;
        setEnvironments(next);
        setError(null);
        setLoadedKey(requestKey);
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        setError(cause instanceof Error ? cause.message : null);
        setLoadedKey(requestKey);
      });
    const timer = window.setInterval(() => setTick((value) => value + 1), 4_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [account.signedIn, account.accountId, requestKey, tick]);

  const ready = account.signedIn && loadedKey === requestKey;
  return {
    environments: ready ? environments : [],
    error: ready ? error : null,
    loading: account.signedIn && !ready,
    refresh: () => setTick((value) => value + 1),
  };
}
