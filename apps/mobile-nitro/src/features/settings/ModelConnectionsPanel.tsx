import { useAtomValue } from "@effect/atom-react";
import {
  LOCAL_API_PRESETS,
  SUGGESTED_ACCOUNTS,
  mergeAccountModels,
  pullAccountModels,
  refreshConnectionModels,
  upsertAccountModel,
  type AccountModelConnection,
  type LocalApiKind,
} from "@t9.io/client-runtime/account/models";
import { msg } from "gt-i18n";
import { useEffect, useState } from "react";
import { Text, TextInput, View } from "nitro-ui-renderer";

import {
  readLocalModelConnections,
  writeLocalModelConnections,
} from "../../cloud/modelConnectionsStore.ts";
import { readSupabaseSession } from "../../cloud/supabaseClient.ts";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "../../cloud/config.ts";
import { useMessages } from "../../i18n/messages.ts";
import { environmentPresentations } from "../../state/environments.ts";
import { Button } from "../../ui/Button.tsx";
import { Pressable } from "../../ui/Pressable.tsx";
import { useTheme } from "../../ui/theme.ts";

export function ModelConnectionsPanel() {
  const m = useMessages();
  const theme = useTheme();
  const [connections, setConnections] = useState<AccountModelConnection[]>([]);
  const [api, setApi] = useState<LocalApiKind>("ollama");
  const [baseUrl, setBaseUrl] = useState(LOCAL_API_PRESETS[0]!.baseUrl);
  const [apiKey, setApiKey] = useState("");
  const [status, setStatus] = useState("");
  const providersByEnvironment = useAtomValue(environmentPresentations.providersByEnvironmentAtom);

  const persist = async (next: AccountModelConnection[]) => {
    setConnections(next);
    await writeLocalModelConnections(next);
    const session = await readSupabaseSession();
    if (session === null || SUPABASE_URL.length === 0 || SUPABASE_ANON_KEY.length === 0) return;
    for (const connection of next) {
      await upsertAccountModel(
        { url: SUPABASE_URL, anonKey: SUPABASE_ANON_KEY },
        { userId: session.user.id, accessToken: session.access_token },
        connection,
      );
    }
  };

  useEffect(() => {
    void (async () => {
      const local = await readLocalModelConnections();
      setConnections(local);
      const session = await readSupabaseSession();
      if (session === null || SUPABASE_URL.length === 0) return;
      const remote = await pullAccountModels(
        { url: SUPABASE_URL, anonKey: SUPABASE_ANON_KEY },
        { userId: session.user.id, accessToken: session.access_token },
      );
      const merged = [...mergeAccountModels(local, remote)];
      setConnections(merged);
      await writeLocalModelConnections(merged);
    })();
  }, []);

  const add = async () => {
    const preset = LOCAL_API_PRESETS.find((entry) => entry.id === api) ?? LOCAL_API_PRESETS[0]!;
    const draft: AccountModelConnection = {
      connectionId: `model-${Date.now()}`,
      kind: preset.kind,
      api,
      label: preset.label,
      baseUrl: baseUrl.trim() || preset.baseUrl,
      apiKey: apiKey.trim(),
      models: [],
      selectedModelId: null,
      updatedAt: new Date().toISOString(),
    };
    try {
      const listed = await refreshConnectionModels(draft);
      await persist([...connections, listed]);
      setStatus(m(msg("Models listed")));
    } catch (error) {
      await persist([...connections, draft]);
      setStatus(error instanceof Error ? error.message : m(msg("Could not list models.")));
    }
  };

  return (
    <View layout={{ gap: 8, padding: 12 }}>
      <Text fontSize={16} color={theme.foreground}>
        {m(msg("Models"))}
      </Text>
      <Text fontSize={13} color={theme.muted}>
        {m(
          msg("Use connected AIs, your keys, or local APIs such as Ollama, llama.cpp, and Strata."),
        )}
      </Text>
      {SUGGESTED_ACCOUNTS.map((account) => {
        const connected = [...providersByEnvironment.values()].some((providers) =>
          providers.some(
            (provider) =>
              provider.driver === account.driver && provider.auth.status === "authenticated",
          ),
        );
        return (
          <View key={account.driver} layout={{ gap: 4 }}>
            <Text fontSize={16} color={theme.foreground}>
              {account.label}
            </Text>
            <Text fontSize={13} color={theme.muted}>
              {connected
                ? m(msg("Connected."))
                : m(msg("Not connected. Sign in on your computer to use it."))}
            </Text>
          </View>
        );
      })}
      {LOCAL_API_PRESETS.filter(
        (preset) => preset.id !== "anthropic" && preset.id !== "gemini",
      ).map((preset) => (
        <Pressable
          key={preset.id}
          onPress={() => {
            setApi(preset.id);
            setBaseUrl(preset.baseUrl);
          }}
        >
          <Text color={theme.foreground}>{preset.label}</Text>
        </Pressable>
      ))}
      <TextInput
        defaultValue={baseUrl}
        placeholder={m(msg("API URL"))}
        onTextChanged={(c) => setBaseUrl(c.text)}
      />
      <TextInput
        defaultValue={apiKey}
        placeholder={m(msg("API key (optional for local APIs)"))}
        onTextChanged={(c) => setApiKey(c.text)}
      />
      <Button label={m(msg("Connect and list models"))} onPress={() => void add()} />
      {status.length > 0 ? <Text color={theme.muted}>{status}</Text> : null}
      {connections.map((connection) => (
        <View key={connection.connectionId} layout={{ gap: 4 }}>
          <Text color={theme.foreground}>{connection.label}</Text>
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
              <Text color={theme.foreground}>
                {connection.selectedModelId === model.id ? `✓ ${model.name}` : model.name}
              </Text>
            </Pressable>
          ))}
        </View>
      ))}
    </View>
  );
}
