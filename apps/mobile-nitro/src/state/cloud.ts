import {
  endpointOrigin,
  redeemAccountEnvironmentSession,
} from "@t9.io/client-runtime/account/environment-session";
import {
  BearerConnectionCredential,
  BearerConnectionProfile,
  BearerConnectionRegistration,
  BearerConnectionTarget,
  hasRelayRoute,
  RelayConnectionRegistration,
  RelayConnectionTarget,
} from "@t9.io/client-runtime/connection";
import {
  createManagedRelayQueryManager,
  deregisterManagedRelayEnvironment,
  ManagedRelay,
  managedRelaySessionAtom,
  readManagedRelaySnapshotState,
  setManagedRelaySession,
} from "@t9.io/client-runtime/relay";
import { createRelayEnvironmentDiscoveryAtoms } from "@t9.io/client-runtime/state/relay";
import {
  createRuntimeCommand,
  runAtomCommand,
  squashAtomCommandFailure,
} from "@t9.io/client-runtime/state/runtime";
import type { EnvironmentId } from "@t9.io/contracts";
import type { RelayHostRequest } from "@t9.io/contracts/relay";
import { useAtomValue } from "@effect/atom-react";
import type { Session } from "@supabase/supabase-js";
import { T9UIKit } from "app-t9uikit";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { AsyncResult, Atom } from "effect/reactivity";
import { msg } from "gt-i18n";
import type { ViewController } from "nitro-ui-renderer";

import {
  getNitroSupabaseClient,
  listAccountEnvironments,
  readSupabaseSession,
  signOutAccount,
} from "../cloud/supabaseClient.ts";
import { presentAccountSignIn } from "../features/settings/AccountSignInSheet.tsx";
import {
  setPushRegistrationSession,
  unregisterPushDevice,
} from "../features/notifications/pushRegistration.ts";
import { connectionAtomRuntime, relayAtomRuntime } from "../connection/runtime.ts";
import { m as mNow } from "../i18n/messages.ts";
import { onAppStateChange } from "../platform/deviceSignals.ts";
import { markStartupPhase } from "../platform/startupTrace.ts";
import { environmentCatalog } from "./environments.ts";
import { appAtomRegistry } from "./registry.ts";
import { forgetRelayAccount, rememberRelayAccount } from "./relaySessionRestore.ts";

export interface CloudAccount {
  readonly userId: string;
  readonly email: string | null;
}

/** The signed-in T9 Connect account, or `null`. Read with `useAtomValue`. */
export const cloudAccountAtom = Atom.make<CloudAccount | null>(null).pipe(
  Atom.keepAlive,
  Atom.withLabel("nitro:cloud-account"),
);

export const relayEnvironmentDiscovery =
  createRelayEnvironmentDiscoveryAtoms(connectionAtomRuntime);

/** Environments on the account that this device has not added yet. */
export const availableRelayEnvironmentsAtom = Atom.make((get) => {
  const discovery = get(relayEnvironmentDiscovery.stateValueAtom);
  const catalog = get(environmentCatalog.catalogValueAtom);
  const registered = new Set<string>();
  for (const [environmentId, entry] of catalog.entries) {
    if (hasRelayRoute(entry)) registered.add(environmentId);
  }
  return [...discovery.environments.values()].filter(
    (entry) => !registered.has(entry.environment.environmentId),
  );
}).pipe(Atom.withLabel("nitro:available-relay-environments"));

/** False until Clerk has loaded the stored client, like Clerk's `isLoaded`. */
export const cloudAccountLoadedAtom = Atom.make(false).pipe(
  Atom.keepAlive,
  Atom.withLabel("nitro:cloud-account-loaded"),
);

/** The account's registered servers, for the T9 Connect profile page. */
export const managedRelayQueries = createManagedRelayQueryManager(relayAtomRuntime, {
  onHostLinked: (registry) =>
    void runAtomCommand(registry, relayEnvironmentDiscovery.refreshAfterMutation, undefined),
});

export const deregisterRelayEnvironment = createRuntimeCommand(connectionAtomRuntime, {
  label: "nitro:cloud:deregister-environment",
  concurrency: {
    mode: "serial",
    key: (input: { readonly accountId: string; readonly environmentId: EnvironmentId }) =>
      input.accountId,
  },
  execute: (input, registry) => deregisterManagedRelayEnvironment(registry, input),
});

export const decideManagedRelayHostRequestCommand = createRuntimeCommand(relayAtomRuntime, {
  label: "nitro:managed-relay:decide-host-request",
  concurrency: { mode: "serial", key: (input: { readonly accountId: string }) => input.accountId },
  execute: (input: Parameters<typeof managedRelayQueries.decideHostRequest>[1], registry) =>
    managedRelayQueries.decideHostRequest(registry, input),
});

