import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as NodeChildProcess from "node:child_process";
import * as NodeFs from "node:fs/promises";
import * as NodeOs from "node:os";
import * as NodePath from "node:path";
import { promisify } from "node:util";

import {
  DEFAULT_GITHUB_RELEASE_REPOSITORY,
  fetchLatestGithubRelease,
  isGithubReleaseNewer,
  resolveGithubReleaseRepository,
  selectGithubReleaseAsset,
  type GithubReleaseInfo,
} from "@t9.io/shared/githubReleaseUpdate";

import * as ServerConfig from "../config.ts";
import packageJson from "../../package.json" with { type: "json" };

const execFile = promisify(NodeChildProcess.execFile);
const POLL_MS = 15 * 60 * 1000;
const MARKER_NAME = ".t9io-github-release.json";

export class GithubReleaseUpdate extends Context.Service<
  GithubReleaseUpdate,
  {
    readonly start: Effect.Effect<void>;
    readonly latest: Effect.Effect<GithubReleaseInfo | null>;
  }
>()("t9/updates/GithubReleaseUpdate") {}

const repository = () =>
  resolveGithubReleaseRepository(
    process.env.T9IO_GITHUB_RELEASE_REPOSITORY?.trim() ||
      process.env.T9IO_DESKTOP_UPDATE_REPOSITORY?.trim() ||
      process.env.GITHUB_REPOSITORY?.trim() ||
      DEFAULT_GITHUB_RELEASE_REPOSITORY,
  );

const installedCommit = () =>
  process.env.T9IO_APP_COMMIT?.trim() || process.env.GITHUB_SHA?.trim() || null;

async function readMarker(staticDir: string): Promise<{ tag?: string; commit?: string } | null> {
  try {
    return JSON.parse(await NodeFs.readFile(NodePath.join(staticDir, MARKER_NAME), "utf8")) as {
      tag?: string;
      commit?: string;
    };
  } catch {
    return null;
  }
}

async function downloadToFile(url: string, destination: string): Promise<void> {
  const response = await fetch(url, {
    headers: { Accept: "application/octet-stream", "User-Agent": "t9io-updater" },
    redirect: "follow",
  });
  if (!response.ok) {
    throw new Error(`Could not download ${url} (${response.status}).`);
  }
  await NodeFs.writeFile(destination, Buffer.from(await response.arrayBuffer()));
}

async function applyWebRelease(staticDir: string, release: GithubReleaseInfo): Promise<void> {
  const asset = selectGithubReleaseAsset(release.assets, "web");
  if (!asset) return;
  const workDir = await NodeFs.mkdtemp(NodePath.join(NodeOs.tmpdir(), "t9io-web-update-"));
  const archivePath = NodePath.join(workDir, asset.name);
  const extractDir = NodePath.join(workDir, "dist");
  try {
    await downloadToFile(asset.url, archivePath);
    await NodeFs.mkdir(extractDir, { recursive: true });
    await execFile("tar", ["-xzf", archivePath, "-C", extractDir]);
    await NodeFs.access(NodePath.join(extractDir, "index.html"));
    const backupDir = `${staticDir}.previous`;
    await NodeFs.rm(backupDir, { recursive: true, force: true });
    try {
      await NodeFs.rename(staticDir, backupDir);
    } catch {
      await NodeFs.mkdir(staticDir, { recursive: true });
    }
    await NodeFs.cp(extractDir, staticDir, { recursive: true });
    await NodeFs.writeFile(
      NodePath.join(staticDir, MARKER_NAME),
      JSON.stringify({
        tag: release.tag,
        version: release.version,
        commit: release.commit,
        appliedAt: new Date().toISOString(),
      }),
    );
    await NodeFs.rm(backupDir, { recursive: true, force: true });
  } finally {
    await NodeFs.rm(workDir, { recursive: true, force: true });
  }
}

const make = Effect.gen(function* () {
  const config = yield* ServerConfig.ServerConfig;
  let latestRelease: GithubReleaseInfo | null = null;

  const checkAndApply = async () => {
    if (process.env.T9IO_DISABLE_AUTO_UPDATE === "1") return;
    const release = await fetchLatestGithubRelease(repository());
    latestRelease = release;
    const staticDir = config.staticDir;
    if (!staticDir) return;
    const marker = await readMarker(staticDir);
    if (marker?.tag === release.tag) return;
    const installed = {
      version: packageJson.version,
      commit: marker?.commit ?? installedCommit(),
    };
    const releaseIsNewer = isGithubReleaseNewer(release, installed);
    if (!releaseIsNewer && !marker?.tag && release.version === installed.version) {
      await NodeFs.writeFile(
        NodePath.join(staticDir, MARKER_NAME),
        JSON.stringify({ tag: release.tag, version: release.version, commit: release.commit }),
      );
      return;
    }
    if (
      !releaseIsNewer &&
      marker?.tag &&
      marker.tag !== release.tag &&
      release.version === installed.version
    ) {
      await applyWebRelease(staticDir, release);
      return;
    }
    if (!releaseIsNewer) return;
    await applyWebRelease(staticDir, release);
  };

  return {
    latest: Effect.sync(() => latestRelease),
    start: Effect.promise(async () => {
      const loop = async () => {
        try {
          await checkAndApply();
        } catch (error) {
          console.error("GitHub release update check failed.", error);
        }
      };
      await loop();
      setInterval(() => {
        void loop();
      }, POLL_MS).unref?.();
    }),
  };
});

export const layer = Layer.effect(GithubReleaseUpdate, make);

export const routeLayer = Layer.unwrap(
  Effect.gen(function* () {
    const updates = yield* GithubReleaseUpdate;
    return HttpRouter.add(
      "GET",
      "/v1/github-release",
      Effect.gen(function* () {
        const cached = yield* updates.latest;
        try {
          const release =
            cached ?? (yield* Effect.promise(() => fetchLatestGithubRelease(repository())));
          return HttpServerResponse.jsonUnsafe({
            repository: repository(),
            tag: release.tag,
            version: release.version,
            commit: release.commit,
            htmlUrl: release.htmlUrl,
            publishedAt: release.publishedAt,
            assets: release.assets,
          });
        } catch (error) {
          return HttpServerResponse.jsonUnsafe(
            { error: error instanceof Error ? error.message : "github_release_unavailable" },
            { status: 502 },
          );
        }
      }),
    );
  }),
);
