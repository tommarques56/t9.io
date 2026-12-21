import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Path from "effect/Path";

import { cloudWorkspacesRoot, isCloudWorkspacePath } from "./CloudWorkspacePaths.ts";

it.layer(NodeServices.layer)("CloudWorkspacePaths", (it) => {
  it.effect("keeps cloud folders inside the account root", () =>
    Effect.gen(function* () {
      const path = yield* Path.Path;
      const root = cloudWorkspacesRoot(path, "/home/t9");
      assert.isTrue(isCloudWorkspacePath(path, path.join(root, "demo"), root));
      assert.isFalse(isCloudWorkspacePath(path, "/tmp/demo", root));
      assert.isFalse(
        isCloudWorkspacePath(path, path.join(path.dirname(root), "other", "demo"), root),
      );
    }),
  );
});
