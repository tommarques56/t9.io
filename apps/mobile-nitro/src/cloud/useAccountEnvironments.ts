import type { LinkedEnvironmentRecord } from "@t9.io/client-runtime/account/sync";
import { useEffect, useState } from "react";

import { listAccountEnvironments, readSupabaseSession } from "./supabaseClient.ts";

export function useAccountEnvironments(signedIn: boolean) {
  const [environments, setEnvironments] = useState<ReadonlyArray<LinkedEnvironmentRecord>>([]);
  const [error, setError] = useState<string | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const requestKey = signedIn ? "in" : "";

  useEffect(() => {
    let cancelled = false;
    if (!signedIn || tick < 0) return;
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
    const timer = setInterval(() => setTick((value) => value + 1), 4_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [signedIn, requestKey, tick]);

  const ready = signedIn && loadedKey === requestKey;
  return {
    environments: ready ? environments : [],
    error: ready ? error : null,
    loading: signedIn && !ready,
    refresh: () => setTick((value) => value + 1),
  };
}
