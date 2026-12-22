import { filterHostedProviders } from "@t9.io/client-runtime/account/hosted-models";
import { resolveModelShortName } from "@t9.io/client-runtime/provider-clients";
import { hostedModelsSignedIn } from "../../cloud/hostedModelsGate.ts";
import { resolveProviderInstanceDisplayName } from "@t9.io/client-runtime/state/provider-instance-display";
import {
  isManagedDriverAllowed,
  isProviderDriverKind,
  resolveReportedProviderEnabled,
  type ModelCapabilities,
  type ModelSelection,
  type ProjectId,
  type ProviderOptionSelection,
  type RuntimeMode,
  type ServerConfig,
} from "@t9.io/contracts";
import { getProviderOptionDescriptors } from "@t9.io/shared/model";
import {
  isModelSource,
  isOpenHarness,
  isSubscriptionHarness,
  mappedHarnessModelSlug,
} from "@t9.io/shared/localModelApis";
import { msg } from "gt-i18n";

import { m } from "../../i18n/messages.ts";

export type ModelOption = {
  readonly key: string;
  readonly label: string;
  readonly shortName: string;
  readonly providerKey: string;
  readonly providerLabel: string;
  readonly driver: string;
  readonly isDefault: boolean;
  readonly isLegacy: boolean;
  /** Shown so an unsigned provider stays in the picker and asks for a computer sign-in. */
  readonly signInRequired?: boolean;
  readonly supportsAudioInput?: boolean;
  readonly capabilities: ModelCapabilities | null;
  readonly supportedRuntimeModes: ReadonlyArray<RuntimeMode> | undefined;
  readonly selection: ModelSelection;
};

export type ProviderGroup = {
  readonly providerKey: string;
  readonly providerLabel: string;
  readonly driver: string;
  readonly models: ReadonlyArray<ModelOption>;
};

type Provider = ServerConfig["providers"][number];

/** A saved selection can name a model by an alias, such as Antigravity's default. */
function findSelectedModel(provider: Provider | undefined, model: string) {
  return (
    provider?.models.find((candidate) => candidate.slug === model) ??
    provider?.models.find((candidate) => candidate.aliases?.includes(model))
  );
}

/**
 * The row `selection` sits on. A saved alias sits on the catalog row of its own instance. The
 * row keeps its catalog slug, so compare with this and not with the row's selection.
 */
export function findModelOption(
  config: ServerConfig | null,
  options: ReadonlyArray<ModelOption>,
  selection: ModelSelection | null,
): ModelOption | null {
  if (!selection) return null;
  const provider = config?.providers.find(
    (candidate) => candidate.instanceId === selection.instanceId,
  );
  const slug = findSelectedModel(provider, selection.model)?.slug ?? selection.model;
  return (
    options.find(
      (option) =>
        option.selection.instanceId === selection.instanceId && option.selection.model === slug,
    ) ?? null
  );
}

/**
 * The models a thread may switch to, as apps/mobile's buildModelOptions lists them: providers the
 * policy allows, enabled for the project, installed and signed in; hidden models left out unless
 * selected; each provider's saved order. The current selection is always listed.
 */
export function buildModelOptions(
  config: ServerConfig | null,
  current: ModelSelection | null,
  projectId: ProjectId | null,
): ReadonlyArray<ModelOption> {
  if (config === null) return computeModelOptions(config, current, projectId);
  let byArguments = modelOptionsCache.get(config);
  if (!byArguments) {
    byArguments = new Map();
    modelOptionsCache.set(config, byArguments);
  }
  const key = JSON.stringify([hiddenSelection(config, current), projectId]);
  let options = byArguments.get(key);
  if (!options) {
    options = computeModelOptions(config, current, projectId);
    byArguments.set(key, options);
  }
  return options;
}

// A config is replaced, never changed, when the server pushes one. The composer, its menus and
// the picker each rebuild options on every render for every model offered, hundreds with some
// providers.
const modelOptionsCache = new WeakMap<ServerConfig, Map<string, ReadonlyArray<ModelOption>>>();

