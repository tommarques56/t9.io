import {
  githubRemoteUrl,
  readPendingGithubCreates,
  writeAccountConnectors,
  writePendingGithubCreates,
  type AccountConnectorSummary,
} from "@t9.io/client-runtime/account/connectors";
import {
  getCloneDestinationPath,
  getCloneDirectoryName,
} from "@t9.io/client-runtime/operations/projects";
import { runAtomCommand, squashAtomCommandFailure } from "@t9.io/client-runtime/state/runtime";
import type { EnvironmentId } from "@t9.io/contracts";
import type { Session } from "@supabase/supabase-js";
import { mSource, msg } from "gt-react";

import { appAtomRegistry } from "../rpc/atomRegistry";
import { sourceControlEnvironment } from "../state/sourceControl";
import { newProjectId } from "../lib/utils";
import { pullAccountSnapshot, syncAccountSnapshot } from "./supabaseClient";
import { readLocalAccountSnapshot, writeLocalAccountSnapshot } from "./accountSnapshotStore";

let fulfillingGithubCreates = false;

export async function publishAccountConnectors(
  session: Session,
  connectors: AccountConnectorSummary,
) {
  const snapshot = await pullAccountSnapshot(session);
  writeLocalAccountSnapshot({
    ...snapshot,
    settings: writeAccountConnectors(snapshot.settings, connectors),
  });
  await syncAccountSnapshot(session);
}

export async function fulfillPendingGithubCreates(input: {
  readonly session: Session;
  readonly environmentId: EnvironmentId;
  readonly newProjectsRoot: string;
}) {
  if (fulfillingGithubCreates) return;
  fulfillingGithubCreates = true;
  try {
    await fulfillPendingGithubCreatesLocked(input);
  } finally {
    fulfillingGithubCreates = false;
  }
}

async function fulfillPendingGithubCreatesLocked(input: {
  readonly session: Session;
  readonly environmentId: EnvironmentId;
  readonly newProjectsRoot: string;
}) {
  const snapshot = await pullAccountSnapshot(input.session);
  const pending = readPendingGithubCreates(snapshot.settings);
  if (pending.length === 0) return;
  const remaining = [];
  const cloudProjects = [...snapshot.cloudProjects];
  for (const request of pending) {
    if (request.error !== null) {
      remaining.push(request);
      continue;
    }
    const remoteUrl = githubRemoteUrl(request.repository);
    const title = getCloneDirectoryName(remoteUrl) || request.repository;
    const projectId = newProjectId();
    const started = await runAtomCommand(
      appAtomRegistry,
      sourceControlEnvironment.startProjectClone,
      {
        environmentId: input.environmentId,
        input: {
          projectId,
          title,
          createdAt: new Date().toISOString(),
          remoteUrl,
          destinationPath: getCloneDestinationPath(input.newProjectsRoot, title),
        },
      },
      { label: "Clone GitHub project from account", reportFailure: false },
    );
    if (started._tag !== "Success") {
      const cause = squashAtomCommandFailure(started);
      remaining.push({
        ...request,
        error:
          cause instanceof Error
            ? cause.message
            : mSource(msg("Could not clone the GitHub repository.")),
      });
      continue;
    }
    cloudProjects.push({
      projectId: started.value.projectId,
      title,
      storage: "github",
      workspaceRoot: started.value.cwd,
    });
  }
  writeLocalAccountSnapshot({
    ...readLocalAccountSnapshot(),
    settings: writePendingGithubCreates(readLocalAccountSnapshot().settings, remaining),
    cloudProjects,
  });
  await syncAccountSnapshot(input.session);
}
