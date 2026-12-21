import { describe, expect, it } from "vite-plus/test";

import { DEFAULT_NEW_PROJECT_WIZARD } from "./newProjectWizard.ts";
import { homeProjects, planNewProjectCreate, projectVisibleOnHome } from "./homeProjects.ts";

describe("homeProjects", () => {
  it("hides cloud projects from guests and plans local creates", () => {
    expect(projectVisibleOnHome({ storage: "cloud" }, false)).toBe(false);
    expect(projectVisibleOnHome({ storage: "local" }, false)).toBe(true);
    expect(
      homeProjects(
        [
          { storage: "local", archivedAt: null },
          { storage: "dropbox", archivedAt: null },
        ] as never,
        false,
      ),
    ).toHaveLength(1);
    expect(
      planNewProjectCreate({
        ...DEFAULT_NEW_PROJECT_WIZARD,
        environmentId: "env-1",
        newFolderName: "demo",
      }),
    ).toEqual({ kind: "local-new", environmentId: "env-1", name: "demo" });
    expect(
      planNewProjectCreate({
        ...DEFAULT_NEW_PROJECT_WIZARD,
        where: "dropbox",
        newFolderName: "notes",
      }),
    ).toEqual({
      kind: "drive-new",
      provider: "dropbox",
      name: "notes",
      parentFolderId: "root",
    });
  });
});