/** The selection changes the list only when it keeps a hidden model listed. */
function hiddenSelection(config: ServerConfig, current: ModelSelection | null) {
  const hidden = current
    ? config.settings?.providerModelPreferences?.[current.instanceId]?.hiddenModels
    : undefined;
  if (!current || !hidden?.length) return null;
  const provider = config.providers.find(
    (candidate) => candidate.instanceId === current.instanceId,
  );
  const model = findSelectedModel(provider, current.model);
  return model && !model.isCustom && hidden.includes(model.slug)
    ? [current.instanceId, model.slug]
    : null;
}

function computeModelOptions(
  config: ServerConfig | null,
  current: ModelSelection | null,
  projectId: ProjectId | null,
): ReadonlyArray<ModelOption> {
  const options = new Map<string, ModelOption>();
  const usable = (provider: Provider) => {
    const enabled = config?.settings
      ? resolveReportedProviderEnabled(config.settings, projectId, provider)
      : provider.enabled;
    return (
      (!isProviderDriverKind(provider.driver) ||
        isManagedDriverAllowed(config?.managedPolicy, provider.driver)) &&
      !(provider.driver === "codex" && (provider.displayName ?? "").startsWith("ChatGPT")) &&
      !(provider.driver === "antigravity" && provider.availability === "unavailable") &&
      (isSubscriptionHarness(provider.driver) ||
        isOpenHarness(provider.driver) ||
        (isModelSource(provider.driver) && enabled))
    );
  };

  const openHarnesses: Provider[] = [];
  for (const provider of filterHostedProviders(config?.providers ?? [], hostedModelsSignedIn())) {
    if (!usable(provider)) continue;
    const subscription = isSubscriptionHarness(provider.driver);
    const signedIn =
      provider.installed && provider.auth.status === "authenticated" && provider.models.length > 0;
    if (subscription && !signedIn) {
      const providerLabel = resolveProviderInstanceDisplayName({
        instanceId: provider.instanceId,
        driver: provider.driver,
        displayName: provider.displayName,
      });
      options.set(`${provider.instanceId}:sign-in`, {
        key: `${provider.instanceId}:sign-in`,
        label: m(msg("Not connected. Sign in on your computer to use it.")),
        shortName: providerLabel,
        providerKey: provider.instanceId,
        providerLabel,
        driver: provider.driver,
        isDefault: false,
        isLegacy: false,
        signInRequired: true,
        capabilities: null,
        supportedRuntimeModes: provider.supportedRuntimeModes,
        selection: { instanceId: provider.instanceId, model: "sign-in" },
      });
      continue;
    }
    if (isOpenHarness(provider.driver)) openHarnesses.push(provider);
    const providerLabel = resolveProviderInstanceDisplayName({
      instanceId: provider.instanceId,
      driver: provider.driver,
      displayName: provider.displayName,
    });
    const preferences = config?.settings?.providerModelPreferences?.[provider.instanceId];
    const hidden = new Set(preferences?.hiddenModels ?? []);
    const order = new Map((preferences?.modelOrder ?? []).map((slug, index) => [slug, index]));
    const selectedSlug =
      current?.instanceId === provider.instanceId
        ? findSelectedModel(provider, current.model)?.slug
        : undefined;
    const models = provider.models.filter(
      (model) => model.isCustom || !hidden.has(model.slug) || model.slug === selectedSlug,
    );
    if (order.size > 0) {
      models.sort((a, b) => (order.get(a.slug) ?? Infinity) - (order.get(b.slug) ?? Infinity));
    }
    for (const model of models) {
      const key = `${provider.instanceId}:${model.slug}`;
      options.set(key, {
        key,
        label: model.name,
        shortName:
          resolveModelShortName(
            model,
            isProviderDriverKind(provider.driver) ? provider.driver : null,
          ) ?? model.name,
        providerKey: provider.instanceId,
        providerLabel,
        driver: provider.driver,
        isDefault: model.isDefault === true,
        isLegacy: model.isLegacy === true,
        supportsAudioInput: model.supportsAudioInput === true,
        capabilities: model.capabilities,
        supportedRuntimeModes: provider.supportedRuntimeModes,
        selection: { instanceId: provider.instanceId, model: model.slug },
      });
    }
  }
  const sourceModels = [...options.values()].filter(
    (option) => isModelSource(option.driver) && option.signInRequired !== true,
  );
  for (const harness of openHarnesses) {
    const providerLabel = resolveProviderInstanceDisplayName({
      instanceId: harness.instanceId,
      driver: harness.driver,
      displayName: harness.displayName,
    });
    for (const source of sourceModels) {
      const slug = mappedHarnessModelSlug(source.driver, source.selection.model);
      const key = `${harness.instanceId}:${slug}`;
      if (options.has(key)) continue;
      options.set(key, {
        key,
        label: source.label,
        shortName: source.shortName,
        providerKey: harness.instanceId,
        providerLabel,
        driver: harness.driver,
        isDefault: false,
        isLegacy: false,
        capabilities: source.capabilities,
        supportedRuntimeModes: harness.supportedRuntimeModes,
        selection: { instanceId: harness.instanceId, model: slug },
      });
    }
    if (![...options.values()].some((option) => option.providerKey === harness.instanceId)) {
      options.set(`${harness.instanceId}:sign-in`, {
        key: `${harness.instanceId}:sign-in`,
        label: m(msg("Not connected. Sign in on your computer to use it.")),
        shortName: providerLabel,
        providerKey: harness.instanceId,
        providerLabel,
        driver: harness.driver,
        isDefault: false,
        isLegacy: false,
        signInRequired: true,
        capabilities: null,
        supportedRuntimeModes: harness.supportedRuntimeModes,
        selection: { instanceId: harness.instanceId, model: "sign-in" },
      });
    }
  }
  for (const [key, option] of options) {
    if (isModelSource(option.driver)) options.delete(key);
  }
  return [...options.values()];
}

