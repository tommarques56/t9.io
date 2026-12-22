import { useAtomValue } from "@effect/atom-react";
import {
  AuthProvidersManageScope,
  isManagedDriverAllowed,
  PROVIDER_DISPLAY_NAMES,
  type EnvironmentId,
  type ServerProvider,
} from "@t9.io/contracts";
import { isOpenHarness, isSubscriptionHarness } from "@t9.io/shared/localModelApis";
import { useGT } from "gt-react";

import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { providersIgnoringCheckedAtAtom } from "../../state/server";
import { useEnvironmentScope } from "../../state/session";
import { useManagedPolicy } from "../../state/managedPolicy";
import { ProviderAuthenticationSection } from "./ProviderAuthenticationSection";
import { SettingsGroup } from "./SettingsGroup";
import { useSearchableSetting } from "./settingsSearch";
import { SettingsPageContainer, SettingsRow, SettingsSection } from "./settingsLayout";

function providerLabel(provider: ServerProvider) {
  // The Cursor account is stored as "Grok Build". The page names the harness.
  if (provider.driver === "cursor") return PROVIDER_DISPLAY_NAMES[provider.driver] ?? "Cursor";
  return provider.displayName ?? PROVIDER_DISPLAY_NAMES[provider.driver] ?? provider.driver;
}

/** The Providers page: one row per provider, with sign-in and nothing else. */
export function ProviderLoginList({
  environmentId,
  environmentLabel,
}: {
  readonly environmentId: EnvironmentId;
  readonly environmentLabel: string;
}) {
  const gt = useGT();
  const searchableSetting = useSearchableSetting();
  const providers = useAtomValue(providersIgnoringCheckedAtAtom(environmentId));
  const managedPolicy = useManagedPolicy(environmentId);
  const canManage = useEnvironmentScope(environmentId, AuthProvidersManageScope);
  const rows = providers.filter(
    (provider) =>
      isManagedDriverAllowed(managedPolicy, provider.driver) &&
      provider.instanceId !== "devReplay" &&
      provider.displayName !== "Replay (dev)" &&
      !provider.displayName?.startsWith("ChatGPT") &&
      (isSubscriptionHarness(provider.driver) || isOpenHarness(provider.driver)),
  );

  return (
    <SettingsPageContainer className="gap-8">
      <SettingsSection {...searchableSetting("providers")} variant="plain">
        {canManage ? null : (
          <SettingsGroup>
            <SettingsRow
              title={gt`Limited permissions`}
              description={gt`This session can view ${{ environment: environmentLabel }}'s providers but can't change their settings.`}
            />
          </SettingsGroup>
        )}
        <SettingsGroup>
          {rows.length === 0 ? (
            <SettingsRow title={gt`No providers configured.`} />
          ) : (
            rows.map((provider) => {
              const label = providerLabel(provider);
              return (
                <ProviderAuthenticationSection
                  key={provider.instanceId}
                  environmentId={environmentId}
                  environmentLabel={environmentLabel}
                  instanceId={provider.instanceId}
                  provider={provider}
                  readOnly={!canManage}
                  forceSignIn
                  title={
                    <span className="inline-flex min-w-0 items-center gap-2.5">
                      <ProviderInstanceIcon
                        driverKind={provider.driver}
                        displayName={label}
                        size="compact"
                        acpRegistryIconUrl={provider.iconUrl}
                      />
                      <span className="truncate">{label}</span>
                    </span>
                  }
                />
              );
            })
          )}
        </SettingsGroup>
      </SettingsSection>
    </SettingsPageContainer>
  );
}
