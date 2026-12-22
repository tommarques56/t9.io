import { createFileRoute } from "@tanstack/react-router";
import { EnvironmentId, ProviderInstanceId } from "@t9.io/contracts";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { ModelConnectionsSettings } from "../components/settings/ModelConnectionsSettings";
import { ProviderLoginList } from "../components/settings/ProviderLoginList";
import { useSettingsScope } from "../components/settings/SettingsScopeContext";
import { SettingsPageContainer } from "../components/settings/settingsLayout";

const decodeEnvironmentId = Schema.decodeUnknownOption(EnvironmentId);
const decodeProviderInstanceId = Schema.decodeUnknownOption(ProviderInstanceId);

function SettingsProvidersRoute() {
  const { environment } = useSettingsScope();
  return (
    <>
      <SettingsPageContainer className="pb-0">
        <ModelConnectionsSettings />
      </SettingsPageContainer>
      {environment ? (
        <ProviderLoginList
          environmentId={environment.environmentId}
          environmentLabel={environment.label}
        />
      ) : null}
    </>
  );
}

export const Route = createFileRoute("/_chat/settings/providers")({
  validateSearch: (
    raw: Record<string, unknown>,
  ): { environmentId?: EnvironmentId; instanceId?: ProviderInstanceId | undefined } => {
    const environmentId = Option.getOrUndefined(decodeEnvironmentId(raw.environmentId));
    return {
      ...(environmentId ? { environmentId } : {}),
      // An explicit undefined stops an invalid raw id from surviving the router's search merge.
      instanceId: Option.getOrUndefined(decodeProviderInstanceId(raw.instanceId)),
    };
  },
  component: SettingsProvidersRoute,
});
