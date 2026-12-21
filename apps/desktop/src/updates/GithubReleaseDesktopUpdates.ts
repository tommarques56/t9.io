import {
  DEFAULT_GITHUB_RELEASE_REPOSITORY,
  GITHUB_RELEASE_POLL_INTERVAL_MS,
  desktopGithubReleasePlatform,
  fetchLatestGithubRelease,
  isGithubReleaseNewer,
  resolveGithubReleaseRepository,
  selectGithubReleaseAsset,
} from "@t9.io/shared/githubReleaseUpdate";
import * as Effect from "effect/Effect";
import * as NodeChildProcess from "node:child_process";
import * as NodeFs from "node:fs/promises";
import * as NodeOs from "node:os";
import * as NodePath from "node:path";
import { promisify } from "node:util";

import * as DesktopEnvironment from "../app/DesktopEnvironment.ts";
import * as DesktopObservability from "../app/DesktopObservability.ts";
import * as ElectronApp from "../electron/ElectronApp.ts";

const execFile = promisify(NodeChildProcess.execFile);
const { logInfo, logError } = DesktopObservability.makeComponentLogger("desktop-github-release");

const repository = () =>
  resolveGithubReleaseRepository(
    process.env.T9IO_GITHUB_RELEASE_REPOSITORY?.trim() ||
      process.env.T9IO_DESKTOP_UPDATE_REPOSITORY?.trim() ||
      process.env.GITHUB_REPOSITORY?.trim() ||
      DEFAULT_GITHUB_RELEASE_REPOSITORY,
  );

declare const __T9IO_APP_COMMIT__: string | undefined;

const installedCommit = () => {
  const baked = typeof __T9IO_APP_COMMIT__ === "string" ? __T9IO_APP_COMMIT__.trim() : "";
  return baked || process.env.T9IO_APP_COMMIT?.trim() || process.env.GITHUB_SHA?.trim() || null;
};

async function downloadToFile(url: string, destination: string): Promise<void> {
  const response = await fetch(url, {
    headers: { Accept: "application/octet-stream", "User-Agent": "t9io-updater" },
    redirect: "follow",
  });
  if (!response.ok) throw new Error(`Could not download ${url} (${response.status}).`);
  await NodeFs.writeFile(destination, Buffer.from(await response.arrayBuffer()));
}

async function installMacDmg(dmgPath: string): Promise<void> {
  const mountPoint = await NodeFs.mkdtemp(NodePath.join(NodeOs.tmpdir(), "t9io-dmg-"));
  try {
    await execFile("hdiutil", ["attach", dmgPath, "-nobrowse", "-mountpoint", mountPoint]);
    const entries = await NodeFs.readdir(mountPoint);
    const appName = entries.find((entry) => entry.endsWith(".app"));
    if (!appName) throw new Error("The GitHub DMG does not contain an app bundle.");
    const sourceApp = NodePath.join(mountPoint, appName);
    const currentApp = NodePath.resolve(process.execPath, "..", "..", "..");
    const destinationApp = currentApp.endsWith(".app")
      ? currentApp
      : NodePath.join("/Applications", appName);
    await execFile("ditto", [sourceApp, destinationApp]);
  } finally {
    await execFile("hdiutil", ["detach", mountPoint, "-quiet"]).catch(() => undefined);
    await NodeFs.rm(mountPoint, { recursive: true, force: true });
  }
}

async function installDownloadedAsset(
  platform: NodeJS.Platform,
  filePath: string,
): Promise<"relaunch" | "opened"> {
  if (platform === "darwin") {
    await installMacDmg(filePath);
    return "relaunch";
  }
  if (platform === "win32") {
    NodeChildProcess.spawn(filePath, [], { detached: true, stdio: "ignore" }).unref();
    return "opened";
  }
  try {
    await execFile("pkexec", ["dpkg", "-i", filePath]);
    return "relaunch";
  } catch {
    await execFile("xdg-open", [filePath]);
    return "opened";
  }
}

export const listen: Effect.Effect<
  void,
  never,
  DesktopEnvironment.DesktopEnvironment | ElectronApp.ElectronApp
> = Effect.gen(function* () {
  const environment = yield* DesktopEnvironment.DesktopEnvironment;
  const electronApp = yield* ElectronApp.ElectronApp;
  if (!environment.isPackaged || environment.isDevelopment) return;
  if (process.env.T9IO_DISABLE_AUTO_UPDATE === "1") return;

  const check = async () => {
    const platform = desktopGithubReleasePlatform(environment.platform, environment.processArch);
    if (!platform) return;
    const release = await fetchLatestGithubRelease(repository());
    if (
      !isGithubReleaseNewer(release, {
        version: environment.appVersion,
        commit: installedCommit(),
      })
    ) {
      return;
    }
    const asset = selectGithubReleaseAsset(release.assets, platform);
    if (!asset) return;
    await Effect.runPromise(
      logInfo("downloading GitHub release update", {
        tag: release.tag,
        asset: asset.name,
      }),
    );
    const workDir = await NodeFs.mkdtemp(NodePath.join(NodeOs.tmpdir(), "t9io-desktop-update-"));
    const filePath = NodePath.join(workDir, asset.name);
    await downloadToFile(asset.url, filePath);
    const outcome = await installDownloadedAsset(environment.platform, filePath);
    if (outcome === "relaunch") {
      await Effect.runPromise(electronApp.relaunch({}));
      await Effect.runPromise(electronApp.quit);
    }
  };

  const run = () => {
    void check().catch((error: unknown) => {
      void Effect.runPromise(
        logError("GitHub release update failed", {
          cause: error instanceof Error ? error.message : String(error),
        }),
      );
    });
  };

  yield* Effect.sync(() => {
    setTimeout(run, 15_000);
    setInterval(run, GITHUB_RELEASE_POLL_INTERVAL_MS);
  });
});
