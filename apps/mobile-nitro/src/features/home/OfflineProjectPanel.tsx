import {
  queueOfflineMessage,
  removeOfflineFile,
  renameOfflineFile,
  resolveOfflineConflict,
  upsertOfflineFile,
  type OfflineProjectCache,
} from "@t9.io/client-runtime/offline/project-cache";
import { msg } from "gt-i18n";
import { useEffect, useState } from "react";
import { Text, TextInput, View } from "nitro-ui-renderer";

import { useMessages } from "../../i18n/messages.ts";
import {
  loadOfflineProjectCache,
  saveOfflineProjectCache,
} from "../../offline/projectCacheStore.ts";
import { useTheme } from "../../ui/theme.ts";
import { HomeDropdown } from "./HomeDropdown.tsx";

export function OfflineProjectPanel(props: { readonly projectId: string }) {
  const m = useMessages();
  const theme = useTheme();
  const [cache, setCache] = useState<OfflineProjectCache | null>(null);
  const [path, setPath] = useState("README.md");
  const [contents, setContents] = useState("");
  const [draft, setDraft] = useState("");
  const [renameTo, setRenameTo] = useState("");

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
    <View layout={{ gap: 8, paddingTop: 8 }}>
      <Text fontSize={14} color={theme.foreground}>
        {m(msg("Offline project cache"))}
      </Text>
      <TextInput
        defaultValue={path}
        placeholder={m(msg("File path"))}
        onTextChanged={(change) => setPath(change.text)}
      />
      <TextInput
        defaultValue={contents}
        placeholder={m(msg("File contents"))}
        onTextChanged={(change) => setContents(change.text)}
      />
      <TextInput
        defaultValue={renameTo}
        placeholder={m(msg("Rename to"))}
        onTextChanged={(change) => setRenameTo(change.text)}
      />
      <TextInput
        defaultValue={draft}
        placeholder={m(msg("Chat draft"))}
        onTextChanged={(change) => {
          setDraft(change.text);
          void persist({ ...cache, chatDrafts: { ...cache.chatDrafts, main: change.text } });
        }}
      />
      <HomeDropdown
        label={m(msg("File actions"))}
        items={[
          { id: "save", title: m(msg("Save file")), group: "", on: false },
          { id: "delete", title: m(msg("Delete file")), group: "", on: false, destructive: true },
          { id: "rename", title: m(msg("Rename file")), group: "", on: false },
          { id: "queue", title: m(msg("Queue message")), group: "", on: false },
          { id: "local", title: m(msg("Keep local")), group: "resolve", on: false },
          { id: "server", title: m(msg("Keep server")), group: "resolve", on: false },
          { id: "merge", title: m(msg("Merge")), group: "resolve", on: false },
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
          }
        }}
      />
    </View>
  );
}
