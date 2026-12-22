import { useAtomValue } from "@effect/atom-react";
import {
  LOCAL_API_PRESETS,
  SUGGESTED_ACCOUNTS,
  mergeAccountModels,
  pullAccountModels,
  refreshConnectionModels,
  upsertAccountModel,
  deleteAccountModel,
  type AccountModelConnection,
  type LocalApiKind,
} from "@t9.io/client-runtime/account/models";
import { T, useGT } from "gt-react";
import { useEffect, useState } from "react";

import { resolveSupabasePublicConfig } from "../../cloud/supabaseClient";
import {
  readLocalModelConnections,
  writeLocalModelConnections,
} from "../../cloud/modelConnectionsStore";
import { useAccountSession } from "../../hooks/useAccountSession";
import { primaryServerProvidersIgnoringCheckedAtAtom } from "../../state/server";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { SettingsRow, SettingsSection } from "./settingsLayout";

function newId(): string {
  return typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `model-${Date.now()}`;
}

export function ModelConnectionsSettings() {
  const gt = useGT();
  const account = useAccountSession();
  const config = resolveSupabasePublicConfig();
  const [connections, setConnections] = useState<AccountModelConnection[]>(() =>
    readLocalModelConnections(),
  );
  const [api, setApi] = useState<LocalApiKind>("ollama");
  const [baseUrl, setBaseUrl] = useState(LOCAL_API_PRESETS[0]!.baseUrl);
  const [apiKey, setApiKey] = useState("");
  const [status, setStatus] = useState("");
  const providers = useAtomValue(primaryServerProvidersIgnoringCheckedAtAtom);

  const persist = async (next: AccountModelConnection[]) => {
    setConnections(next);
    writeLocalModelConnections(next);
    if (
      !account.signedIn ||
      account.accountId === null ||
      account.accessToken === null ||
      config.url === null ||
      config.anonKey === null
    ) {
      return;
    }
    const session = { userId: account.accountId, accessToken: account.accessToken };
    const live = { url: config.url, anonKey: config.anonKey };
    for (const connection of next) {
      await upsertAccountModel(live, session, connection);
    }
  };

  // oxlint-disable-next-line t9io/no-unreasoned-state-sync -- signed-in devices pull the account model list
  useEffect(() => {
    if (
      !account.signedIn ||
      account.accountId === null ||
      account.accessToken === null ||
      config.url === null ||
      config.anonKey === null
    ) {
      return;
    }
    void pullAccountModels(
      { url: config.url, anonKey: config.anonKey },
      { userId: account.accountId, accessToken: account.accessToken },
    ).then((remote) => {
      const merged = [...mergeAccountModels(readLocalModelConnections(), remote)];
      setConnections(merged);
      writeLocalModelConnections(merged);
    });
  }, [account.accessToken, account.accountId, account.signedIn, config.anonKey, config.url]);

  const add = async () => {
    const preset = LOCAL_API_PRESETS.find((entry) => entry.id === api) ?? LOCAL_API_PRESETS[0]!;
    const draft: AccountModelConnection = {
      connectionId: newId(),
      kind: preset.kind,
      api,
      label: preset.label,
      baseUrl: baseUrl.trim() || preset.baseUrl,
      apiKey: apiKey.trim(),
      models: [],
      selectedModelId: null,
      updatedAt: new Date().toISOString(),
    };
    setStatus(gt`Listing models…`);
    try {
      const listed = await refreshConnectionModels(draft);
      await persist([...connections, listed]);
      setStatus(
        listed.models.length === 0
          ? gt`Connected, but no models were listed.`
          : gt`${{ count: listed.models.length }} models listed`,
      );
    } catch (error) {
      await persist([...connections, draft]);
      setStatus(error instanceof Error ? error.message : gt`Could not list models.`);
    }
  };

  return (
    <SettingsSection title={gt`Models`}>
      <SettingsRow
        title={gt`Connected AIs, keys, and local APIs`}
        description={
          account.signedIn
            ? gt`These models sync with your account. The phone uses the same list after sign-in.`
            : gt`Without an account you can still use connected AIs, your own keys, and local models on this computer.`
        }
      />
      <div className="space-y-3 px-4 py-3">
        {SUGGESTED_ACCOUNTS.map((account) => {
          const connected = providers.some(
            (provider) =>
              provider.driver === account.driver && provider.auth.status === "authenticated",
          );
          return (
            <div key={account.driver} className="rounded-lg border border-border p-3">
              <strong className="text-sm">{account.label}</strong>
              <p className="mt-1 text-xs text-muted-foreground">
                {connected ? (
                  <T>Connected.</T>
                ) : (
                  <T>Not connected. Sign in on your computer to use it.</T>
                )}
              </p>
            </div>
          );
        })}
        <div className="flex flex-wrap gap-2">
          {LOCAL_API_PRESETS.filter(
            (preset) => preset.id !== "anthropic" && preset.id !== "gemini",
          ).map((preset) => (
            <Button
              key={preset.id}
              size="xs"
              variant={api === preset.id ? "default" : "outline"}
              onClick={() => {
                setApi(preset.id);
                setBaseUrl(preset.baseUrl);
              }}
            >
              {preset.label}
            </Button>
          ))}
        </div>
        <Input
          value={baseUrl}
          onChange={(event) => setBaseUrl(event.target.value)}
          placeholder={gt`API URL`}
        />
        <Input
          value={apiKey}
          onChange={(event) => setApiKey(event.target.value)}
          placeholder={gt`API key (optional for local APIs)`}
          type="password"
        />
        <Button size="sm" onClick={() => void add()}>
          <T>Connect and list models</T>
        </Button>
        {status.length > 0 ? <p className="text-xs text-muted-foreground">{status}</p> : null}
        {connections.map((connection) => (
          <div key={connection.connectionId} className="rounded-lg border border-border p-3">
            <div className="flex items-center justify-between gap-2">
              <strong className="text-sm">{connection.label}</strong>
              <Button
                size="xs"
                variant="outline"
                onClick={() => {
                  void persist(
                    connections.filter((entry) => entry.connectionId !== connection.connectionId),
                  );
                  if (
                    account.signedIn &&
                    account.accountId &&
                    account.accessToken &&
                    config.url &&
                    config.anonKey
                  ) {
                    void deleteAccountModel(
                      { url: config.url, anonKey: config.anonKey },
                      { userId: account.accountId, accessToken: account.accessToken },
                      connection.connectionId,
                    );
                  }
                }}
              >
                <T>Remove</T>
              </Button>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">{connection.baseUrl}</p>
            <div className="mt-2 flex flex-wrap gap-1">
              {connection.models.map((model) => (
                <Button
                  key={model.id}
                  size="xs"
                  variant={connection.selectedModelId === model.id ? "default" : "outline"}
                  onClick={() => {
                    void persist(
                      connections.map((entry) =>
                        entry.connectionId === connection.connectionId
                          ? {
                              ...entry,
                              selectedModelId: model.id,
                              updatedAt: new Date().toISOString(),
                            }
                          : entry,
                      ),
                    );
                  }}
                >
                  {model.name}
                </Button>
              ))}
            </div>
            <Button
              className="mt-2"
              size="xs"
              variant="outline"
              onClick={() => {
                void refreshConnectionModels(connection)
                  .then((listed) =>
                    persist(
                      connections.map((entry) =>
                        entry.connectionId === connection.connectionId ? listed : entry,
                      ),
                    ),
                  )
                  .catch((error: unknown) => {
                    setStatus(error instanceof Error ? error.message : gt`Could not list models.`);
                  });
              }}
            >
              <T>Refresh models</T>
            </Button>
          </div>
        ))}
      </div>
    </SettingsSection>
  );
}
