import type { AccountSnapshot } from "@t9.io/client-runtime/account/sync";

const KEY = "t9io.account.snapshot.v1";
let memory: AccountSnapshot = {
  settings: {},
  preferences: {},
  linkedEnvironments: [],
  cloudProjects: [],
};

export async function readLocalAccountSnapshot(): Promise<AccountSnapshot> {
  try {
    const raw = globalThis.localStorage?.getItem(KEY);
    if (raw) return JSON.parse(raw) as AccountSnapshot;
  } catch {
    // Nitro preview may not expose localStorage.
  }
  return memory;
}

export async function writeLocalAccountSnapshot(snapshot: AccountSnapshot): Promise<void> {
  memory = snapshot;
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(snapshot));
  } catch {
    // Keep the in-memory copy.
  }
}
