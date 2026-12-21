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
import { loadOfflineProjectCache, saveOfflineProjectCache } from "../../offline/projectCacheStore.ts";
import { Pressable } from "../../ui/Pressable.tsx";
import { useTheme } from "../../ui/theme.ts";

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
      <Pressable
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
      >
        <Text fontSize={13} color={theme.foreground}>
          {m(msg("Save file"))}
        </Text>
      </Pressable>
      <Pressable onPress={() => void persist(removeOfflineFile(cache, path))}>
        <Text fontSize={13} color={theme.foreground}>
          {m(msg("Delete file"))}
        </Text>
      </Pressable>
      <TextInput
        defaultValue={renameTo}
        placeholder={m(msg("Rename to"))}
        onTextChanged={(change) => setRenameTo(change.text)}
      />
      <Pressable
        onPress={() => {
          if (!renameTo.trim()) return;
          void persist(renameOfflineFile(cache, path, renameTo.trim()));
          setPath(renameTo.trim());
        }}
      >
        <Text fontSize={13} color={theme.foreground}>
          {m(msg("Rename file"))}
        </Text>
      </Pressable>
      <TextInput
        defaultValue={draft}
        placeholder={m(msg("Chat draft"))}
        onTextChanged={(change) => {
          setDraft(change.text);
          void persist({ ...cache, chatDrafts: { ...cache.chatDrafts, main: change.text } });
        }}
      />
      <Pressable
        onPress={() => {
          void persist(
            queueOfflineMessage(cache, {
              threadId: "main",
              text: draft,
              queuedAt: new Date().toISOString(),
            }),
          );
        }}
      >
        <Text fontSize={13} color={theme.foreground}>
          {m(msg("Queue message"))}
        </Text>
      </Pressable>
      {(["local", "server", "merge"] as const).map((choice) => (
        <Pressable
          key={choice}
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
          }}
        >
          <Text fontSize={13} color={theme.foreground}>
            {choice}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
