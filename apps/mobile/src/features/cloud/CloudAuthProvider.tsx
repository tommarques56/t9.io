import { useEffect, type ReactNode } from "react";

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
  useEffect(() => {
    if (!cloudEnabled) return;
    void restoreMobileSupabaseSession();
  }, []);
  return props.children;
}
