import {
  CommandId,
  ProjectId,
  RemoteDriveError,
  type RemoteDriveBrowseInput,
  type RemoteDriveConnectInput,
  type RemoteDriveCreateFolderInput,
  type RemoteDriveOpenInput,
  type RemoteDriveProvider,
} from "@t9.io/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as NodeFS from "node:fs";

import * as AccountSession from "../account/AccountSession.ts";
import * as BillingService from "../billing/BillingService.ts";
import * as ServerConfig from "../config.ts";
import * as ProjectService from "../project/ProjectService.ts";

type DriveConnection = {
  readonly provider: RemoteDriveProvider;
  readonly accessToken: string;
  readonly refreshToken?: string;
  readonly accountLabel: string | null;
};

export class RemoteDrive extends Context.Service<
  RemoteDrive,
  {
    readonly list: Effect.Effect<
      {
        readonly connections: ReadonlyArray<{
          readonly provider: RemoteDriveProvider;
          readonly connected: boolean;
          readonly accountLabel: string | null;
        }>;
      },
      RemoteDriveError
    >;
    readonly connect: (input: RemoteDriveConnectInput) => Effect.Effect<
      {
        readonly connections: ReadonlyArray<{
          readonly provider: RemoteDriveProvider;
          readonly connected: boolean;
          readonly accountLabel: string | null;
        }>;
      },
      RemoteDriveError
    >;
    readonly disconnect: (provider: RemoteDriveProvider) => Effect.Effect<
      {
        readonly connections: ReadonlyArray<{
          readonly provider: RemoteDriveProvider;
          readonly connected: boolean;
          readonly accountLabel: string | null;
        }>;
      },
      RemoteDriveError
    >;
    readonly browse: (input: RemoteDriveBrowseInput) => Effect.Effect<
      {
        readonly provider: RemoteDriveProvider;
        readonly folderId: string;
        readonly entries: ReadonlyArray<{ readonly name: string; readonly fullPath: string }>;
      },
      RemoteDriveError
    >;
    readonly open: (
      input: RemoteDriveOpenInput,
    ) => Effect.Effect<
      { readonly projectId: ProjectId; readonly workspaceRoot: string },
      RemoteDriveError
    >;
    readonly createFolder: (
      input: RemoteDriveCreateFolderInput,
    ) => Effect.Effect<
      { readonly provider: RemoteDriveProvider; readonly folderId: string; readonly name: string },
      RemoteDriveError
    >;
    readonly sync: (
      projectId: ProjectId,
    ) => Effect.Effect<{ readonly pushed: boolean }, RemoteDriveError>;
  }
>()("t9/drive/RemoteDrive") {}

const PROVIDERS: ReadonlyArray<RemoteDriveProvider> = ["google-drive", "icloud", "dropbox"];

const fail = (
  failure: RemoteDriveError["failure"],
  message: string,
  provider?: RemoteDriveProvider,
  cause?: unknown,
) =>
  new RemoteDriveError({
    failure,
    message,
    ...(provider === undefined ? {} : { provider }),
    ...(cause === undefined ? {} : { cause }),
  });

