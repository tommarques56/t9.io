import {
  CloudVmError,
  CommandId,
  ProjectId,
  type CloudVmSession,
  type CloudVmStartInput,
} from "@t9.io/contracts";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Ref from "effect/Ref";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";

import * as AccountSession from "../account/AccountSession.ts";
import * as BillingService from "../billing/BillingService.ts";
import * as ServerConfig from "../config.ts";
import * as ProjectService from "../project/ProjectService.ts";

export class FirecrackerVm extends Context.Service<
  FirecrackerVm,
  {
    readonly list: Effect.Effect<
      { readonly sessions: ReadonlyArray<CloudVmSession> },
      CloudVmError
    >;
    readonly start: (input: CloudVmStartInput) => Effect.Effect<CloudVmSession, CloudVmError>;
    readonly status: (sessionId: string) => Effect.Effect<CloudVmSession, CloudVmError>;
    readonly push: (sessionId: string) => Effect.Effect<CloudVmSession, CloudVmError>;
    readonly stop: (sessionId: string) => Effect.Effect<CloudVmSession, CloudVmError>;
  }
>()("t9/cloud/FirecrackerVm") {}

type LiveSession = CloudVmSession & {
  readonly overlayPath: string;
  readonly workspacePath: string;
  readonly pid: number | null;
};

const fail = (failure: CloudVmError["failure"], message: string, cause?: unknown) =>
  new CloudVmError({
    failure,
    message,
    ...(cause === undefined ? {} : { cause }),
  });

const SESSION_MS = 45 * 60_000;

