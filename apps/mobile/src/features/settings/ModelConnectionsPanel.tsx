import { useAtomValue } from "@effect/atom-react";
import {
  LOCAL_API_PRESETS,
  SUGGESTED_ACCOUNTS,
  deleteAccountModel,
  mergeAccountModels,
  pullAccountModels,
  refreshConnectionModels,
  upsertAccountModel,
  type AccountModelConnection,
  type LocalApiKind,
} from "@t9.io/client-runtime/account/models";
import { T, useGT } from "gt-react-native";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";

import { AppText as Text, AppTextInput as TextInput } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import {
  readLocalModelConnections,
  writeLocalModelConnections,
} from "../../cloud/modelConnectionsStore";
import { resolveSupabasePublicConfig } from "../../cloud/supabaseClient";
import { useAccountSession } from "../../hooks/useAccountSession";
import { environmentPresentations } from "../../state/presentation";

function newId(): string {
  return `model-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function ModelConnectionsPanel() {
  const gt = useGT();
  const account = useAccountSession();
  const config = resolveSupabasePublicConfig();
  const [connections, setConnections] = useState<AccountModelConnection[]>([]);
  const [api, setApi] = useState<LocalApiKind>("ollama");
  const [baseUrl, setBaseUrl] = useState(LOCAL_API_PRESETS[0]!.baseUrl);
  const [apiKey, setApiKey] = useState("");
  const [status, setStatus] = useState("");
  const providersByEnvironment = useAtomValue(environmentPresentations.providersByEnvironmentAtom);

  const persist = async (next: AccountModelConnection[]) => {
    setConnections(next);
    await writeLocalModelConnections(next);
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
    for (const connection of next) await upsertAccountModel(live, session, connection);
  };

  // oxlint-disable-next-line t9io/no-unreasoned-state-sync -- load local models, then the account copy after sign-in
  useEffect(() => {
    void readLocalModelConnections().then(setConnections);
    if (
      !account.signedIn ||
      account.accountId === null ||
      account.accessToken === null ||
      config.url === null ||
      config.anonKey === null
    ) {
      return;
    }
    void Promise.all([
      readLocalModelConnections(),
      pullAccountModels(
        { url: config.url, anonKey: config.anonKey },
        { userId: account.accountId, accessToken: account.accessToken },
      ),
    ]).then(async ([local, remote]) => {
      const merged = [...mergeAccountModels(local, remote)];
      setConnections(merged);
      await writeLocalModelConnections(merged);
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
      setStatus(gt`Models listed`);
    } catch (error) {
      await persist([...connections, draft]);
      setStatus(error instanceof Error ? error.message : gt`Could not list models.`);
    }
  };

  return (
    <View className="mb-4 gap-3 px-1">
      <Text className="text-base text-foreground">{gt`Models`}</Text>
      <Text className="text-sm text-foreground-muted">
        {gt`Use connected AIs, your keys, or local APIs such as Ollama, llama.cpp, and Strata.`}
      </Text>
      {SUGGESTED_ACCOUNTS.map((account) => {
        const connected = [...providersByEnvironment.values()].some((providers) =>
          providers.some(
            (provider) =>
              provider.driver === account.driver && provider.auth.status === "authenticated",
          ),
        );
        return (
          <View key={account.driver} className="gap-1 rounded-xl border border-border p-3">
            <Text className="text-base text-foreground">{account.label}</Text>
            <Text className="text-sm text-foreground-muted">
              {connected ? (
                <T>Connected.</T>
              ) : (
                <T>Not connected. Sign in on your computer to use it.</T>
              )}
            </Text>
          </View>
        );
      })}
      <View className="flex-row flex-wrap gap-2">
        {LOCAL_API_PRESETS.filter(
          (preset) => preset.id !== "anthropic" && preset.id !== "gemini",
        ).map((preset) => (
          <Pressable
            key={preset.id}
            onPress={() => {
              setApi(preset.id);
              setBaseUrl(preset.baseUrl);
            }}
            className="rounded-full border border-border px-3 py-1"
          >
            <Text className="text-sm text-foreground">{preset.label}</Text>
          </Pressable>
        ))}
      </View>
      <TextInput
        value={baseUrl}
        onChangeText={setBaseUrl}
        placeholder={gt`API URL`}
        className="rounded-xl border border-border px-3 py-2 text-foreground"
      />
      <TextInput
        value={apiKey}
        onChangeText={setApiKey}
        placeholder={gt`API key (optional for local APIs)`}
        secureTextEntry
        className="rounded-xl border border-border px-3 py-2 text-foreground"
      />
      <Button label={gt`Connect and list models`} onPress={() => void add()} />
      {status.length > 0 ? <Text className="text-sm text-foreground-muted">{status}</Text> : null}
      {connections.map((connection) => (
        <View key={connection.connectionId} className="gap-2 rounded-xl border border-border p-3">
          <Text className="text-base text-foreground">{connection.label}</Text>
          <Text className="text-xs text-foreground-muted">{connection.baseUrl}</Text>
          {connection.models.map((model) => (
            <Pressable
              key={model.id}
              onPress={() => {
                void persist(
                  connections.map((entry) =>
                    entry.connectionId === connection.connectionId
                      ? { ...entry, selectedModelId: model.id, updatedAt: new Date().toISOString() }
                      : entry,
                  ),
                );
              }}
            >
              <Text className="text-sm text-foreground">
                {connection.selectedModelId === model.id ? `✓ ${model.name}` : model.name}
              </Text>
            </Pressable>
          ))}
          <Button
            label={gt`Remove`}
            tone="secondary"
            onPress={() => {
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
          />
        </View>
      ))}
    </View>
  );
}