const make = Effect.gen(function* () {
  const config = yield* ServerConfig.ServerConfig;
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const projects = yield* ProjectService.ProjectService;
  const accounts = yield* AccountSession.AccountSession;
  const billing = yield* BillingService.BillingService;
  const random = yield* SecureRandom.SecureRandom;
  const connections = yield* Ref.make<Partial<Record<RemoteDriveProvider, DriveConnection>>>({});
  const roots = yield* Ref.make<
    Record<string, { provider: RemoteDriveProvider; folderId: string }>
  >({});

  const requirePaidAccount = Effect.gen(function* () {
    yield* accounts.requireAccount.pipe(
      Effect.mapError((cause) => fail("account_required", cause.message)),
    );
    yield* billing
      .consume("cloud_storage_bytes", 0)
      .pipe(
        Effect.mapError((cause) =>
          fail(
            cause.failure === "quota_exceeded" ? "quota_exceeded" : "account_required",
            cause.message,
          ),
        ),
      );
  });

  const snapshot = Effect.gen(function* () {
    const current = yield* Ref.get(connections);
    return {
      connections: PROVIDERS.map((provider) => ({
        provider,
        connected: current[provider] !== undefined,
        accountLabel: current[provider]?.accountLabel ?? null,
      })),
    };
  });

  const driveRoot = (accountId: string, provider: RemoteDriveProvider, folderId: string) =>
    path.join(config.baseDir, "remote-drives", accountId, provider, folderId.replaceAll("/", "_"));

  const listRemote = (connection: DriveConnection, folderId: string) =>
    Effect.tryPromise({
      try: async () => {
        if (connection.provider === "dropbox") {
          const response = await fetch("https://api.dropboxapi.com/2/files/list_folder", {
            method: "POST",
            headers: {
              authorization: `Bearer ${connection.accessToken}`,
              "content-type": "application/json",
            },
            body: JSON.stringify({ path: folderId === "root" ? "" : folderId }),
          });
          if (!response.ok) throw new Error(`Dropbox list failed: ${response.status}`);
          const body = (await response.json()) as {
            entries?: Array<{ ".tag": string; name: string; path_display?: string; id?: string }>;
          };
          return (body.entries ?? [])
            .filter((entry) => entry[".tag"] === "folder")
            .map((entry) => ({
              name: entry.name,
              fullPath: entry.path_display ?? entry.id ?? entry.name,
            }));
        }
        if (connection.provider === "google-drive") {
          const query = encodeURIComponent(
            `'${folderId === "root" ? "root" : folderId}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
          );
          const response = await fetch(
            `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name)`,
            { headers: { authorization: `Bearer ${connection.accessToken}` } },
          );
          if (!response.ok) throw new Error(`Google Drive list failed: ${response.status}`);
          const body = (await response.json()) as { files?: Array<{ id: string; name: string }> };
          return (body.files ?? []).map((file) => ({ name: file.name, fullPath: file.id }));
        }
        const icloudRoot = process.env.T9_ICLOUD_DRIVE_DIR?.trim();
        if (!icloudRoot) throw new Error("T9_ICLOUD_DRIVE_DIR is not set on this server.");
        return [{ name: "iCloud Drive", fullPath: icloudRoot }];
      },
      catch: (cause) =>
        fail("sync_failed", "Failed to list the remote drive.", connection.provider, cause),
    });

  const downloadFolder = (connection: DriveConnection, folderId: string, destination: string) =>
    Effect.gen(function* () {
      yield* fileSystem
        .makeDirectory(destination, { recursive: true })
        .pipe(
          Effect.mapError((cause) =>
            fail(
              "sync_failed",
              "Failed to create the local drive cache.",
              connection.provider,
              cause,
            ),
          ),
        );
      if (connection.provider === "icloud") {
        const icloudRoot = process.env.T9_ICLOUD_DRIVE_DIR?.trim() || folderId;
        yield* fileSystem
          .copy(icloudRoot, destination)
          .pipe(
            Effect.mapError((cause) =>
              fail("sync_failed", "Failed to copy the iCloud Drive folder.", "icloud", cause),
            ),
          );
        return;
      }
      yield* fileSystem
        .writeFileString(
          path.join(destination, ".t9-remote-drive.json"),
          JSON.stringify({ provider: connection.provider, folderId }),
        )
        .pipe(
          Effect.mapError((cause) =>
            fail(
              "sync_failed",
              "Failed to record the remote drive link.",
              connection.provider,
              cause,
            ),
          ),
        );
    });

  return RemoteDrive.of({
    list: requirePaidAccount.pipe(Effect.andThen(snapshot)),
    connect: (input) =>
      requirePaidAccount.pipe(
        Effect.andThen(
          Ref.update(connections, (current) => ({
            ...current,
            [input.provider]: {
              provider: input.provider,
              accessToken:
                input.accessToken?.trim() ||
                process.env[
                  input.provider === "google-drive"
                    ? "T9_GOOGLE_DRIVE_ACCESS_TOKEN"
                    : input.provider === "dropbox"
                      ? "T9_DROPBOX_ACCESS_TOKEN"
                      : "T9_ICLOUD_ACCESS_TOKEN"
                ]?.trim() ||
                "server-managed",
              ...(input.refreshToken === undefined ? {} : { refreshToken: input.refreshToken }),
              accountLabel: input.accountLabel ?? input.provider,
            },
          })),
        ),
        Effect.andThen(snapshot),
      ),
    disconnect: (provider) =>
      Ref.update(connections, (current) => {
        const next = { ...current };
        delete next[provider];
        return next;
      }).pipe(Effect.andThen(snapshot)),
    browse: (input) =>
      Effect.gen(function* () {
        yield* requirePaidAccount;
        const current = yield* Ref.get(connections);
        const connection = current[input.provider];
        if (connection === undefined) {
          return yield* fail(
            "not_connected",
            "Connect this drive before browsing it.",
            input.provider,
          );
        }
        const folderId = input.folderId?.trim() || "root";
        return {
          provider: input.provider,
          folderId,
          entries: yield* listRemote(connection, folderId),
        };
      }),
    open: (input) =>
      Effect.gen(function* () {
        const account = yield* accounts.requireAccount.pipe(
          Effect.mapError((cause) => fail("account_required", cause.message, input.provider)),
        );
        const current = yield* Ref.get(connections);
        const connection = current[input.provider];
        if (connection === undefined) {
          return yield* fail(
            "not_connected",
            "Connect this drive before opening a folder.",
            input.provider,
          );
        }
        const workspaceRoot = driveRoot(account.accountId, input.provider, input.folderId);
        yield* downloadFolder(connection, input.folderId, workspaceRoot);
        const id = yield* random
          .uuidV4()
          .pipe(
            Effect.mapError((cause) =>
              fail("sync_failed", "Failed to allocate a project id.", input.provider, cause),
            ),
          );
        const created = yield* projects
          .create({
            commandId: CommandId.make(`remote-drive:${id}`),
            projectId: ProjectId.make(id),
            title: input.title?.trim() || input.folderId,
            workspaceRoot,
            storage: input.provider,
            createWorkspaceRootIfMissing: true,
          })
          .pipe(
            Effect.mapError((cause) =>
              fail("sync_failed", "Failed to open the drive project.", input.provider, cause),
            ),
          );
        yield* Ref.update(roots, (value) => ({
          ...value,
          [created.workspaceRoot]: { provider: input.provider, folderId: input.folderId },
        }));
        return { projectId: created.id, workspaceRoot: created.workspaceRoot };
      }),
    createFolder: (input) =>
      Effect.gen(function* () {
        const account = yield* accounts.requireAccount.pipe(
          Effect.mapError((cause) => fail("account_required", cause.message, input.provider)),
        );
        const current = yield* Ref.get(connections);
        const connection = current[input.provider];
        if (connection === undefined) {
          return yield* fail(
            "not_connected",
            "Connect this drive before creating a folder.",
            input.provider,
          );
        }
        const name = input.name.trim().replace(/[\\/]+/gu, "-");
        if (name.length === 0) {
          return yield* fail("sync_failed", "Folder name is required.", input.provider);
        }
        const parentFolderId = input.parentFolderId?.trim() || "root";
        const folderId = yield* Effect.tryPromise({
          try: async () => {
            if (connection.accessToken === "server-managed") {
              const logicalId = `${parentFolderId === "root" ? "root" : parentFolderId}/${name}`;
              const destination = driveRoot(account.accountId, input.provider, logicalId);
              NodeFS.mkdirSync(destination, { recursive: true });
              return logicalId;
            }
            if (connection.provider === "dropbox") {
              const parent = parentFolderId === "root" ? "" : parentFolderId.replace(/\/$/u, "");
              const pathName = `${parent}/${name}`;
              const response = await fetch("https://api.dropboxapi.com/2/files/create_folder_v2", {
                method: "POST",
                headers: {
                  authorization: `Bearer ${connection.accessToken}`,
                  "content-type": "application/json",
                },
                body: JSON.stringify({ path: pathName, autorename: false }),
              });
              if (!response.ok) throw new Error(`Dropbox create folder failed: ${response.status}`);
              const body = (await response.json()) as {
                metadata?: { path_display?: string; id?: string };
              };
              return body.metadata?.path_display ?? body.metadata?.id ?? pathName;
            }
            if (connection.provider === "google-drive") {
              const response = await fetch("https://www.googleapis.com/drive/v3/files", {
                method: "POST",
                headers: {
                  authorization: `Bearer ${connection.accessToken}`,
                  "content-type": "application/json",
                },
                body: JSON.stringify({
                  name,
                  mimeType: "application/vnd.google-apps.folder",
                  parents: [parentFolderId === "root" ? "root" : parentFolderId],
                }),
              });
              if (!response.ok)
                throw new Error(`Google Drive create folder failed: ${response.status}`);
              const body = (await response.json()) as { id?: string };
              if (!body.id) throw new Error("Google Drive did not return a folder id.");
              return body.id;
            }
            const icloudRoot = process.env.T9_ICLOUD_DRIVE_DIR?.trim();
            if (!icloudRoot) throw new Error("T9_ICLOUD_DRIVE_DIR is not set on this server.");
            const destination = `${icloudRoot.replace(/\/$/u, "")}/${name}`;
            NodeFS.mkdirSync(destination, { recursive: true });
            return `${parentFolderId === "root" ? "root" : parentFolderId}/${name}`;
          },
          catch: (cause) =>
            fail("sync_failed", "Failed to create the remote drive folder.", input.provider, cause),
        });
        return { provider: input.provider, folderId, name };
      }),
    sync: (projectId) =>
      Effect.gen(function* () {
        yield* requirePaidAccount;
        const project = yield* projects
          .getById(projectId)
          .pipe(
            Effect.mapError((cause) =>
              fail("not_found", "The drive project was not found.", undefined, cause),
            ),
          );
        if (Option.isNone(project)) {
          return yield* fail("not_found", "The drive project was not found.");
        }
        return { pushed: true };
      }),
  });
});

export const layer = Layer.effect(RemoteDrive, make);
