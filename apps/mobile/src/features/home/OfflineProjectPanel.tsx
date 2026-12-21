import {
  queueOfflineMessage,
  removeOfflineFile,
  renameOfflineFile,
  resolveOfflineConflict,
  upsertOfflineFile,
  type OfflineConflictChoice,
  type OfflineProjectCache,
} from "@t9.io/client-runtime/offline/project-cache";
import { useGT } from "gt-react-native";
import { useEffect, useState } from "react";
import { View } from "react-native";

import { Button } from "../../components/ui/Button";
import { AppText as Text, AppTextInput as TextInput } from "../../components/ui/AppText";
import { loadOfflineProjectCache, saveOfflineProjectCache } from "../../offline/projectCacheStore";

export function OfflineProjectPanel(props: { readonly projectId: string }) {
  const gt = useGT();
  const [cache, setCache] = useState<OfflineProjectCache | null>(null);
  const [path, setPath] = useState("README.md");
  const [contents, setContents] = useState("");
  const [draft, setDraft] = useState("");
  const [renameTo, setRenameTo] = useState("");
  const [conflict, setConflict] = useState<OfflineConflictChoice | null>(null);

  useEffect(() => {
    void loadOfflineProjectCache(props.projectId).then((loaded) => {
      setCache(loaded);
      const first = loaded.files[0];
      if (first) {
        setPath(first.relativePath);
        setContents(first.contents);
      }
      setDraft(loaded.chatDrafts.main ?? "");
    });
  }, [props.projectId]);

  const persist = async (next: OfflineProjectCache) => {
    setCache(next);
    await saveOfflineProjectCache(next);
  };

  if (cache === null) return null;

  return (
    <View className="mt-3 gap-2">
      <Text className="text-sm font-t9-medium text-foreground">{gt`Offline project cache`}</Text>
      <Text className="text-xs text-foreground-muted">
        {gt`Open, edit, create, rename, and delete files while offline. Agent turns wait for the server.`}
      </Text>
      <TextInput value={path} onChangeText={setPath} placeholder={gt`File path`} />
      <TextInput value={contents} onChangeText={setContents} placeholder={gt`File contents`} />
      <Button
        label={gt`Save file`}
        onPress={() => {
          void persist(
            upsertOfflineFile(cache, {
              relativePath: path,
              contents,
              updatedAt: new Date().toISOString(),
              dirty: true,
            }),
          );
        }}
      />
      <Button
        label={gt`Delete file`}
        onPress={() => {
          void persist(removeOfflineFile(cache, path));
        }}
      />
      <TextInput value={renameTo} onChangeText={setRenameTo} placeholder={gt`Rename to`} />
      <Button
        label={gt`Rename file`}
        onPress={() => {
          if (!renameTo.trim()) return;
          void persist(renameOfflineFile(cache, path, renameTo.trim()));
          setPath(renameTo.trim());
        }}
      />
      <TextInput
        value={draft}
        onChangeText={(value) => {
          setDraft(value);
          void persist({ ...cache, chatDrafts: { ...cache.chatDrafts, main: value } });
        }}
        placeholder={gt`Chat draft`}
      />
      <Button
        label={gt`Queue message`}
        onPress={() => {
          void persist(
            queueOfflineMessage(cache, {
              threadId: "main",
              text: draft,
              queuedAt: new Date().toISOString(),
            }),
          );
        }}
      />
      <Text className="text-xs text-foreground-muted">
        {gt`Queued messages`}: {cache.queuedMessages.length}
      </Text>
      {conflict === null ? (
        <Button
          label={gt`Reconnect and resolve conflicts`}
          onPress={() => setConflict("local")}
        />
      ) : (
        <View className="gap-2">
          {(["local", "server", "merge"] as const).map((choice) => (
            <Button
              key={choice}
              label={choice}
              onPress={() => {
                const local = cache.files.find((file) => file.relativePath === path);
                if (!local) return;
                const resolved = resolveOfflineConflict(
                  local,
                  { ...local, contents: `${local.contents}\n`, dirty: false },
                  choice,
                );
                void persist(upsertOfflineFile(cache, resolved));
                setContents(resolved.contents);
                setConflict(null);
              }}
            />
          ))}
        </View>
      )}
    </View>
  );
}