const commandExists = (command: string) => {
  try {
    NodeChildProcess.execFileSync("which", [command], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
};

const runGit = (cwd: string, args: ReadonlyArray<string>) =>
  NodeChildProcess.execFileSync("git", [...args], { cwd, encoding: "utf8" }).trim();

const make = Effect.gen(function* () {
  const config = yield* ServerConfig.ServerConfig;
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const accounts = yield* AccountSession.AccountSession;
  const billing = yield* BillingService.BillingService;
  const projects = yield* Effect.serviceOption(ProjectService.ProjectService);
  const random = yield* SecureRandom.SecureRandom;
  const sessions = yield* Ref.make<ReadonlyArray<LiveSession>>([]);

  const publicSession = (session: LiveSession): CloudVmSession => ({
    sessionId: session.sessionId,
    projectId: session.projectId,
    repository: session.repository,
    branch: session.branch,
    state: session.state,
    runtime: "firecracker",
    guiUrl: session.guiUrl,
    environmentUrl: session.environmentUrl,
    expiresAt: session.expiresAt,
    dirty: session.dirty,
    ahead: session.ahead,
    behind: session.behind,
    lastError: session.lastError,
  });

  const findSession = (sessionId: string) =>
    Effect.gen(function* () {
      const current = yield* Ref.get(sessions);
      const session = current.find((entry) => entry.sessionId === sessionId);
      if (session === undefined) {
        return yield* fail("not_found", "That cloud VM session was not found.");
      }
      return session;
    });

  const replaceSession = (next: LiveSession) =>
    Ref.update(sessions, (current) =>
      current.map((entry) => (entry.sessionId === next.sessionId ? next : entry)),
    );

  const inspectGit = (workspacePath: string) => {
    try {
      const dirty = runGit(workspacePath, ["status", "--porcelain"]).length > 0;
      const aheadBehind = runGit(workspacePath, [
        "rev-list",
        "--left-right",
        "--count",
        "@{upstream}...HEAD",
      ]);
      const [behind, ahead] = aheadBehind.split(/\s+/u).map((value) => Number(value) || 0);
      return { dirty, ahead: ahead ?? 0, behind: behind ?? 0 };
    } catch {
      return { dirty: true, ahead: 0, behind: 0 };
    }
  };

  const syncGitHub = (session: LiveSession) =>
    Effect.try({
      try: () => {
        const git = inspectGit(session.workspacePath);
        if (git.dirty) {
          runGit(session.workspacePath, ["add", "-A"]);
          runGit(session.workspacePath, ["commit", "-m", `Cloud VM session ${session.sessionId}`]);
        }
        try {
          runGit(session.workspacePath, ["pull", "--rebase", "--autostash"]);
        } catch {
          // A missing upstream is handled by the push below.
        }
        runGit(session.workspacePath, ["push", "-u", "origin", "HEAD"]);
        return inspectGit(session.workspacePath);
      },
      catch: (cause) =>
        fail("sync_failed", "GitHub sync failed; the Firecracker VM stays up.", cause),
    });

  const destroyVm = (session: LiveSession) =>
    Effect.sync(() => {
      if (session.pid !== null) {
        try {
          process.kill(session.pid, "SIGTERM");
        } catch {
          // The Firecracker process may already have exited.
        }
      }
      NodeFS.rmSync(session.overlayPath, { force: true });
    });

  return FirecrackerVm.of({
    list: Effect.gen(function* () {
      const current = yield* Ref.get(sessions);
      const now = Date.now();
      for (const session of current) {
        if (session.state === "running" && Date.parse(session.expiresAt) <= now) {
          const synced = yield* syncGitHub(session).pipe(Effect.option);
          if (Option.isNone(synced)) {
            yield* replaceSession({
              ...session,
              state: "blocked",
              lastError: "GitHub sync failed; the Firecracker VM stays up.",
            });
          } else {
            yield* destroyVm(session);
            yield* replaceSession({
              ...session,
              ...synced.value,
              state: "stopped",
              pid: null,
              lastError: null,
            });
          }
        }
      }
      const next = yield* Ref.get(sessions);
      return { sessions: next.map(publicSession) };
    }),
    status: (sessionId) => findSession(sessionId).pipe(Effect.map(publicSession)),
    start: Effect.fn("FirecrackerVm.start")(function* (input) {
      yield* accounts.requireAccount.pipe(
        Effect.mapError((cause) => fail("account_required", cause.message)),
      );
      yield* billing
        .consume("microvm_minutes", 1)
        .pipe(
          Effect.mapError((cause) =>
            fail(
              cause.failure === "quota_exceeded" ? "quota_exceeded" : "account_required",
              cause.message,
            ),
          ),
        );
      const repository = input.repository.trim();
      const githubRemote =
        repository.startsWith("https://github.com/") ||
        repository.startsWith("git@github.com:") ||
        /^[\w.-]+\/[\w.-]+$/u.test(repository);
      if (!githubRemote) {
        return yield* fail("github_required", "Cloud VM sessions need a GitHub remote.");
      }
      const firecrackerHost = process.env.T9_FIRECRACKER_HOST?.trim();
      if (!firecrackerHost) {
        if (!NodeFS.existsSync("/dev/kvm")) {
          return yield* fail("kvm_unavailable", "Firecracker needs a Linux host with /dev/kvm.");
        }
        if (!commandExists("firecracker") || !commandExists("jailer")) {
          return yield* fail(
            "firecracker_unavailable",
            "Install firecracker and jailer on the KVM host.",
          );
        }
      }
      const sessionId = yield* random
        .uuidV4()
        .pipe(
          Effect.mapError((cause) =>
            fail("start_failed", "Failed to allocate a VM session id.", cause),
          ),
        );
      const root = path.join(config.baseDir, "firecracker", sessionId);
      const overlayPath = path.join(root, "overlay.ext4");
      const workspacePath = path.join(root, "workspace");
      yield* fileSystem
        .makeDirectory(workspacePath, { recursive: true })
        .pipe(
          Effect.mapError((cause) =>
            fail("start_failed", "Failed to create the VM workspace.", cause),
          ),
        );
      const cloneUrl = repository.startsWith("http")
        ? repository
        : repository.startsWith("git@")
          ? repository
          : `https://github.com/${repository}.git`;
      yield* Effect.try({
        try: () => {
          NodeChildProcess.execFileSync(
            "git",
            ["clone", "--branch", input.branch?.trim() || "main", cloneUrl, workspacePath],
            {
              stdio: "ignore",
            },
          );
          const origin = runGit(workspacePath, ["remote", "get-url", "origin"]);
          if (!origin.includes("github.com")) {
            throw new Error("The cloned repository has no GitHub remote.");
          }
        },
        catch: (cause) => fail("github_required", "Cloud VM sessions need a GitHub remote.", cause),
      });
      const kernel = process.env.T9_FIRECRACKER_KERNEL?.trim() || "/var/lib/t9/firecracker/vmlinux";
      const rootfs =
        process.env.T9_FIRECRACKER_ROOTFS?.trim() || "/var/lib/t9/firecracker/rootfs.ext4";
      NodeFS.copyFileSync(rootfs, overlayPath);
      yield* fileSystem
        .writeFileString(
          path.join(root, "config.json"),
          JSON.stringify({
            "boot-source": { kernel_image_path: kernel },
            drives: [
              {
                drive_id: "rootfs",
                path_on_host: overlayPath,
                is_root_device: true,
                is_read_only: false,
              },
            ],
          }),
        )
        .pipe(
          Effect.mapError((cause) =>
            fail("start_failed", "Failed to write the Firecracker config.", cause),
          ),
        );
      let pid: number | null = null;
      if (firecrackerHost) {
        const remote = yield* Effect.tryPromise({
          try: async () => {
            const response = await fetch(`${firecrackerHost.replace(/\/$/, "")}/v1/vm/start`, {
              method: "POST",
            });
            const body = (await response.json().catch(() => ({}))) as {
              failure?: string;
              pid?: number;
            };
            if (!response.ok) {
              throw Object.assign(new Error(body.failure || "kvm_unavailable"), {
                failure: body.failure || "kvm_unavailable",
              });
            }
            return body;
          },
          catch: (cause) =>
            fail(
              cause instanceof Error &&
                "failure" in cause &&
                cause.failure === "firecracker_unavailable"
                ? "firecracker_unavailable"
                : "kvm_unavailable",
              "Firecracker needs a Linux host with /dev/kvm.",
              cause,
            ),
        });
        pid = remote.pid ?? null;
      } else {
        const child = NodeChildProcess.spawn(
          "jailer",
          [
            "--id",
            sessionId,
            "--exec-file",
            "firecracker",
            "--uid",
            "1000",
            "--gid",
            "1000",
            "--",
            "--config-file",
            path.join(root, "config.json"),
          ],
          { detached: true, stdio: "ignore" },
        );
        child.unref();
        pid = child.pid ?? null;
      }
      const expiresAt = DateTime.formatIso(
        DateTime.addDuration(yield* DateTime.now, Duration.millis(SESSION_MS)),
      );
      const session: LiveSession = {
        sessionId,
        projectId: null,
        repository: input.repository,
        branch: input.branch?.trim() || "main",
        state: "running",
        runtime: "firecracker",
        guiUrl: `/cloud-vm/${sessionId}/gui`,
        environmentUrl: `/cloud-vm/${sessionId}`,
        expiresAt,
        dirty: false,
        ahead: 0,
        behind: 0,
        lastError: null,
        overlayPath,
        workspacePath,
        pid,
      };
      let projectId = session.projectId;
      if (Option.isSome(projects)) {
        const created = yield* projects.value
          .create({
            commandId: CommandId.make(`cloud-vm:${sessionId}`),
            projectId: ProjectId.make(sessionId),
            title: input.title?.trim() || repository,
            workspaceRoot: workspacePath,
            storage: "cloud",
            createWorkspaceRootIfMissing: true,
          })
          .pipe(
            Effect.mapError((cause) =>
              fail("start_failed", "Failed to open the VM workspace as a project.", cause),
            ),
          );
        projectId = created.id;
      }
      const withProject = { ...session, projectId };
      yield* Ref.update(sessions, (current) => [...current, withProject]);
      return publicSession(withProject);
    }),
    push: (sessionId) =>
      Effect.gen(function* () {
        const session = yield* findSession(sessionId);
        const git = yield* syncGitHub(session);
        const next = { ...session, ...git, state: "running" as const, lastError: null };
        yield* replaceSession(next);
        return publicSession(next);
      }),
    stop: (sessionId) =>
      Effect.gen(function* () {
        const session = yield* findSession(sessionId);
        const syncing = { ...session, state: "syncing" as const };
        yield* replaceSession(syncing);
        const synced = yield* syncGitHub(session).pipe(
          Effect.tapError((error) =>
            replaceSession({
              ...session,
              state: "blocked",
              lastError: error.message,
            }),
          ),
        );
        if (synced.dirty) {
          yield* replaceSession({
            ...session,
            ...synced,
            state: "blocked",
            lastError: "GitHub sync failed; the Firecracker VM stays up.",
          });
          return yield* fail("sync_failed", "GitHub sync failed; the Firecracker VM stays up.");
        }
        yield* destroyVm(session);
        const stopped: LiveSession = {
          ...session,
          ...synced,
          state: "stopped",
          pid: null,
          lastError: null,
        };
        yield* replaceSession(stopped);
        return publicSession(stopped);
      }),
  });
});

export const layer = Layer.effect(FirecrackerVm, make);
