import {
  DEFAULT_GITHUB_RELEASE_REPOSITORY,
  GITHUB_RELEASE_POLL_INTERVAL_MS,
  fetchLatestGithubRelease,
  isGithubReleaseNewer,
  resolveGithubReleaseRepository,
  type GithubReleaseInfo,
} from "@t9.io/shared/githubReleaseUpdate";
import { getMessages, msg } from "gt-react";

import { APP_VERSION } from "./branding";
import { isElectron } from "./env";
import { toastManager } from "./components/ui/toast";

const STORAGE_KEY = "t9io:github-release-reload";

function currentCommit(): string | null {
  const baked = import.meta.env.APP_COMMIT?.trim();
  return baked || null;
}

function repository(): string {
  return resolveGithubReleaseRepository(
    import.meta.env.T9IO_DESKTOP_UPDATE_REPOSITORY || DEFAULT_GITHUB_RELEASE_REPOSITORY,
  );
}

async function fetchRelease(): Promise<GithubReleaseInfo> {
  try {
    const response = await fetch("/v1/github-release", { headers: { Accept: "application/json" } });
    if (response.ok) {
      const body = (await response.json()) as {
        tag?: string;
        version?: string;
        commit?: string | null;
        htmlUrl?: string;
        publishedAt?: string | null;
        assets?: GithubReleaseInfo["assets"];
      };
      if (body.tag && body.version) {
        return {
          tag: body.tag,
          name: body.version,
          version: body.version,
          commit: body.commit ?? null,
          htmlUrl: body.htmlUrl ?? "",
          publishedAt: body.publishedAt ?? null,
          assets: body.assets ?? [],
        };
      }
    }
  } catch {
    // Fall through to the public GitHub API when this origin has no update proxy.
  }
  return fetchLatestGithubRelease(repository());
}

async function checkAndReload(): Promise<void> {
  if (import.meta.env.DEV || isElectron) return;
  const release = await fetchRelease();
  if (
    !isGithubReleaseNewer(release, {
      version: APP_VERSION,
      commit: currentCommit(),
    })
  ) {
    return;
  }
  if (sessionStorage.getItem(STORAGE_KEY) === release.tag) return;
  sessionStorage.setItem(STORAGE_KEY, release.tag);
  const m = await getMessages();
  toastManager.add({
    title: m(msg("Updating T9.io")),
    description: m(msg("A newer GitHub release is available. Reloading to install it.")),
  });
  window.setTimeout(() => {
    window.location.reload();
  }, 1200);
}

export function startGithubReleaseWebUpdates(): () => void {
  if (typeof window === "undefined" || import.meta.env.DEV || isElectron) {
    return () => undefined;
  }
  const run = () => {
    void checkAndReload().catch((error: unknown) => {
      console.error("GitHub release update check failed.", error);
    });
  };
  run();
  const timer = window.setInterval(run, GITHUB_RELEASE_POLL_INTERVAL_MS);
  const onFocus = () => run();
  window.addEventListener("focus", onFocus);
  return () => {
    window.clearInterval(timer);
    window.removeEventListener("focus", onFocus);
  };
}
