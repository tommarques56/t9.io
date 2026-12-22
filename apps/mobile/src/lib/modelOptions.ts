import {
  normalizeProviderAccentColor,
  resolveProviderInstanceDisplayName,
  resolveProviderInstanceInitials,
  showsModelListInstanceBadge,
} from "@t9.io/client-runtime/state/provider-instance-display";
import { msg, type M, mSource } from "gt-react-native";

import type {
  ModelCapabilities,
  ModelSelection,
  ProjectId,
  RuntimeMode,
  ServerConfig as T9ServerConfig,
} from "@t9.io/contracts";
import {
  isManagedDriverAllowed,
  isProviderDriverKind,
  resolveReportedProviderEnabled,
} from "@t9.io/contracts";
import { normalizeSelectionOptions } from "@t9.io/shared/model";
import {
  isModelSource,
  isOpenHarness,
  isSubscriptionHarness,
  mappedHarnessModelSlug,
} from "@t9.io/shared/localModelApis";
import { resolveModelShortName } from "@t9.io/client-runtime/provider-clients";
import { filterHostedProviders } from "@t9.io/client-runtime/account/hosted-models";
import { resolveProvidersForCwd } from "@t9.io/client-runtime/providerSkills";
import { hostedModelsSignedIn } from "../cloud/hostedModelsGate";
import { resolveUnstartedThreadModelSelection } from "@t9.io/client-runtime/state/unstarted-thread-model";

/** The contracts `disallowedProviderMessage` English, as translatable sentences. */
function disallowedProviderText(m: M, organization: string | undefined, label: string): string {
  return organization === undefined
    ? m(msg`Your organization policy does not allow the ${{ label }} provider.`)
    : m(msg`${{ organization }}'s policy does not allow the ${{ label }} provider.`);
}
export type ModelOption = {
  readonly key: string;
  /** The catalog slug. `selection.model` can be a saved alias of it; hide and favorite by slug. */
  readonly slug: string;
  readonly label: string;
  readonly shortName?: string;
  readonly subtitle: string;
  readonly providerKey: string;
  readonly providerLabel: string;
  readonly providerDriver: string;
  readonly supportedRuntimeModes?: ReadonlyArray<RuntimeMode>;
  readonly providerIconUrl?: string | undefined;
  readonly providerBadge?: {
    readonly displayName: string;
    readonly accentColor?: string;
    readonly showBadge: boolean;
    readonly initials: string;
  };
  readonly isDefault: boolean;
  readonly isLegacy: boolean;
  readonly isUnavailable?: boolean;
  /** Shown so an unsigned provider stays in the picker and asks for a computer sign-in. */
  readonly signInRequired?: boolean;
  readonly isRetired?: boolean;
  readonly isHidden?: boolean;
  readonly capabilities: ModelCapabilities | null;
  readonly selection: ModelSelection;
  readonly providerUpdateRequired?: ProviderUpdateRequired;
  readonly providerSubProviders?: T9ServerConfig["providers"][number]["subProviders"];
};

type ProviderUpdateRequired = Pick<
  T9ServerConfig["providers"][number],
  "driver" | "updateRequiredModels" | "versionAdvisory"
>;

export type ProviderGroup = {
  readonly providerKey: string;
  readonly providerLabel: string;
  readonly models: ReadonlyArray<ModelOption>;
  readonly updateRequired?: ProviderUpdateRequired;
  readonly subProviders?: ModelOption["providerSubProviders"];
};

function providerDisplayLabel(provider: {
  readonly displayName?: string | undefined;
  readonly driver: string;
  readonly instanceId: string;
}): string {
  if (provider.displayName) return provider.displayName;
  if (provider.driver === "codex") return "Codex";
  if (provider.driver === "claudeAgent") return "Claude";
  if (provider.driver === "pi") return "Pi";
  return provider.instanceId;
}

function isProviderEnabledForProject(
  config: T9ServerConfig | null | undefined,
  provider: T9ServerConfig["providers"][number] | undefined,
  projectId: ProjectId | null,
): boolean {
  if (!provider) {
    return false;
  }
  return config?.settings
    ? resolveReportedProviderEnabled(config.settings, projectId, provider)
    : provider.enabled;
}

