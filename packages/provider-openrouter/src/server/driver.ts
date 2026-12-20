import { TextGenerationError } from "@t9.io/contracts";
import { settingsSecretLiteral } from "@t9.io/contracts";
import * as HostProcess from "@t9.io/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import * as IdAllocator from "@t9.io/provider-core/server/IdAllocator";
import { makeLazyProviderAdapter } from "@t9.io/provider-core/server/lazyAdapter";
import { turnScopedSelectionTransition } from "@t9.io/provider-core/server/selectionTransition";
import * as ProviderHost from "@t9.io/provider-core/server/ProviderHost";
import { ProviderDriverError } from "@t9.io/provider-core/server/errors";
import { makeManagedServerProvider } from "@t9.io/provider-core/server/managedProvider";
import {
  defaultProviderContinuationIdentity,
  type ProviderDriver,
  type ProviderInstance,
} from "@t9.io/provider-core/server/driver";
import { withInstanceIdentity } from "@t9.io/provider-core/server/instanceIdentity";
import {
  haveProviderSnapshotSettingsChanged,
  makeProviderSnapshotSettingsSource,
  type ProviderSnapshotSettings,
} from "@t9.io/provider-core/server/snapshotSettings";
import type { ProviderTextGeneration } from "@t9.io/provider-core/server/textGeneration";

import { OpenRouterSettings } from "../settings.ts";
import { fetchOpenRouterCatalog, type OpenRouterCatalog } from "./catalog.ts";
import { OPENROUTER_DRIVER_KIND, OpenRouterProviderCapabilities } from "./constants.ts";
import { checkOpenRouterProviderStatus, makePendingOpenRouterProvider } from "./status.ts";

const decodeSettings = Schema.decodeSync(OpenRouterSettings);

const unsupportedTextGeneration: ProviderTextGeneration = (() => {
  const unsupported = (operation: string) =>
    Effect.fail(
      new TextGenerationError({
        operation,
        detail:
          "OpenRouter chat models are selected in the composer, not application text generation.",
      }),
    );
  return {
    generateCommitMessage: () => unsupported("generateCommitMessage"),
    generatePrContent: () => unsupported("generatePrContent"),
    generateBranchName: () => unsupported("generateBranchName"),
    generateThreadTitle: () => unsupported("generateThreadTitle"),
    generateReviewGuide: () => unsupported("generateReviewGuide"),
    generateTranscriptionPostProcessing: () => unsupported("generateTranscriptionPostProcessing"),
  };
})();

export type OpenRouterDriverEnv = IdAllocator.IdAllocatorV2 | ProviderHost.ProviderHost;

function resolveApiKey(
  settings: OpenRouterSettings,
  environment: ReadonlyArray<{ readonly name: string; readonly value: string }>,
  processEnv: NodeJS.ProcessEnv,
): string {
  const fromSettings = settingsSecretLiteral(settings.apiKey).trim();
  if (fromSettings) return fromSettings;
  const fromInstance = environment
    .find((entry) => entry.name === "OPENROUTER_API_KEY")
    ?.value.trim();
  if (fromInstance) return fromInstance;
  return processEnv.OPENROUTER_API_KEY?.trim() ?? "";
}

export const OpenRouterDriver: ProviderDriver<OpenRouterSettings, OpenRouterDriverEnv> = {
  driverKind: OPENROUTER_DRIVER_KIND,
  metadata: {
    displayName: "OpenRouter",
    supportsMultipleInstances: true,
  },
  configSchema: OpenRouterSettings,
  defaultConfig: () => decodeSettings({}),
  create: Effect.fn("OpenRouterDriver.create")(function* ({
    instanceId,
    displayName,
    accentColor,
    environment,
    enabled,
    config,
  }) {
    const processEnv = yield* HostProcess.Environment;
    const effectiveConfig = { ...config, enabled } satisfies OpenRouterSettings;
    const apiKey = resolveApiKey(effectiveConfig, environment, processEnv);
    const continuationIdentity = defaultProviderContinuationIdentity({
      driverKind: OPENROUTER_DRIVER_KIND,
      instanceId,
    });
    const stampIdentity = withInstanceIdentity({
      instanceId,
      driverKind: OPENROUTER_DRIVER_KIND,
      displayName,
      accentColor,
      continuationGroupKey: continuationIdentity.continuationKey,
    });
    let catalogCache: { readonly at: number; readonly catalog: OpenRouterCatalog } | undefined;
    const loadCatalog = async () => {
      if (catalogCache && Date.now() - catalogCache.at < 5 * 60_000) return catalogCache.catalog;
      const catalog = await fetchOpenRouterCatalog();
      catalogCache = { at: Date.now(), catalog };
      return catalog;
    };
    const snapshotSettings = yield* makeProviderSnapshotSettingsSource(effectiveConfig);
    const snapshot = yield* makeManagedServerProvider<ProviderSnapshotSettings<OpenRouterSettings>>(
      {
        resolveMaintenance: () =>
          Effect.succeed({
            provider: OPENROUTER_DRIVER_KIND,
            packageName: null,
            update: null,
          }),
        getSettings: snapshotSettings.getSettings,
        streamSettings: snapshotSettings.streamSettings,
        haveSettingsChanged: haveProviderSnapshotSettingsChanged,
        initialSnapshot: (settings) =>
          makePendingOpenRouterProvider(settings.provider).pipe(Effect.map(stampIdentity)),
        checkProvider: checkOpenRouterProviderStatus(effectiveConfig, apiKey).pipe(
          Effect.map(stampIdentity),
          Effect.catch(() =>
            makePendingOpenRouterProvider(effectiveConfig).pipe(Effect.map(stampIdentity)),
          ),
        ),
      },
    ).pipe(
      Effect.mapError(
        (cause) =>
          new ProviderDriverError({
            driver: OPENROUTER_DRIVER_KIND,
            instanceId,
            detail: "Failed to build the OpenRouter provider snapshot.",
            cause,
          }),
      ),
    );

    const orchestrationAdapter = yield* makeLazyProviderAdapter({
      instanceId,
      driver: OPENROUTER_DRIVER_KIND,
      getCapabilities: () => Effect.succeed(OpenRouterProviderCapabilities),
      planSelectionTransition: () => Effect.succeed(turnScopedSelectionTransition()),
      loadModule: () => import("./adapter.ts"),
      create: ({ makeOpenRouterAdapter }) =>
        makeOpenRouterAdapter({
          instanceId,
          apiKey,
          catalog: loadCatalog,
        }),
    });

    return {
      instanceId,
      driverKind: OPENROUTER_DRIVER_KIND,
      continuationIdentity,
      displayName,
      accentColor,
      enabled,
      snapshot,
      orchestrationAdapter,
      textGeneration: unsupportedTextGeneration,
    } satisfies ProviderInstance;
  }),
};
