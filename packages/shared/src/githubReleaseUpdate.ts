import { compareSemverVersions, parseSemver } from "./semver.ts";

export const DEFAULT_GITHUB_RELEASE_REPOSITORY = "tommarques56/t9.io";
export const GITHUB_RELEASE_POLL_INTERVAL_MS = 15 * 60 * 1000;

const REPOSITORY_SEGMENT = /^[A-Za-z0-9._-]+$/u;
const RELEASE_TAG_COMMIT = /^t9io-([0-9a-f]{7,40})$/iu;
const TITLE_VERSION = /T9\.io\s+(\d+\.\d+\.\d+(?:-[^\s)]+)?)/iu;
const ASSET_VERSION = /(?:T9-Code|T9io)-(\d+\.\d+\.\d+(?:-[^-]+)?)-/iu;

export type GithubReleasePlatform =
  | "darwin-arm64"
  | "darwin-x64"
  | "win32-x64"
  | "linux-x64"
  | "linux-arm64"
  | "android"
  | "ios"
  | "web";

export interface GithubReleaseAsset {
  readonly name: string;
  readonly url: string;
  readonly size: number;
}

export interface GithubReleaseInfo {
  readonly tag: string;
  readonly name: string;
  readonly version: string;
  readonly commit: string | null;
  readonly htmlUrl: string;
  readonly publishedAt: string | null;
  readonly assets: ReadonlyArray<GithubReleaseAsset>;
}

export interface InstalledReleaseIdentity {
  readonly version: string;
  readonly commit?: string | null;
}

export function resolveGithubReleaseRepository(value: string | undefined): string {
  const configured = value?.trim() ?? "";
  const [owner, name, ...extra] = configured.split("/");
  if (
    owner &&
    name &&
    extra.length === 0 &&
    owner !== "." &&
    owner !== ".." &&
    name !== "." &&
    name !== ".." &&
    REPOSITORY_SEGMENT.test(owner) &&
    REPOSITORY_SEGMENT.test(name)
  ) {
    return `${owner}/${name}`;
  }
  return DEFAULT_GITHUB_RELEASE_REPOSITORY;
}

export function githubLatestReleaseApiUrl(repository: string | undefined): string {
  return `https://api.github.com/repos/${resolveGithubReleaseRepository(repository)}/releases/latest`;
}

export function githubReleasePageUrl(repository: string | undefined, tag?: string): string {
  const repo = resolveGithubReleaseRepository(repository);
  return tag
    ? `https://github.com/${repo}/releases/tag/${encodeURIComponent(tag)}`
    : `https://github.com/${repo}/releases`;
}

export function parseGithubReleaseCommit(tag: string): string | null {
  const match = RELEASE_TAG_COMMIT.exec(tag.trim());
  return match?.[1]?.toLowerCase() ?? null;
}

export function parseGithubReleaseVersion(input: {
  readonly name?: string | null;
  readonly tag?: string | null;
  readonly assets?: ReadonlyArray<{ readonly name: string }>;
}): string | null {
  const fromTitle = TITLE_VERSION.exec(input.name ?? "")?.[1];
  if (fromTitle && parseSemver(fromTitle)) return fromTitle;
  for (const asset of input.assets ?? []) {
    const fromAsset = ASSET_VERSION.exec(asset.name)?.[1];
    if (fromAsset && parseSemver(fromAsset)) return fromAsset;
  }
  const tag = input.tag?.trim() ?? "";
  if (tag.startsWith("v") && parseSemver(tag)) return tag.slice(1);
  return parseSemver(tag) ? tag : null;
}

function commitsMatch(left: string | null | undefined, right: string | null | undefined): boolean {
  const a = left?.trim().toLowerCase() ?? "";
  const b = right?.trim().toLowerCase() ?? "";
  if (!a || !b) return false;
  return a.startsWith(b) || b.startsWith(a);
}

export function isGithubReleaseNewer(
  release: Pick<GithubReleaseInfo, "version" | "commit">,
  installed: InstalledReleaseIdentity,
): boolean {
  const installedVersion = installed.version.trim();
  if (!installedVersion || !release.version) return false;
  const compared = compareSemverVersions(release.version, installedVersion);
  if (compared > 0) return true;
  if (compared < 0) return false;
  if (!release.commit || !installed.commit) return false;
  return !commitsMatch(release.commit, installed.commit);
}

