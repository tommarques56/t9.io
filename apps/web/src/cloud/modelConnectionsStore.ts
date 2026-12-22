import type { AccountModelConnection } from "@t9.io/client-runtime/account/models";

const KEY = "t9io:model-connections:v1";

export function readLocalModelConnections(): AccountModelConnection[] {
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw === null ? [] : (JSON.parse(raw) as AccountModelConnection[]);
  } catch {
    return [];
  }
}

export function writeLocalModelConnections(
  connections: ReadonlyArray<AccountModelConnection>,
): void {
  window.localStorage.setItem(KEY, JSON.stringify(connections));
}
