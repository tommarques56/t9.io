import { describe, expect, it } from "vite-plus/test";

import {
  DEFAULT_GITHUB_RELEASE_REPOSITORY,
  desktopGithubReleasePlatform,
  isGithubReleaseNewer,
  parseGithubReleaseCommit,
  parseGithubReleasePayload,
  parseGithubReleaseVersion,
  resolveGithubReleaseRepository,
  selectGithubReleaseAsset,
} from "./githubReleaseUpdate.ts";

const assets = [
  { name: "T9-Code-0.1.18-arm64.dmg", url: "https://example.test/mac.dmg", size: 1 },
  { name: "T9-Code-0.1.18-x64.exe", url: "https://example.test/win.exe", size: 1 },
  { name: "T9-Code-0.1.18-amd64.deb", url: "https://example.test/linux.deb", size: 1 },
  { name: "T9io-0.1.18-android.apk", url: "https://example.test/android.apk", size: 1 },
  { name: "T9io-0.1.18-ios.ipa", url: "https://example.test/ios.ipa", size: 1 },
  { name: "T9io-0.1.18-web.tar.gz", url: "https://example.test/web.tar.gz", size: 1 },
];

describe("githubReleaseUpdate", () => {
  it("defaults to the published T9.io repository", () => {
    expect(resolveGithubReleaseRepository(undefined)).toBe(DEFAULT_GITHUB_RELEASE_REPOSITORY);
    expect(resolveGithubReleaseRepository("acme/app")).toBe("acme/app");
    expect(resolveGithubReleaseRepository("not a repo")).toBe(DEFAULT_GITHUB_RELEASE_REPOSITORY);
  });

  it("reads version and commit from the independent T9.io release format", () => {
    expect(parseGithubReleaseCommit("t9io-6c75d3161d51")).toBe("6c75d3161d51");
    expect(
      parseGithubReleaseVersion({
        name: "T9.io 0.1.17 (6c75d3161d51)",
        tag: "t9io-6c75d3161d51",
        assets: [{ name: "T9io-0.1.17-web.tar.gz" }],
      }),
    ).toBe("0.1.17");
  });

  it("treats a newer version or a new commit of the same version as an update", () => {
    expect(
      isGithubReleaseNewer(
        { version: "0.1.18", commit: "aaaaaaaaaaaa" },
        { version: "0.1.17", commit: "bbbbbbbbbbbb" },
      ),
    ).toBe(true);
    expect(
      isGithubReleaseNewer(
        { version: "0.1.17", commit: "aaaaaaaaaaaa" },
        { version: "0.1.17", commit: "bbbbbbbbbbbb" },
      ),
    ).toBe(true);
    expect(
      isGithubReleaseNewer(
        { version: "0.1.17", commit: "6c75d3161d51" },
        { version: "0.1.17", commit: "6c75d3161d51ffff" },
      ),
    ).toBe(false);
    expect(
      isGithubReleaseNewer({ version: "0.1.17", commit: "aaaaaaaaaaaa" }, { version: "0.1.17" }),
    ).toBe(false);
  });

  it("selects the platform asset from a GitHub release", () => {
    expect(selectGithubReleaseAsset(assets, "darwin-arm64")?.name).toBe("T9-Code-0.1.18-arm64.dmg");
    expect(selectGithubReleaseAsset(assets, "win32-x64")?.name).toBe("T9-Code-0.1.18-x64.exe");
    expect(selectGithubReleaseAsset(assets, "linux-x64")?.name).toBe("T9-Code-0.1.18-amd64.deb");
    expect(selectGithubReleaseAsset(assets, "android")?.name).toBe("T9io-0.1.18-android.apk");
    expect(selectGithubReleaseAsset(assets, "ios")?.name).toBe("T9io-0.1.18-ios.ipa");
    expect(selectGithubReleaseAsset(assets, "web")?.name).toBe("T9io-0.1.18-web.tar.gz");
    expect(desktopGithubReleasePlatform("darwin", "arm64")).toBe("darwin-arm64");
  });

  it("parses the GitHub latest-release payload", () => {
    const parsed = parseGithubReleasePayload({
      tag_name: "t9io-abcdef123456",
      name: "T9.io 0.1.18 (abcdef123456)",
      html_url: "https://github.com/tommarques56/t9.io/releases/tag/t9io-abcdef123456",
      published_at: "2026-12-21T00:00:00Z",
      assets: assets.map((asset) => ({
        name: asset.name,
        browser_download_url: asset.url,
        size: asset.size,
      })),
    });
    expect(parsed?.version).toBe("0.1.18");
    expect(parsed?.commit).toBe("abcdef123456");
    expect(parsed?.assets).toHaveLength(6);
  });
});