function isProjectDisabledOverride(
  config: T9ServerConfig | null | undefined,
  instanceId: ModelSelection["instanceId"],
  projectId: ProjectId | null,
): boolean {
  if (!projectId || !config?.settings) {
    return false;
  }
  return (
    config.settings.projectSettingsOverrides[projectId]?.providerInstances?.[instanceId]
      ?.enabled === false
  );
}

function isDisabledForProject(
  config: T9ServerConfig | null | undefined,
  provider: T9ServerConfig["providers"][number] | undefined,
  instanceId: ModelSelection["instanceId"],
  projectId: ProjectId | null,
): boolean {
  if (isProjectDisabledOverride(config, instanceId, projectId)) {
    return true;
  }
  return provider !== undefined && !isProviderEnabledForProject(config, provider, projectId);
}

function selectionDriver(
  config: T9ServerConfig | null | undefined,
  instanceId: ModelSelection["instanceId"],
): string | undefined {
  return (
    config?.providers.find((candidate) => candidate.instanceId === instanceId)?.driver ??
    config?.settings?.providerInstances[instanceId]?.driver
  );
}

/** Whether the environment's managed policy leaves this driver out; the server refuses its turns. */
function isDriverDisallowed(config: T9ServerConfig | null | undefined, driver: string | undefined) {
  // Most environments have no policy, and the driver kind check runs a schema per provider.
  const policy = config?.managedPolicy;
  return (
    policy !== undefined &&
    driver !== undefined &&
    isProviderDriverKind(driver) &&
    !isManagedDriverAllowed(policy, driver)
  );
}

const configsForCwd = new WeakMap<T9ServerConfig, Map<string | null, T9ServerConfig>>();

/**
 * The config as a project at `cwd` sees it, with that project's own provider models. The same
 * config and cwd give the same object, so options built from it stay cached.
 */
export function serverConfigForCwd<C extends T9ServerConfig | null | undefined>(
  config: C,
  cwd: string | null,
): C {
  if (!config) return config;
  let byCwd = configsForCwd.get(config);
  if (!byCwd) {
    byCwd = new Map();
    configsForCwd.set(config, byCwd);
  }
  let resolved = byCwd.get(cwd);
  if (!resolved) {
    const providers = resolveProvidersForCwd(config.providers, cwd);
    resolved = providers === config.providers ? config : { ...config, providers };
    byCwd.set(cwd, resolved);
  }
  return resolved as C;
}

/** A saved selection can name a model by an alias, such as Antigravity's default. */
export function findSelectedModel(
  provider: T9ServerConfig["providers"][number] | undefined,
  model: string,
) {
  return (
    provider?.models.find((candidate) => candidate.slug === model) ??
    provider?.models.find((candidate) => candidate.aliases?.includes(model))
  );
}