const EMPTY_HOST_REQUESTS_ATOM = Atom.make(
  AsyncResult.success<ReadonlyArray<RelayHostRequest>>([]),
).pipe(Atom.keepAlive, Atom.withLabel("nitro:managed-relay:host-requests:none"));

/** Pending and approved machine requests. Polls while a component reads it. */
export function useManagedRelayHostRequests() {
  const accountId = useAtomValue(managedRelaySessionAtom)?.accountId ?? null;
  const result = useAtomValue(
    accountId === null ? EMPTY_HOST_REQUESTS_ATOM : managedRelayQueries.hostRequestsAtom(accountId),
  );
  return {
    ...readManagedRelaySnapshotState(result),
    accountId,
    refresh: () => {
      if (accountId !== null) managedRelayQueries.refreshHostRequests(appAtomRegistry, accountId);
    },
  };
}

let session: Session | null = null;
let accountSheet: T9UIKit | undefined;
const uikit = () => (accountSheet ??= new T9UIKit());

let started: Promise<void> | undefined;
let retryOnActiveInstalled = false;
let authListening = false;

function bindAuthListener(): void {
  const client = getNitroSupabaseClient();
  if (client === null || authListening) return;
  authListening = true;
  client.auth.onAuthStateChange((_event, next) => {
    session = next;
    activate();
    appAtomRegistry.set(cloudAccountLoadedAtom, true);
  });
}

function ensureRetryOnActive(): void {
  if (retryOnActiveInstalled) return;
  retryOnActiveInstalled = true;
  onAppStateChange((state) => {
    if (state === "active" && !appAtomRegistry.get(cloudAccountLoadedAtom)) {
      void startCloudAccount().catch(() => undefined);
    }
  });
}

const readRelayClerkToken = async () => {
  markStartupPhase("Supabase relay token started");
  try {
    const client = getNitroSupabaseClient();
    if (client === null) return null;
    const { data } = await client.auth.getSession();
    session = data.session;
    return session?.access_token ?? null;
  } finally {
    markStartupPhase("Supabase relay token finished");
  }
};

let accountAttachTimer: ReturnType<typeof setInterval> | null = null;

function activate(): void {
  const user = session?.user;
  if (user === undefined) {
    deactivate();
    return;
  }
  // The same account keeps the session restored at launch, so its connects stay authorized.
  setManagedRelaySession(appAtomRegistry, {
    accountId: user.id,
    readClerkToken: readRelayClerkToken,
  });
  rememberRelayAccount(user.id, readRelayClerkToken);
  const managedSession = appAtomRegistry.get(managedRelaySessionAtom);
  setPushRegistrationSession(
    managedSession && {
      accountId: managedSession.accountId,
      readClerkToken: () => Effect.runPromise(managedSession.readClerkToken()),
    },
  );
  appAtomRegistry.set(cloudAccountAtom, { userId: user.id, email: user.email ?? null });
  void attachAccountEnvironments();
  if (accountAttachTimer === null) {
    accountAttachTimer = setInterval(() => {
      void attachAccountEnvironments();
    }, 4_000);
  }
}

async function attachAccountEnvironments(): Promise<void> {
  const current = await readSupabaseSession();
  if (current === null) return;
  const linked = await listAccountEnvironments(current).catch(() => []);
  const catalog = appAtomRegistry.get(environmentCatalog.catalogValueAtom);
  for (const environment of linked) {
    const existing = catalog.entries.get(environment.environmentId as EnvironmentId);
    const publishedOrigin = endpointOrigin(environment.endpoint);
    const savedOrigin =
      existing?.target._tag === "BearerConnectionTarget" &&
      Option.isSome(existing.profile) &&
      existing.profile.value._tag === "BearerConnectionProfile"
        ? endpointOrigin(existing.profile.value.httpBaseUrl)
        : null;
    if (
      existing?.target._tag === "BearerConnectionTarget" &&
      (publishedOrigin === null || savedOrigin === publishedOrigin)
    ) {
      continue;
    }
    if (environment.endpoint === null) {
      if (existing?.target._tag === "RelayConnectionTarget") {
        await runAtomCommand(
          appAtomRegistry,
          environmentCatalog.remove,
          environment.environmentId as EnvironmentId,
        ).catch(() => undefined);
      }
      continue;
    }
    if (existing?.target._tag === "RelayConnectionTarget") {
      await runAtomCommand(
        appAtomRegistry,
        environmentCatalog.remove,
        environment.environmentId as EnvironmentId,
      ).catch(() => undefined);
    }
    await connectAccountEnvironment(environment).catch(() => undefined);
  }
}

