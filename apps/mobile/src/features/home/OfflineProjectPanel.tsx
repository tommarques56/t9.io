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

import { AppText as Text, AppTextInput as TextInput } from "../../components/ui/AppText";
import { loadOfflineProjectCache, saveOfflineProjectCache } from "../../offline/projectCacheStore";
import { HomeDropdown } from "./HomeDropdown";

export function OfflineProjectPanel(props: { readonly projectId: string }) {
  const gt = useGT();
  const [cache, setCache] = useState<OfflineProjectCache | null>(null);
  const [path, setPath] = useState("README.md");
  const [contents, setContents] = useState("");
  const [draft, setDraft] = useState("");
  const [renameTo, setRenameTo] = useState("");
  const [conflict, setConflict] = useState<OfflineConflictChoice | null>(null);

  // oxlint-disable-next-line t9io/no-unreasoned-state-sync -- loads this project's offline cache on mount and when the project changes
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
      <TextInput value={renameTo} onChangeText={setRenameTo} placeholder={gt`Rename to`} />
      <TextInput
        value={draft}
        onChangeText={(value) => {
          setDraft(value);
          void persist({ ...cache, chatDrafts: { ...cache.chatDrafts, main: value } });
        }}
        placeholder={gt`Chat draft`}
      />
      <HomeDropdown
        label={gt`File actions`}
        accessibilityLabel={gt`Offline file actions`}
        actions={[
          { id: "save", title: gt`Save file` },
          { id: "delete", title: gt`Delete file`, destructive: true },
          { id: "rename", title: gt`Rename file` },
          { id: "queue", title: gt`Queue message` },
          ...(conflict === null
            ? [{ id: "resolve", title: gt`Reconnect and resolve conflicts` }]
            : [
                { id: "local", title: gt`Keep local` },
                { id: "server", title: gt`Keep server` },
                { id: "merge", title: gt`Merge` },
              ]),
        ]}
        onSelect={(id) => {
          if (id === "save") {
            void persist(
              upsertOfflineFile(cache, {
                relativePath: path,
                contents,
                updatedAt: new Date().toISOString(),
                dirty: true,
              }),
            );
            return;
          }
          if (id === "delete") {
            void persist(removeOfflineFile(cache, path));
            return;
          }
          if (id === "rename") {
            if (!renameTo.trim()) return;
            void persist(renameOfflineFile(cache, path, renameTo.trim()));
            setPath(renameTo.trim());
            return;
          }
          if (id === "queue") {
            void persist(
              queueOfflineMessage(cache, {
                threadId: "main",
                text: draft,
                queuedAt: new Date().toISOString(),
              }),
            );
            return;
          }
          if (id === "resolve") {
            setConflict("local");
            return;
          }
          if (id === "local" || id === "server" || id === "merge") {
            const local = cache.files.find((file) => file.relativePath === path);
            if (!local) return;
            const resolved = resolveOfflineConflict(
              local,
              { ...local, contents: `${local.contents}\n`, dirty: false },
              id,
            );
            void persist(upsertOfflineFile(cache, resolved));
            setContents(resolved.contents);
            setConflict(null);
          }
        }}
      />
      <Text className="text-xs text-foreground-muted">
        {gt`Queued messages`}: {cache.queuedMessages.length}
      </Text>
    </View>
  );
}
