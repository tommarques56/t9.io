import * as SecureStore from "expo-secure-store";
import type { AccountSnapshot } from "@t9.io/client-runtime/account/sync";

const KEY = "t9io.account.snapshot.v1";

export async function readLocalAccountSnapshot(): Promise<AccountSnapshot> {
  const raw = await SecureStore.getItemAsync(KEY);
  if (raw === null) {
    return { settings: {}, preferences: {}, linkedEnvironments: [], cloudProjects: [] };
  }
  try {
    return JSON.parse(raw) as AccountSnapshot;
  } catch {
    return { settings: {}, preferences: {}, linkedEnvironments: [], cloudProjects: [] };
  }
}

export async function writeLocalAccountSnapshot(snapshot: AccountSnapshot): Promise<void> {
  await SecureStore.setItemAsync(KEY, JSON.stringify(snapshot));
}
