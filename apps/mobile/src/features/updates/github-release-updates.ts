import {
  DEFAULT_GITHUB_RELEASE_REPOSITORY,
  GITHUB_RELEASE_POLL_INTERVAL_MS,
  fetchLatestGithubRelease,
  isGithubReleaseNewer,
  selectGithubReleaseAsset,
} from "@t9.io/shared/githubReleaseUpdate";
import Constants from "expo-constants";
import { File, Paths } from "expo-file-system";
import * as Linking from "expo-linking";
import { AppState, Platform } from "react-native";
import { getMessages, msg } from "gt-react-native";

import * as Dialog from "../../components/ui/Dialog";

const STORAGE_FILE = "t9io-github-release.json";

interface StoredRelease {
  readonly tag: string;
}

function currentVersion(): string {
  return (
    (Constants.expoConfig?.extra?.githubReleaseVersion as string | undefined) ?? "0.1.18"
  );
}

function currentCommit(): string | null {
  const commit = Constants.expoConfig?.extra?.appCommit;
  return typeof commit === "string" && commit.trim() ? commit.trim() : null;
}

async function readStored(): Promise<StoredRelease | null> {
  try {
    const file = new File(Paths.document, STORAGE_FILE);
    return JSON.parse(await file.text()) as StoredRelease;
  } catch {
    return null;
  }
}

async function writeStored(tag: string): Promise<void> {
  const file = new File(Paths.document, STORAGE_FILE);
  file.write(JSON.stringify({ tag }));
}

async function downloadAsset(url: string, name: string): Promise<string> {
  const destination = new File(Paths.cache, name);
  const downloaded = await File.downloadFileAsync(url, destination);
  return downloaded.uri;
}

async function promptInstall(releaseName: string, open: () => Promise<void>): Promise<void> {
  const m = await getMessages();
  await new Promise<void>((resolve) => {
    Dialog.alert(
      m(msg("Update available")),
      m(msg("A newer GitHub release is ready. Install it now?")),
      [
        { onPress: () => resolve(), style: "cancel", text: m(msg("Later")) },
        {
          onPress: () => {
            void open().finally(resolve);
          },
          text: m(msg("Install")),
        },
      ],
      { cancelable: true, onDismiss: () => resolve() },
    );
  });
  void releaseName;
}

export async function checkGithubReleaseMobileUpdate(): Promise<void> {
  if (typeof __DEV__ !== "undefined" && __DEV__) return;
  const release = await fetchLatestGithubRelease(DEFAULT_GITHUB_RELEASE_REPOSITORY);
  const stored = await readStored();
  const installed = {
    version: currentVersion(),
    commit: currentCommit() ?? stored?.tag.replace(/^t9io-/u, "") ?? null,
  };
  if (!stored && !currentCommit()) {
    await writeStored(release.tag);
    return;
  }
  if (!isGithubReleaseNewer(release, installed) && stored?.tag === release.tag) return;
  if (!isGithubReleaseNewer(release, installed)) return;

  const platform = Platform.OS === "android" ? "android" : "ios";
  const asset = selectGithubReleaseAsset(release.assets, platform);
  await promptInstall(release.name, async () => {
    if (asset && Platform.OS === "android") {
      const uri = await downloadAsset(asset.url, asset.name);
      await Linking.openURL(uri);
    } else if (asset && asset.name.endsWith(".ipa")) {
      await Linking.openURL(asset.url);
    } else {
      await Linking.openURL(release.htmlUrl);
    }
    await writeStored(release.tag);
  });
}

export function installGithubReleaseMobileUpdates(): () => void {
  if (typeof __DEV__ !== "undefined" && __DEV__) return () => undefined;
  void checkGithubReleaseMobileUpdate().catch((error: unknown) => {
    console.error("GitHub release update check failed.", error);
  });
  const timer = setInterval(() => {
    void checkGithubReleaseMobileUpdate().catch(() => undefined);
  }, GITHUB_RELEASE_POLL_INTERVAL_MS);
  const subscription = AppState.addEventListener("change", (state) => {
    if (state === "active") {
      void checkGithubReleaseMobileUpdate().catch(() => undefined);
    }
  });
  return () => {
    clearInterval(timer);
    subscription.remove();
  };
}