export function groupByProvider(options: ReadonlyArray<ModelOption>): ReadonlyArray<ProviderGroup> {
  const groups = new Map<string, ProviderGroup & { models: ModelOption[] }>();
  for (const option of options) {
    const group = groups.get(option.providerKey);
    if (group) group.models.push(option);
    else
      groups.set(option.providerKey, {
        providerKey: option.providerKey,
        providerLabel: option.providerLabel,
        driver: option.driver,
        models: [option],
      });
  }
  return [...groups.values()];
}

/** The model's option descriptors (effort, fast mode, ultracode…) with the selection's values. */
export function optionDescriptors(option: ModelOption | null, selection: ModelSelection | null) {
  return option?.capabilities
    ? getProviderOptionDescriptors({ caps: option.capabilities, selections: selection?.options })
    : [];
}

/** `selection` with option `id` set to `value`, replacing any earlier value. */
export function withOption(
  selection: ModelSelection,
  id: string,
  value: ProviderOptionSelection["value"],
): ModelSelection {
  return {
    ...selection,
    options: [...(selection.options ?? []).filter((option) => option.id !== id), { id, value }],
  };
}

/**
 * apps/mobile's isModelSelectionUnavailable: the selection's provider is off for the project,
 * barred by policy, or an Antigravity model it can no longer run.
 */
export function isModelSelectionUnavailable(
  config: ServerConfig | null,
  selection: ModelSelection | null,
  projectId: ProjectId | null,
): boolean {
  if (!config || !selection) return false;
  const provider = config.providers.find(
    (candidate) => candidate.instanceId === selection.instanceId,
  );
  const projectOverride =
    projectId && config.settings
      ? config.settings.projectSettingsOverrides[projectId]?.providerInstances?.[
          selection.instanceId
        ]?.enabled
      : undefined;
  if (projectOverride === false) return true;
  if (
    provider !== undefined &&
    !(config.settings
      ? resolveReportedProviderEnabled(config.settings, projectId, provider)
      : provider.enabled)
  ) {
    return true;
  }
  const driver =
    provider?.driver ?? config.settings?.providerInstances[selection.instanceId]?.driver;
  if (
    driver !== undefined &&
    isProviderDriverKind(driver) &&
    !isManagedDriverAllowed(config.managedPolicy, driver)
  ) {
    return true;
  }
  return (
    driver === "antigravity" &&
    (!provider ||
      !provider.installed ||
      provider.auth.status === "unauthenticated" ||
      provider.availability === "unavailable" ||
      !findSelectedModel(provider, selection.model))
  );
}