export async function connectAccountEnvironment(environment: {
  readonly environmentId: string;
  readonly label: string | null;
  readonly endpoint: string | null;
}): Promise<void> {
  const current = await readSupabaseSession();
  if (current === null || environment.endpoint === null) return;
  const session = await redeemAccountEnvironmentSession({
    endpoint: environment.endpoint,
    environmentId: environment.environmentId,
    accessToken: current.access_token,
  });
  if (session === null) return;
  const environmentId = environment.environmentId as EnvironmentId;
  const existing = appAtomRegistry
    .get(environmentCatalog.catalogValueAtom)
    .entries.get(environmentId);
  if (existing?.target._tag === "BearerConnectionTarget") {
    await runAtomCommand(appAtomRegistry, environmentCatalog.remove, environmentId).catch(
      () => undefined,
    );
  }
  const label = environment.label ?? environment.environmentId;
  const connectionId = `bearer:${environment.environmentId}`;
  const result = await runAtomCommand(
    appAtomRegistry,
    environmentCatalog.register,
    new BearerConnectionRegistration({
      target: new BearerConnectionTarget({ environmentId, label, connectionId }),
      profile: new BearerConnectionProfile({
        connectionId,
        environmentId,
        label,
        httpBaseUrl: session.httpBaseUrl,
        wsBaseUrl: session.wsBaseUrl,
      }),
      credential: new BearerConnectionCredential({ token: session.token }),
    }),
  );
  if (result._tag !== "Success") throw squashAtomCommandFailure(result);
}

function deactivate(): void {
  if (accountAttachTimer !== null) {
    clearInterval(accountAttachTimer);
    accountAttachTimer = null;
  }
  forgetRelayAccount();
  setPushRegistrationSession(null);
  setManagedRelaySession(appAtomRegistry, null);
  appAtomRegistry.set(cloudAccountAtom, null);
}

function restoreSupabaseSession(): Promise<void> {
  markStartupPhase("Supabase restore started");
  const client = getNitroSupabaseClient();
  if (client === null) {
    session = null;
    markStartupPhase("Supabase restore finished");
    return Promise.resolve();
  }
  bindAuthListener();
  return client.auth
    .getSession()
    .then(({ data }) => {
      session = data.session;
    })
    .finally(() => markStartupPhase("Supabase restore finished"));
}

/** Configures Clerk and restores a stored session. Call once at app start; later calls share it. */
export function startCloudAccount(): Promise<void> {
  ensureRetryOnActive();
  started ??= restoreSupabaseSession()
    .then(() => {
      activate();
      appAtomRegistry.set(cloudAccountLoadedAtom, true);
    })
    .catch((error: unknown) => {
      started = undefined;
      throw error;
    });
  return started;
}

/**
 * Presents the T9 Account sheet (Clerk's sign-in, then its profile with `connectPage` as the
 * "T9 Connect" page). Signing out from the profile drops this device's relay state too.
 * `onAccountSignedIn` runs once the sheet closes on an account that signed in while it was open.
 */
export async function presentCloudAccount(
  connectPage: ViewController,
  onAccountSignedIn?: (accountId: string) => void,
  onDismiss?: () => void,
): Promise<void> {
  await startCloudAccount();
  const before = appAtomRegistry.get(cloudAccountAtom)?.userId ?? null;
  if (before !== null) {
    uikit().presentSheet(
      connectPage,
      mNow(msg("T9 Connect")),
      "",
      () => {},
      () => {
        onDismiss?.();
      },
    );
    return;
  }
  presentAccountSignIn(
    () => {
      void restoreSupabaseSession().then(() => {
        activate();
        const after = appAtomRegistry.get(cloudAccountAtom)?.userId ?? null;
        if (after !== null && after !== before) onAccountSignedIn?.(after);
        onDismiss?.();
      });
    },
    () => {
      onDismiss?.();
    },
  );
}

const resetRelayTokenCache = createRuntimeCommand(connectionAtomRuntime, {
  label: "nitro:cloud:reset-relay-token-cache",
  execute: (_input: void) =>
    ManagedRelay.ManagedRelayClient.pipe(Effect.flatMap((client) => client.resetTokenCache)),
});

/** Drops relay environments and relay tokens locally, then ends the Clerk session. */
export async function signOutOfConnect(): Promise<void> {
  // Before the session ends, so the relay stops pushing to this device.
  await unregisterPushDevice(readRelayClerkToken).catch(() => undefined);
  deactivate();
  for (const command of [environmentCatalog.removeRelayEnvironments, resetRelayTokenCache]) {
    const result = await runAtomCommand(appAtomRegistry, command, undefined);
    if (result._tag !== "Success") throw squashAtomCommandFailure(result);
  }
  await signOutAccount();
  session = null;
}

/** Adds a discovered relay environment to this device's catalog. */
export async function connectRelayEnvironment(
  environmentId: EnvironmentId,
  label: string,
): Promise<void> {
  const result = await runAtomCommand(
    appAtomRegistry,
    environmentCatalog.register,
    new RelayConnectionRegistration({
      target: new RelayConnectionTarget({ environmentId, label }),
    }),
  );
  if (result._tag !== "Success") throw squashAtomCommandFailure(result);
}
