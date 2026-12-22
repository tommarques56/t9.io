import {
  CloudWorkspaceError,
  CommandId,
  ProjectId,
  type CloudWorkspaceBrowseInput,
  type CloudWorkspaceCreateInput,
  type CloudWorkspaceImportFileInput,
  type CloudWorkspaceOpenInput,
} from "@t9.io/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as SecureRandom from "effect/crypto/SecureRandom";

import * as AccountSession from "../account/AccountSession.ts";
import * as ServerConfig from "../config.ts";
import * as ProjectService from "../project/ProjectService.ts";
import * as WorkspaceFileSystem from "../workspace/WorkspaceFileSystem.ts";
import { cloudWorkspacesRoot, isCloudWorkspacePath } from "./CloudWorkspacePaths.ts";

export class CloudWorkspace extends Context.Service<
  CloudWorkspace,
  {
    readonly describe: Effect.Effect<
      { readonly root: string; readonly accountId: string },
      CloudWorkspaceError
    >;
    readonly list: Effect.Effect<
      {
        readonly root: string;
        readonly entries: ReadonlyArray<{ readonly name: string; readonly fullPath: string }>;
      },
      CloudWorkspaceError
    >;
    readonly browse: (input: CloudWorkspaceBrowseInput) => Effect.Effect<
      {
        readonly root: string;
        readonly parentPath: string;
        readonly entries: ReadonlyArray<{ readonly name: string; readonly fullPath: string }>;
      },
      CloudWorkspaceError
    >;
    readonly create: (input: CloudWorkspaceCreateInput) => Effect.Effect<
      {
        readonly projectId: ProjectId;
        readonly workspaceRoot: string;
        readonly commitError?: string;
      },
      CloudWorkspaceError
    >;
    readonly open: (input: CloudWorkspaceOpenInput) => Effect.Effect<
      {
        readonly projectId: ProjectId;
        readonly workspaceRoot: string;
      },
      CloudWorkspaceError
    >;
    readonly importFile: (
      input: CloudWorkspaceImportFileInput,
    ) => Effect.Effect<{ readonly relativePath: string }, CloudWorkspaceError>;
  }
>()("t9/cloud/CloudWorkspace") {}

const fail = (
  failure: CloudWorkspaceError["failure"],
  message: string,
  path?: string,
  cause?: unknown,
) =>
  new CloudWorkspaceError({
    failure,
    message,
    ...(path === undefined ? {} : { path }),
    ...(cause === undefined ? {} : { cause }),
  });