/** Require explicit projectId or null so omissions cannot bypass project provider disablement. */
export function isModelSelectionUnavailable(
  config: T9ServerConfig | null | undefined,
  selection: ModelSelection | null | undefined,
  projectId: ProjectId | null,
): boolean {
  if (!config || !selection) {
    return false;
  }
  const provider = config.providers.find(
    (candidate) => candidate.instanceId === selection.instanceId,
  );
  if (isDisabledForProject(config, provider, selection.instanceId, projectId)) {
    return true;
  }
  const driver =
    provider?.driver ?? config.settings?.providerInstances[selection.instanceId]?.driver;
  if (isDriverDisallowed(config, driver)) {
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

export function describeUnavailableModelSelection(
  config: T9ServerConfig | null | undefined,
  selection: ModelSelection,
  projectId: ProjectId | null,
  m: M = mSource,
): { readonly title: string; readonly detail: string } {
  const provider = config?.providers.find(
    (candidate) => candidate.instanceId === selection.instanceId,
  );
  const driver = selectionDriver(config, selection.instanceId);
  if (isDriverDisallowed(config, driver)) {
    const label = providerDisplayLabel({
      driver: driver ?? selection.instanceId,
      displayName:
        provider?.displayName ??
        config?.settings?.providerInstances[selection.instanceId]?.displayName,
      instanceId: selection.instanceId,
    });
    return {
      title: m(msg("Provider not allowed")),
      detail: m(
        msg`${{ message: disallowedProviderText(m, config?.managedPolicy?.organization, label) }} Choose another model.`,
      ),
    };
  }
  return isDisabledForProject(config, provider, selection.instanceId, projectId)
    ? {
        title: m(msg("Model turned off for this project")),
        detail: m(msg("Turn it back on from web or desktop, or choose another model.")),
      }
    : {
        title: m(msg`${{ provider: "Antigravity" }} model unavailable`),
        detail: m(
          msg`Set up ${{ provider: "Antigravity" }} on web or desktop, or choose another model.`,
        ),
      };
}

export function resolveSelectableModelSelection(
  config: T9ServerConfig | null | undefined,
  selection: ModelSelection | null,
  projectId: ProjectId | null,
): ModelSelection | null {
  if (!selection || !config) {
    return selection;
  }
  const provider = config.providers.find(
    (candidate) => candidate.instanceId === selection.instanceId,
  );
  const driver =
    provider?.driver ?? config.settings?.providerInstances[selection.instanceId]?.driver;
  if (driver === "antigravity") {
    return isProjectDisabledOverride(config, selection.instanceId, projectId) ? null : selection;
  }
  return provider &&
    isProviderEnabledForProject(config, provider, projectId) &&
    provider.installed &&
    provider.auth.status !== "unauthenticated"
    ? normalizeSelectionOptions(
        selection,
        driver,
        findSelectedModel(provider, selection.model)?.capabilities,
      )
    : null;
}

export function resolveDefaultableModelSelection(
  config: T9ServerConfig | null | undefined,
  selection: ModelSelection | null,
  projectId: ProjectId | null,
): ModelSelection | null {
  const usable = resolveSelectableModelSelection(config, selection, projectId);
  if (!usable || !config) {
    return usable;
  }
  const provider = config.providers.find((candidate) => candidate.instanceId === usable.instanceId);
  const model = provider?.models.find((candidate) => candidate.slug === usable.model);
  return provider?.driver !== "antigravity" && model?.isLegacy === true ? null : usable;
}

export function resolveNewTaskModelSelection(input: {
  readonly draftSelection: ModelSelection | null;
  readonly projectDefaultSelection: ModelSelection | null;
  readonly stickySelection: ModelSelection | null;
  readonly modelOptions: ReadonlyArray<ModelOption>;
}): ModelSelection | null {
  return (
    input.draftSelection ??
    input.projectDefaultSelection ??
    input.stickySelection ??
    input.modelOptions.find((option) => option.isDefault && !option.isUnavailable)?.selection ??
    input.modelOptions.find((option) => !option.isUnavailable)?.selection ??
    null
  );
}

/** The thread's model, or the first usable one when its unstarted seed's agent can't run. */
export function resolveThreadModelSelection(
  config: T9ServerConfig | null | undefined,
  thread: Parameters<typeof resolveUnstartedThreadModelSelection>[0] & {
    readonly projectId: ProjectId;
  },
): ModelSelection {
  return resolveUnstartedThreadModelSelection(thread, config?.providers ?? [], () =>
    resolveNewTaskModelSelection({
      draftSelection: null,
      projectDefaultSelection: null,
      stickySelection: null,
      modelOptions: buildModelOptions(config, null, undefined, thread.projectId),
    }),
  );
}

// Rows built after a pick on another instance carry no options for the thread's own model.
export function withStoredThreadModelOptions(
  option: ModelOption,
  stored: ModelSelection,
): ModelSelection {
  const { selection } = option;
  const pick =
    !selection.options?.length &&
    selection.instanceId === stored.instanceId &&
    selection.model === stored.model
      ? stored
      : selection;
  return normalizeSelectionOptions(pick, option.providerDriver, option.capabilities);
}

// A config is replaced, never changed, when the server pushes one. Thread screens, drafts and
// settings each rebuild options for every model it offers, hundreds with some providers.
const modelOptionsCache = new WeakMap<T9ServerConfig, Map<string, ReadonlyArray<ModelOption>>>();

export function buildModelOptions(
  config: T9ServerConfig | null | undefined,
  fallbackModelSelection: ModelSelection | null,
  providerInstanceId: ModelSelection["instanceId"] | undefined,
  projectId: ProjectId | null,
  includeHidden = false,
): ReadonlyArray<ModelOption> {
  if (!config) {
    return computeModelOptions(
      config,
      fallbackModelSelection,
      providerInstanceId,
      projectId,
      includeHidden,
    );
  }
  let byArguments = modelOptionsCache.get(config);
  if (!byArguments) {
    byArguments = new Map();
    modelOptionsCache.set(config, byArguments);
  }
  const key = JSON.stringify([
    fallbackModelSelection,
    providerInstanceId ?? null,
    projectId,
    includeHidden,
  ]);
  let options = byArguments.get(key);
  if (!options) {
    options = computeModelOptions(
      config,
      fallbackModelSelection,
      providerInstanceId,
      projectId,
      includeHidden,
    );
    byArguments.set(key, options);
  }
  return options;
}

function computeModelOptions(
  config: T9ServerConfig | null | undefined,
  fallbackModelSelection: ModelSelection | null,
  providerInstanceId: ModelSelection["instanceId"] | undefined,
  projectId: ProjectId | null,
  includeHidden: boolean,
): ReadonlyArray<ModelOption> {
  const options = new Map<string, ModelOption>();
  const lockedProvider = config?.providers.find(
    (provider) => provider.instanceId === providerInstanceId,
  );
  const matchesLockedProvider = (provider: T9ServerConfig["providers"][number]) => {
    if (providerInstanceId === undefined || provider.instanceId === providerInstanceId) return true;
    if (!lockedProvider || provider.driver !== lockedProvider.driver) return false;
    const groupKey = lockedProvider.continuation?.groupKey;
    if (groupKey) return provider.continuation?.groupKey === groupKey;
    return provider.driver !== "antigravity";
  };
  const registryAgentId = (instanceId: ModelSelection["instanceId"]) => {
    const configValue = config?.settings?.providerInstances[instanceId]?.config;
    if (configValue === null || typeof configValue !== "object") return undefined;
    const agentId = "agentId" in configValue ? configValue.agentId : undefined;
    return "source" in configValue && configValue.source === "local"
      ? undefined
      : typeof agentId === "string"
        ? agentId.trim() || undefined
        : undefined;
  };
  const badgeEntries = (config?.providers ?? []).map((provider) => ({
    instanceId: provider.instanceId,
    displayName: resolveProviderInstanceDisplayName(provider),
    driverKind: provider.driver,
    enabled: provider.enabled,
    acpRegistryAgentId: registryAgentId(provider.instanceId),
  }));
  const providerBadgeFor = (instanceId: ModelSelection["instanceId"]) => {
    const snapshot = config?.providers.find((provider) => provider.instanceId === instanceId);
    const instance = config?.settings?.providerInstances[instanceId];
    const driver = snapshot?.driver ?? instance?.driver;
    if (!driver) return undefined;
    const accentColor = normalizeProviderAccentColor(
      snapshot?.accentColor ?? instance?.accentColor,
    );
    const entry = {
      instanceId,
      displayName: resolveProviderInstanceDisplayName({
        instanceId,
        driver,
        displayName: snapshot?.displayName ?? instance?.displayName,
      }),
      driverKind: driver,
      acpRegistryAgentId: registryAgentId(instanceId),
      enabled: snapshot?.enabled ?? instance?.enabled ?? false,
    };
    return {
      displayName: entry.displayName,
      ...(accentColor ? { accentColor } : {}),
      showBadge: showsModelListInstanceBadge({ ...entry, accentColor }, badgeEntries),
      initials: resolveProviderInstanceInitials(entry, badgeEntries),
    };
  };

  const openHarnesses: Array<T9ServerConfig["providers"][number]> = [];
  for (const provider of filterHostedProviders(config?.providers ?? [], hostedModelsSignedIn())) {
    const subscription = isSubscriptionHarness(provider.driver);
    const openHarness = isOpenHarness(provider.driver);
    const modelSource =
      isModelSource(provider.driver) && isProviderEnabledForProject(config, provider, projectId);
    if (
      !matchesLockedProvider(provider) ||
      isDriverDisallowed(config, provider.driver) ||
      (provider.driver === "codex" && (provider.displayName ?? "").startsWith("ChatGPT")) ||
      (provider.driver === "antigravity" && provider.availability === "unavailable") ||
      (!subscription && !openHarness && !modelSource)
    ) {
      continue;
    }
    const providerLabel = resolveProviderInstanceDisplayName(provider);
    const providerBadge = providerBadgeFor(provider.instanceId);
    const signedIn =
      provider.installed && provider.auth.status === "authenticated" && provider.models.length > 0;
    if (subscription && !signedIn) {
      options.set(`${provider.instanceId}:sign-in`, {
        key: `${provider.instanceId}:sign-in`,
        slug: "sign-in",
        label: mSource(msg("Not connected. Sign in on your computer to use it.")),
        subtitle: "",
        providerKey: provider.instanceId,
        providerLabel,
        providerDriver: provider.driver,
        providerBadge,
        ...(provider.iconUrl ? { providerIconUrl: provider.iconUrl } : {}),
        isDefault: false,
        isLegacy: false,
        signInRequired: true,
        capabilities: null,
        selection: { instanceId: provider.instanceId, model: "sign-in" },
      });
      continue;
    }
    if (openHarness) openHarnesses.push(provider);

    const updateRequired = provider.updateRequiredModels?.length
      ? {
          driver: provider.driver,
          updateRequiredModels: provider.updateRequiredModels,
          ...(provider.versionAdvisory ? { versionAdvisory: provider.versionAdvisory } : {}),
        }
      : undefined;
    const preferences = config?.settings?.providerModelPreferences?.[provider.instanceId];
    const hiddenModels = new Set(preferences?.hiddenModels ?? []);
    const order = new Map((preferences?.modelOrder ?? []).map((slug, index) => [slug, index]));
    const models = provider.models.filter(
      (model) => includeHidden || model.isCustom || !hiddenModels.has(model.slug),
    );
    if (order.size > 0)
      models.sort((a, b) => (order.get(a.slug) ?? Infinity) - (order.get(b.slug) ?? Infinity));
    for (const model of models) {
      const key = `${provider.instanceId}:${model.slug}`;
      const shortName = resolveModelShortName(model, provider.driver);
      options.set(key, {
        key,
        slug: model.slug,
        label: model.name,
        ...(shortName ? { shortName } : {}),
        subtitle: model.subProvider ?? "",
        providerKey: provider.instanceId,
        providerLabel,
        providerDriver: provider.driver,
        providerBadge,
        ...(provider.supportedRuntimeModes === undefined
          ? {}
          : { supportedRuntimeModes: provider.supportedRuntimeModes }),
        ...(provider.iconUrl ? { providerIconUrl: provider.iconUrl } : {}),
        isHidden: !model.isCustom && hiddenModels.has(model.slug),
        isDefault: model.isDefault === true,
        isLegacy: model.isLegacy === true,
        ...(updateRequired ? { providerUpdateRequired: updateRequired } : {}),
        ...(provider.subProviders?.length ? { providerSubProviders: provider.subProviders } : {}),
        capabilities: model.capabilities,
        selection: { instanceId: provider.instanceId, model: model.slug },
      });
    }
  }

  const sourceModels = [...options.values()].filter(
    (option) => isModelSource(option.providerDriver) && option.signInRequired !== true,
  );
  for (const harness of openHarnesses) {
    const providerLabel = resolveProviderInstanceDisplayName(harness);
    const providerBadge = providerBadgeFor(harness.instanceId);
    for (const source of sourceModels) {
      const slug = mappedHarnessModelSlug(source.providerDriver, source.slug);
      const key = `${harness.instanceId}:${slug}`;
      if (options.has(key)) continue;
      const { providerIconUrl: _sourceIcon, signInRequired: _signIn, ...rest } = source;
      options.set(key, {
        ...rest,
        key,
        slug,
        subtitle: source.providerLabel,
        providerKey: harness.instanceId,
        providerLabel,
        providerDriver: harness.driver,
        providerBadge,
        ...(harness.iconUrl ? { providerIconUrl: harness.iconUrl } : {}),
        isDefault: false,
        selection: { instanceId: harness.instanceId, model: slug },
      });
    }
    if (![...options.values()].some((option) => option.providerKey === harness.instanceId)) {
      options.set(`${harness.instanceId}:sign-in`, {
        key: `${harness.instanceId}:sign-in`,
        slug: "sign-in",
        label: mSource(msg("Not connected. Sign in on your computer to use it.")),
        subtitle: "",
        providerKey: harness.instanceId,
        providerLabel,
        providerDriver: harness.driver,
        providerBadge,
        ...(harness.iconUrl ? { providerIconUrl: harness.iconUrl } : {}),
        isDefault: false,
        isLegacy: false,
        signInRequired: true,
        capabilities: null,
        selection: { instanceId: harness.instanceId, model: "sign-in" },
      });
    }
  }
  for (const [key, option] of options) {
    if (isModelSource(option.providerDriver)) options.delete(key);
  }

  if (
    fallbackModelSelection &&
    (providerInstanceId === undefined || fallbackModelSelection.instanceId === providerInstanceId)
  ) {
    const provider = config?.providers.find(
      (candidate) => candidate.instanceId === fallbackModelSelection.instanceId,
    );
    const model = findSelectedModel(provider, fallbackModelSelection.model);
    const slug = model?.slug ?? fallbackModelSelection.model;
    const key = `${fallbackModelSelection.instanceId}:${slug}`;
    const existing = options.get(key);
    if (existing) {
      options.set(key, {
        ...existing,
        selection: normalizeSelectionOptions(
          fallbackModelSelection,
          existing.providerDriver,
          existing.capabilities,
        ),
      });
    } else if (
      // A hidden model adds no row. Hidden models are saved by slug, also for a saved alias.
      model?.isCustom ||
      !config?.settings?.providerModelPreferences?.[
        fallbackModelSelection.instanceId
      ]?.hiddenModels?.includes(slug)
    ) {
      const instanceConfig = config?.settings?.providerInstances[fallbackModelSelection.instanceId];
      const providerDriver =
        provider?.driver ?? instanceConfig?.driver ?? fallbackModelSelection.instanceId;
      const providerBadge = providerBadgeFor(fallbackModelSelection.instanceId);
      const providerLabel =
        providerBadge?.displayName ??
        providerDisplayLabel({
          driver: providerDriver,
          displayName: provider?.displayName ?? instanceConfig?.displayName,
          instanceId: fallbackModelSelection.instanceId,
        });
      const shortName = model
        ? resolveModelShortName(model, isProviderDriverKind(providerDriver) ? providerDriver : null)
        : undefined;
      options.set(key, {
        key,
        slug,
        label: model?.name ?? fallbackModelSelection.model,
        ...(shortName ? { shortName } : {}),
        subtitle: model?.subProvider ?? "",
        providerKey: fallbackModelSelection.instanceId,
        providerLabel,
        providerDriver,
        providerBadge,
        isDefault: false,
        isLegacy: model?.isLegacy === true,
        isRetired: !model && provider?.installed === true && provider.models.length > 0,
        ...(isModelSelectionUnavailable(config, fallbackModelSelection, projectId) ||
        (provider !== undefined && !isProviderEnabledForProject(config, provider, projectId)) ||
        provider?.updateRequiredModels?.some((gated) => gated.slug === slug)
          ? { isUnavailable: true }
          : {}),
        capabilities: model?.capabilities ?? null,
        selection: fallbackModelSelection,
      });
    }
  }

  return [...options.values()];
}

export function groupByProvider(options: ReadonlyArray<ModelOption>): ReadonlyArray<ProviderGroup> {
  const groups = new Map<
    string,
    {
      providerLabel: string;
      models: ModelOption[];
      updateRequired: ProviderUpdateRequired | undefined;
      subProviders: ModelOption["providerSubProviders"];
    }
  >();
  for (const option of options) {
    const existing = groups.get(option.providerKey);
    if (existing) {
      existing.models.push(option);
      existing.updateRequired ??= option.providerUpdateRequired;
      existing.subProviders ??= option.providerSubProviders;
    } else {
      groups.set(option.providerKey, {
        providerLabel: option.providerLabel,
        models: [option],
        updateRequired: option.providerUpdateRequired,
        subProviders: option.providerSubProviders,
      });
    }
  }

  return [...groups.entries()].map(([providerKey, group]) => ({
    providerKey,
    providerLabel: group.providerLabel,
    models: group.models,
    ...(group.updateRequired ? { updateRequired: group.updateRequired } : {}),
    ...(group.subProviders ? { subProviders: group.subProviders } : {}),
  }));
}
