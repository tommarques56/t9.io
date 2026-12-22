import {
  endpointOrigin,
  redeemAccountEnvironmentSession,
} from "@t9.io/client-runtime/account/environment-session";
import {
  BearerConnectionCredential,
  BearerConnectionProfile,
  BearerConnectionRegistration,
  BearerConnectionTarget,
} from "@t9.io/client-runtime/connection";
import type { EnvironmentId } from "@t9.io/contracts";
import { useAtomValue } from "@effect/atom-react";
import * as Option from "effect/Option";
import { useEffect, useRef } from "react";

import { environmentCatalog } from "../connection/catalog";
import { useAccountEnvironments } from "../cloud/useAccountEnvironments";
import { useAtomCommand } from "../state/use-atom-command";
import { useAccountSession } from "./useAccountSession";

/** Adds the signed-in account's machines so a remote client is not left with an empty catalog. */
export function useAccountEnvironmentAutoConnect() {
  const account = useAccountSession();
  const accountEnvironments = useAccountEnvironments();
  const catalog = useAtomValue(environmentCatalog.catalogValueAtom);
  const registerEnvironment = useAtomCommand(environmentCatalog.register, {
    reportFailure: false,
  });
  const removeEnvironment = useAtomCommand(environmentCatalog.remove, {
    reportFailure: false,
  });
  const pendingIds = useRef(new Set<string>());

  // oxlint-disable-next-line t9io/no-unreasoned-state-sync -- signed-in clients attach account machines that desktop already published
  useEffect(() => {
    if (!account.signedIn || account.accessToken === null || accountEnvironments.loading) return;
    for (const environment of accountEnvironments.environments) {
      const environmentId = environment.environmentId as EnvironmentId;
      const existing = catalog.entries.get(environmentId);
      if (existing?.target._tag === "PrimaryConnectionTarget") continue;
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
      if (pendingIds.current.has(environment.environmentId)) continue;
      pendingIds.current.add(environment.environmentId);
      void (async () => {
        const endpoint = environment.endpoint;
        const accessToken = account.accessToken;
        if (endpoint === null || accessToken === null) {
          if (existing?.target._tag === "RelayConnectionTarget") {
            await removeEnvironment(environmentId);
          }
          return;
        }
        const session = await redeemAccountEnvironmentSession({
          endpoint,
          environmentId: environment.environmentId,
          accessToken,
        });
        if (session === null) {
          if (existing?.target._tag === "RelayConnectionTarget") {
            await removeEnvironment(environmentId);
          }
          return;
        }
        if (
          existing?.target._tag === "RelayConnectionTarget" ||
          existing?.target._tag === "BearerConnectionTarget"
        ) {
          await removeEnvironment(environmentId);
        }
        const connectionId = `bearer:${environment.environmentId}`;
        const label = environment.label ?? environment.environmentId;
        await registerEnvironment(
          new BearerConnectionRegistration({
            target: new BearerConnectionTarget({
              environmentId,
              label,
              connectionId,
            }),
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
      })().finally(() => {
        pendingIds.current.delete(environment.environmentId);
      });
    }
  }, [
    account.accessToken,
    account.signedIn,
    accountEnvironments.environments,
    accountEnvironments.loading,
    catalog.entries,
    registerEnvironment,
    removeEnvironment,
  ]);
}