const make = Effect.gen(function* () {
  const config = yield* ServerConfig.ServerConfig;
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const projects = yield* ProjectService.ProjectService;
  const workspaceFileSystem = yield* WorkspaceFileSystem.WorkspaceFileSystem;
  const random = yield* SecureRandom.SecureRandom;
  const accounts = yield* AccountSession.AccountSession;
  const requireCloudAccount = accounts.requireAccount.pipe(
    Effect.mapError((cause) => fail("create_failed", cause.message, undefined, cause)),
  );

  const accountRoot = Effect.gen(function* () {
    const account = yield* requireCloudAccount;
    const root = cloudWorkspacesRoot(path, config.baseDir, account.accountId);
    yield* fileSystem
      .makeDirectory(root, { recursive: true })
      .pipe(
        Effect.mapError((cause) =>
          fail("create_failed", "Failed to create the cloud workspace root.", root, cause),
        ),
      );
    return { accountId: account.accountId, root };
  });

  const resolveInsideRoot = (candidate: string, root: string) => {
    const resolved = path.resolve(candidate);
    return isCloudWorkspacePath(path, resolved, root) ? resolved : undefined;
  };

  const listDirectory = Effect.fn("CloudWorkspace.listDirectory")(function* (directory: string) {
    const names = yield* fileSystem
      .readDirectory(directory)
      .pipe(
        Effect.mapError((cause) =>
          fail("not_found", `Failed to list '${directory}'.`, directory, cause),
        ),
      );
    const entries = [];
    for (const name of names) {
      if (name.startsWith(".")) continue;
      const fullPath = path.join(directory, name);
      const stat = yield* fileSystem.stat(fullPath).pipe(Effect.option);
      if (Option.isSome(stat) && stat.value.type === "Directory") {
        entries.push({ name, fullPath });
      }
    }
    entries.sort((left, right) => left.name.localeCompare(right.name));
    return entries;
  });

  const describe = accountRoot;

  const list = Effect.gen(function* () {
    const { root } = yield* accountRoot;
    return { root, entries: yield* listDirectory(root) };
  });

  const browse: CloudWorkspace["Service"]["browse"] = Effect.fn("CloudWorkspace.browse")(
    function* (input) {
      const { root } = yield* accountRoot;
      const requested = input.partialPath?.trim() ? path.resolve(root, input.partialPath) : root;
      const directory = resolveInsideRoot(requested, root);
      if (directory === undefined) {
        return yield* fail(
          "outside_root",
          "That folder is outside the cloud workspace.",
          requested,
        );
      }
      const exists = yield* fileSystem.exists(directory).pipe(Effect.orElseSucceed(() => false));
      if (!exists) {
        return yield* fail("not_found", `Cloud folder '${directory}' was not found.`, directory);
      }
      return {
        root,
        parentPath: directory,
        entries: yield* listDirectory(directory),
      };
    },
  );

  const create: CloudWorkspace["Service"]["create"] = Effect.fn("CloudWorkspace.create")(
    function* (input) {
      const { root } = yield* accountRoot;
      const folderName =
        input.name
          .trim()
          .replace(/[^a-zA-Z0-9._-]+/gu, "-")
          .replace(/^-|-$/gu, "") || "project";
      const workspaceRoot = path.join(root, folderName);
      yield* fileSystem
        .makeDirectory(workspaceRoot, { recursive: true })
        .pipe(
          Effect.mapError((cause) =>
            fail("create_failed", `Failed to create '${workspaceRoot}'.`, workspaceRoot, cause),
          ),
        );
      const id = yield* random
        .uuidV4()
        .pipe(
          Effect.mapError((cause) =>
            fail("create_failed", "Failed to allocate a project id.", undefined, cause),
          ),
        );
      const project = yield* projects
        .create({
          commandId: CommandId.make(`cloud-project:${id}`),
          projectId: ProjectId.make(id),
          title: input.name,
          workspaceRoot,
          storage: "cloud",
          createWorkspaceRootIfMissing: true,
        })
        .pipe(
          Effect.mapError((cause) => fail("create_failed", cause.message, workspaceRoot, cause)),
        );
      return { projectId: project.id, workspaceRoot: project.workspaceRoot };
    },
  );

  const open: CloudWorkspace["Service"]["open"] = Effect.fn("CloudWorkspace.open")(
    function* (input) {
      const { root } = yield* accountRoot;
      const workspaceRoot = resolveInsideRoot(input.workspaceRoot, root);
      if (workspaceRoot === undefined) {
        return yield* fail(
          "outside_root",
          "That folder is outside the cloud workspace.",
          input.workspaceRoot,
        );
      }
      const stat = yield* fileSystem
        .stat(workspaceRoot)
        .pipe(
          Effect.mapError((cause) =>
            fail(
              "not_found",
              `Cloud folder '${workspaceRoot}' was not found.`,
              workspaceRoot,
              cause,
            ),
          ),
        );
      if (stat.type !== "Directory") {
        return yield* fail("not_directory", `'${workspaceRoot}' is not a folder.`, workspaceRoot);
      }
      const existing = yield* projects
        .getByWorkspaceRoot(workspaceRoot)
        .pipe(
          Effect.mapError((cause) =>
            fail("create_failed", "Failed to read the cloud project.", workspaceRoot, cause),
          ),
        );
      if (Option.isSome(existing)) {
        return { projectId: existing.value.id, workspaceRoot };
      }
      const id = yield* random
        .uuidV4()
        .pipe(
          Effect.mapError((cause) =>
            fail("create_failed", "Failed to allocate a project id.", workspaceRoot, cause),
          ),
        );
      const created = yield* projects
        .create({
          commandId: CommandId.make(`cloud-project:${id}`),
          projectId: ProjectId.make(id),
          title: input.title?.trim() || path.basename(workspaceRoot),
          workspaceRoot,
          storage: "cloud",
        })
        .pipe(
          Effect.mapError((cause) =>
            fail("create_failed", "Failed to open the cloud project.", workspaceRoot, cause),
          ),
        );
      return { projectId: created.id, workspaceRoot };
    },
  );

  const importFile: CloudWorkspace["Service"]["importFile"] = Effect.fn(
    "CloudWorkspace.importFile",
  )(function* (input) {
    const { root } = yield* accountRoot;
    const project = yield* projects
      .getById(input.projectId)
      .pipe(
        Effect.mapError((cause) =>
          fail("not_found", "The cloud project was not found.", undefined, cause),
        ),
      );
    if (Option.isNone(project) || (project.value.storage ?? "local") !== "cloud") {
      return yield* fail("not_cloud_project", "Files can only be imported into a cloud project.");
    }
    if (!isCloudWorkspacePath(path, project.value.workspaceRoot, root)) {
      return yield* fail(
        "outside_root",
        "That project is outside the cloud workspace.",
        project.value.workspaceRoot,
      );
    }
    const contents =
      input.encoding === "base64"
        ? Buffer.from(input.contents, "base64").toString("utf8")
        : input.contents;
    return yield* workspaceFileSystem
      .writeFile({
        cwd: project.value.workspaceRoot,
        relativePath: input.relativePath,
        contents,
      })
      .pipe(
        Effect.mapError((cause) =>
          fail(
            "import_failed",
            `Failed to import '${input.relativePath}'.`,
            input.relativePath,
            cause,
          ),
        ),
      );
  });

  return CloudWorkspace.of({
    describe,
    list,
    browse,
    create,
    open,
    importFile,
  });
});

export const layer = Layer.effect(CloudWorkspace, make);
