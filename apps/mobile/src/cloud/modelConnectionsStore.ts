import * as SecureStore from "expo-secure-store";
import type { AccountModelConnection } from "@t9.io/client-runtime/account/models";

const KEY = "t9io.model.connections.v1";

export async function readLocalModelConnections(): Promise<AccountModelConnection[]> {
  const raw = await SecureStore.getItemAsync(KEY);
  if (raw === null) return [];
  try {
    return JSON.parse(raw) as AccountModelConnection[];
  } catch {
    return [];
  }
}

export async function writeLocalModelConnections(
  connections: ReadonlyArray<AccountModelConnection>,
): Promise<void> {
  await SecureStore.setItemAsync(KEY, JSON.stringify(connections));
}
