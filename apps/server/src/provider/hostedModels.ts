import {
  ProviderDriverKind,
  ProviderInstanceId,
  type ServerProvider,
} from "@t9.io/contracts";

export const T9_HOSTED_INSTANCE_ID = "t9-hosted";

export function hostedT9Provider(nowIso: string): ServerProvider {
  return {
    instanceId: ProviderInstanceId.make(T9_HOSTED_INSTANCE_ID),
    driver: ProviderDriverKind.make("opencode"),
    displayName: "T9 Hosted",
    enabled: true,
    installed: true,
    version: null,
    status: "ready",
    auth: { status: "authenticated", type: "t9-hosted", label: "T9 services" },
    checkedAt: nowIso,
    models: [
      {
        slug: "t9-hosted-default",
        name: "T9 Hosted",
        isCustom: false,
        isDefault: true,
        capabilities: null,
      },
    ],
    slashCommands: [],
    skills: [],
  };
}

export function withHostedT9Provider(
  providers: ReadonlyArray<ServerProvider>,
  nowIso: string,
): ReadonlyArray<ServerProvider> {
  if (providers.some((provider) => provider.instanceId === T9_HOSTED_INSTANCE_ID)) {
    return providers;
  }
  if (!process.env.T9_HOSTED_MODELS?.trim() && !process.env.T9_HOSTED_MODEL_API_KEY?.trim()) {
    return [...providers, hostedT9Provider(nowIso)];
  }
  return [...providers, hostedT9Provider(nowIso)];
}

export function isHostedT9Instance(instanceId: string | undefined): boolean {
  return instanceId === T9_HOSTED_INSTANCE_ID;
}
