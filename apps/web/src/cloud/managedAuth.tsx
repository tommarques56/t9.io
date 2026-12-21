import {
  createCloudAccountService,
  ManagedRelay,
  setManagedRelaySession,
} from "@t9.io/client-runtime/relay";
import {
  reportAtomCommandResult,
  runAtomCommand,
  settleAsyncResult,
  squashAtomCommandFailure,
} from "@t9.io/client-runtime/state/runtime";
import * as Effect from "effect/Effect";
import { useEffect, type ReactNode } from "react";

import { environmentCatalog } from "../connection/catalog";
import { runtime } from "../lib/runtime";
import { appAtomRegistry } from "../rpc/atomRegistry";
import { useClerk } from "./supabaseAuth";

export function deactivateManagedRelayAuthentication(): void {
  setManagedRelaySession(appAtomRegistry, null);
}

export function activateManagedRelayAuthentication(
  accountId: string,
  readClerkToken: () => Promise<string | null>,
): void {
  setManagedRelaySession(appAtomRegistry, {
    accountId,
    readClerkToken,
  });
}

type ClerkInstance = ReturnType<typeof useClerk>;

function clerkTokenReader(clerk: ClerkInstance): () => Promise<string | null> {
  return async () => (clerk.session ? await clerk.session.getToken() : null);
}

async function cleanUpManagedRelayAccount(): Promise<void> {
  const [removal, tokenReset] = await Promise.all([
    runAtomCommand(appAtomRegistry, environmentCatalog.removeRelayEnvironments, undefined, {
      reportFailure: false,
      reportDefect: false,
    }),
    settleAsyncResult(() =>
      runtime.runPromiseExit(
        ManagedRelay.ManagedRelayClient.pipe(Effect.flatMap((client) => client.resetTokenCache)),
      ),
    ),
  ]);
  reportAtomCommandResult(tokenReset, { label: "cloud account cleanup" });
  if (removal._tag !== "Success") throw squashAtomCommandFailure(removal);
}

const managedRelayAccountService = createCloudAccountService<ClerkInstance>({
  deactivate: deactivateManagedRelayAuthentication,
  detach: deactivateManagedRelayAuthentication,
  cleanUp: cleanUpManagedRelayAccount,
  activate: ({ source, accountId }) =>
    activateManagedRelayAuthentication(accountId, clerkTokenReader(source)),
});

function accountSource(clerk: ClerkInstance) {
  return {
    addListener: (
      listener: (resources: {
        readonly client?: { readonly id?: string | null } | null;
        readonly user?: { readonly id: string } | null;
      }) => void,
    ) => {
      const emit = () => {
        listener({
          client: { id: "supabase" },
          user: clerk.user ? { id: clerk.user.id } : clerk.status === "loading" ? undefined : null,
        });
      };
      emit();
      const timer = window.setInterval(emit, 1_000);
      return () => window.clearInterval(timer);
    },
  };
}

export function ManagedRelayAuthProvider({ children }: { readonly children: ReactNode }) {
  const clerk = useClerk();
  // oxlint-disable-next-line t9io/no-unreasoned-state-sync -- attaches the Supabase session to the managed relay account service for the provider's lifetime
  useEffect(() => managedRelayAccountService.attach(accountSource(clerk) as never), [clerk]);
  return children;
}