export function selectGithubReleaseAsset(
  assets: ReadonlyArray<GithubReleaseAsset>,
  platform: GithubReleasePlatform,
): GithubReleaseAsset | null {
  const named = (predicate: (name: string) => boolean) =>
    assets.find((asset) => predicate(asset.name.toLowerCase())) ?? null;

  switch (platform) {
    case "darwin-arm64":
      return (
        named((name) => name.endsWith(".dmg") && name.includes("arm64")) ??
        named((name) => name.endsWith(".dmg") && !name.includes("x64"))
      );
    case "darwin-x64":
      return (
        named(
          (name) => name.endsWith(".dmg") && (name.includes("x64") || name.includes("amd64")),
        ) ?? named((name) => name.endsWith(".dmg"))
      );
    case "win32-x64":
      return named((name) => name.endsWith(".exe"));
    case "linux-x64":
    case "linux-arm64":
      return (
        named(
          (name) =>
            name.endsWith(".deb") && (platform === "linux-arm64" ? name.includes("arm64") : true),
        ) ?? named((name) => name.endsWith(".deb"))
      );
    case "android":
      return named((name) => name.endsWith(".apk"));
    case "ios":
      return (
        named((name) => name.endsWith(".ipa")) ??
        named((name) => name.includes("ios") && name.endsWith(".zip"))
      );
    case "web":
      return named((name) => name.endsWith("-web.tar.gz") || name.endsWith("web.tar.gz"));
  }
}

export function desktopGithubReleasePlatform(
  platform: string,
  arch: string,
): GithubReleasePlatform | null {
  if (platform === "darwin") return arch === "arm64" ? "darwin-arm64" : "darwin-x64";
  if (platform === "win32") return "win32-x64";
  if (platform === "linux") return arch === "arm64" ? "linux-arm64" : "linux-x64";
  return null;
}

interface GithubReleaseApiAsset {
  readonly name?: unknown;
  readonly browser_download_url?: unknown;
  readonly size?: unknown;
}

interface GithubReleaseApiPayload {
  readonly tag_name?: unknown;
  readonly name?: unknown;
  readonly html_url?: unknown;
  readonly published_at?: unknown;
  readonly assets?: unknown;
}

export function parseGithubReleasePayload(payload: unknown): GithubReleaseInfo | null {
  if (typeof payload !== "object" || payload === null) return null;
  const body = payload as GithubReleaseApiPayload;
  const tag = typeof body.tag_name === "string" ? body.tag_name.trim() : "";
  if (!tag) return null;
  const assets = Array.isArray(body.assets)
    ? body.assets.flatMap((entry) => {
        const asset = entry as GithubReleaseApiAsset;
        if (typeof asset.name !== "string" || typeof asset.browser_download_url !== "string") {
          return [];
        }
        return [
          {
            name: asset.name,
            url: asset.browser_download_url,
            size: typeof asset.size === "number" ? asset.size : 0,
          },
        ];
      })
    : [];
  const name = typeof body.name === "string" ? body.name : tag;
  const version = parseGithubReleaseVersion({ name, tag, assets });
  if (!version) return null;
  return {
    tag,
    name,
    version,
    commit: parseGithubReleaseCommit(tag),
    htmlUrl:
      typeof body.html_url === "string" ? body.html_url : githubReleasePageUrl(undefined, tag),
    publishedAt: typeof body.published_at === "string" ? body.published_at : null,
    assets,
  };
}

export async function fetchLatestGithubRelease(
  repository: string | undefined = DEFAULT_GITHUB_RELEASE_REPOSITORY,
  fetchImpl: typeof fetch = fetch,
): Promise<GithubReleaseInfo> {
  const response = await fetchImpl(githubLatestReleaseApiUrl(repository), {
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": "t9io-updater",
    },
  });
  if (!response.ok) {
    throw new Error(`GitHub release check failed (${response.status}).`);
  }
  const parsed = parseGithubReleasePayload(await response.json());
  if (!parsed) {
    throw new Error("GitHub latest release is missing a version.");
  }
  return parsed;
}
