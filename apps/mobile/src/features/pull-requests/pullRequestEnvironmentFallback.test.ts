import { describe, expect, it } from "vite-plus/test";
import type { EnvironmentProject } from "@t9.io/client-runtime/state/models";
import type { EnvironmentConnectionPhase } from "@t9.io/client-runtime/connection";
import { EnvironmentId } from "@t9.io/contracts";
import { pullRequestFallbackEnvironment } from "./pullRequestEnvironmentFallback";

const project = (environmentId: string, id: string, canonicalKey: string) =>
  ({
    environmentId,
    id,
    repositoryIdentity: { canonicalKey },
  }) as unknown as EnvironmentProject;

const projects = [
  project("laptop", "t9", "github.com/pingdotgg/t9io"),
  project("desktop", "other", "github.com/pingdotgg/other"),
  project("server", "t9-copy", "github.com/pingdotgg/t9io"),
];
const target = {
  environmentId: "laptop",
  projectId: "t9",
  repository: "pingdotgg/t9io",
  host: "github.com",
};
const environment = (
  environmentId: string,
  connectionState: EnvironmentConnectionPhase = "connected",
  isEnabled = true,
) => ({ environmentId: EnvironmentId.make(environmentId), connectionState, isEnabled });

describe("pullRequestFallbackEnvironment", () => {
  it("moves to a connected copy of the repository when the original is down", () => {
    expect(
      pullRequestFallbackEnvironment(target, projects, [
        environment("desktop"),
        environment("server"),
      ]),
    ).toEqual({ environmentId: "server", projectId: "t9-copy" });
  });

  it("stays put while the original is connected or nothing else holds the repository", () => {
    expect(
      pullRequestFallbackEnvironment(target, projects, [
        environment("laptop"),
        environment("server"),
      ]),
    ).toBe(null);
    expect(pullRequestFallbackEnvironment(target, projects, [environment("desktop")])).toBe(null);
  });
});
