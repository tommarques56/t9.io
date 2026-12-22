import { useEffect, type ReactNode } from "react";

import { useAccountEnvironmentAutoConnect } from "../../hooks/useAccountEnvironmentAutoConnect";
import { cloudAccountService, deactivateCloudRelayAccount } from "./cloudAccountService";
import { hasCloudPublicConfig } from "./publicConfig";
import { getMobileSupabaseAccountSource, restoreMobileSupabaseSession } from "./supabaseAuth";

const cloudEnabled = hasCloudPublicConfig();

if (cloudEnabled) {
  void restoreMobileSupabaseSession().then(() => {
    cloudAccountService.attach(getMobileSupabaseAccountSource());
  });
} else {
  deactivateCloudRelayAccount();
}

export function CloudAuthProvider(props: { readonly children: ReactNode }) {
  useAccountEnvironmentAutoConnect();
  // oxlint-disable-next-line t9io/no-unreasoned-state-sync -- restores the persisted Supabase session when the provider mounts
  useEffect(() => {
    if (!cloudEnabled) return;
    void restoreMobileSupabaseSession();
  }, []);
  return props.children;
}
