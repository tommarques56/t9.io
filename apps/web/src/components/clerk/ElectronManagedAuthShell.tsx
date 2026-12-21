import type { ReactNode } from "react";

import { ManagedRelayAuthProvider } from "../../cloud/managedAuth";
import { SupabaseAuthProvider } from "../../cloud/supabaseAuth";

export default function ElectronManagedAuthShell({
  children,
}: {
  readonly publishableKey?: string;
  readonly children: ReactNode;
}) {
  return (
    <SupabaseAuthProvider>
      <ManagedRelayAuthProvider>{children}</ManagedRelayAuthProvider>
    </SupabaseAuthProvider>
  );
}
