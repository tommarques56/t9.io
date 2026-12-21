import {
  DEFAULT_GITHUB_RELEASE_REPOSITORY,
  GITHUB_RELEASE_POLL_INTERVAL_MS,
  fetchLatestGithubRelease,
  isGithubReleaseNewer,
  selectGithubReleaseAsset,
} from "@t9.io/shared/githubReleaseUpdate";
import { Platform } from "nitro-ui-core";

import { openUrl, t9Platform } from "../../platform/native.ts";

const STORAGE_PATH = "t9io-github-release.json";

function currentVersion(): string {
  return t9Platform().appVersion().split(" ")[0] ?? "0.0.0";
}

async function readStoredTag(): Promise<string | null> {
  try {
    const raw = await t9Platform().readCacheFile(STORAGE_PATH);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { tag?: string };
    return parsed.tag ?? null;
  } catch {
    return null;
  }
}

export async function checkGithubReleaseNitroUpdate(): Promise<void> {
  const release = await fetchLatestGithubRelease(DEFAULT_GITHUB_RELEASE_REPOSITORY);
  const stored = await readStoredTag();
  if (!stored) {
    await t9Platform().writeCacheFile(STORAGE_PATH, JSON.stringify({ tag: release.tag }));
    return;
  }
  const installed = {
    version: currentVersion(),
    commit: stored.replace(/^t9io-/u, ""),
  };
  const newer =
    isGithubReleaseNewer(release, installed) || (stored !== release.tag && release.tag !== stored);
  if (!newer || stored === release.tag) return;

  const platform = Platform.OS === "android" ? "android" : "ios";
  const asset = selectGithubReleaseAsset(release.assets, platform);
  if (asset && Platform.OS === "android") {
    const response = await fetch(asset.url);
    if (response.ok) {
      await t9Platform().writeCacheFileBytes(asset.name, await response.arrayBuffer());
      const uri = await t9Platform().copyCacheFile(asset.name, asset.name);
      openUrl(uri);
    } else {
      openUrl(release.htmlUrl);
    }
  } else {
    openUrl(asset?.url ?? release.htmlUrl);
  }
  await t9Platform().writeCacheFile(STORAGE_PATH, JSON.stringify({ tag: release.tag }));
}

export function installGithubReleaseNitroUpdates(): () => void {
  void checkGithubReleaseNitroUpdate().catch((error: unknown) => {
    console.error("GitHub release update check failed.", error);
  });
  const timer = setInterval(() => {
    void checkGithubReleaseNitroUpdate().catch(() => undefined);
  }, GITHUB_RELEASE_POLL_INTERVAL_MS);
  t9Platform().setAppStateListener((state) => {
    if (state === "active") void checkGithubReleaseNitroUpdate().catch(() => undefined);
  });
  return () => {
    clearInterval(timer);
    t9Platform().setAppStateListener(undefined);
  };
}
