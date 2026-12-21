export const T9_HOSTED_INSTANCE_ID = "t9-hosted";

export function isHostedT9Instance(instanceId: string | null | undefined): boolean {
  return instanceId === T9_HOSTED_INSTANCE_ID;
}

export function hostedModelsAllowed(signedIn: boolean): boolean {
  return signedIn;
}

export function filterHostedProviders<T extends { readonly instanceId: string }>(
  providers: ReadonlyArray<T>,
  signedIn: boolean,
): ReadonlyArray<T> {
  if (signedIn) return providers;
  return providers.filter((provider) => !isHostedT9Instance(provider.instanceId));
}
