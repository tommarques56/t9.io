import type { ServerProvider } from "@t9.io/contracts";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";

import {
  buildServerProvider,
  providerModelsFromSettings,
} from "@t9.io/provider-core/server/snapshotProbe";
import { createModelCapabilities } from "@t9.io/shared/model";

import type { OpenRouterSettings } from "../settings.ts";
import { fetchOpenRouterCatalog, type OpenRouterCatalog } from "./catalog.ts";
import { OPENROUTER_DRIVER_KIND } from "./constants.ts";

const PRESENTATION = { displayName: "OpenRouter" };
const FALLBACK_CAPABILITIES = createModelCapabilities({ optionDescriptors: [] });

export const makePendingOpenRouterProvider = Effect.fn("makePendingOpenRouterProvider")(function* (
  settings: OpenRouterSettings,
) {
  return buildServerProvider({
    driver: OPENROUTER_DRIVER_KIND,
    presentation: PRESENTATION,
    enabled: settings.enabled,
    checkedAt: DateTime.formatIso(yield* DateTime.now),
    models: providerModelsFromSettings([], settings.customModels, FALLBACK_CAPABILITIES),
    probe: {
      installed: true,
      version: null,
      status: "warning",
      auth: { status: "unknown" },
      message: settings.enabled
        ? "Loading OpenRouter models..."
        : "OpenRouter is disabled in T9.io settings.",
    },
  });
});

export const checkOpenRouterProviderStatus = Effect.fn("checkOpenRouterProviderStatus")(function* (
  settings: OpenRouterSettings,
  apiKey: string,
) {
  if (!settings.enabled) return yield* makePendingOpenRouterProvider(settings);
  const checkedAt = DateTime.formatIso(yield* DateTime.now);
  const catalog = yield* Effect.tryPromise({
    try: () => fetchOpenRouterCatalog(),
    catch: (cause) => cause,
  }).pipe(Effect.option);
  if (catalog._tag === "None") {
    return {
      ...buildServerProvider({
        driver: OPENROUTER_DRIVER_KIND,
        presentation: PRESENTATION,
        enabled: true,
        checkedAt,
        models: providerModelsFromSettings([], settings.customModels, FALLBACK_CAPABILITIES),
        probe: {
          installed: true,
          version: null,
          status: "error",
          auth: { status: apiKey ? "authenticated" : "unauthenticated" },
          message: "Could not load the OpenRouter model catalog.",
        },
      }),
    } satisfies Omit<ServerProvider, "instanceId" | "driver">;
  }
  return openRouterSnapshotFromCatalog(settings, catalog.value, apiKey, checkedAt);
});

export function openRouterSnapshotFromCatalog(
  settings: OpenRouterSettings,
  catalog: OpenRouterCatalog,
  apiKey: string,
  checkedAt: string,
) {
  const snapshot = buildServerProvider({
    driver: OPENROUTER_DRIVER_KIND,
    presentation: PRESENTATION,
    enabled: settings.enabled,
    checkedAt,
    models: providerModelsFromSettings(
      catalog.pickerModels,
      settings.customModels,
      FALLBACK_CAPABILITIES,
    ),
    probe: {
      installed: true,
      version: null,
      status: apiKey ? "ready" : "warning",
      auth: { status: apiKey ? "authenticated" : "unauthenticated" },
      ...(apiKey
        ? {}
        : {
            message: "Add an OpenRouter API key in provider settings, or set OPENROUTER_API_KEY.",
          }),
    },
  });
  return { ...snapshot, subProviders: catalog.subProviders };
}
