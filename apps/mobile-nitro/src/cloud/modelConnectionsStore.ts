import type { AccountModelConnection } from "@t9.io/client-runtime/account/models";

const KEY = "t9io.model.connections.v1";
let memory: AccountModelConnection[] = [];

export async function readLocalModelConnections(): Promise<AccountModelConnection[]> {
  try {
    const raw = globalThis.localStorage?.getItem(KEY);
    if (raw) return JSON.parse(raw) as AccountModelConnection[];
  } catch {
    // Nitro preview may not expose localStorage.
  }
  return memory;
}

export async function writeLocalModelConnections(
  connections: ReadonlyArray<AccountModelConnection>,
): Promise<void> {
  memory = [...connections];
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(connections));
  } catch {
    // Keep the in-memory copy.
  }
}
