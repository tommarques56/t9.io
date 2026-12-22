import {
  canSubmitNewProject,
  DEFAULT_NEW_PROJECT_WIZARD,
  nextNewProjectFields,
  type NewProjectWhere,
  type NewProjectWizardState,
} from "@t9.io/client-runtime/projects/new-project-wizard";
import { driveProviderForWhere } from "@t9.io/client-runtime/projects/home-projects";
import type { EnvironmentId } from "@t9.io/contracts";
import { T, useGT } from "gt-react";
import { useEffect, useState } from "react";

import { cloudProjectEnvironment } from "../state/cloudProjects";
import { filesystemEnvironment } from "../state/filesystem";
import { useAtomQueryRunner } from "../state/use-atom-query-runner";
import { Button } from "./ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "./ui/dialog";
import { Input } from "./ui/input";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "./ui/select";

const WHERE_OPTIONS: ReadonlyArray<NewProjectWhere> = [
  "local",
  "cloud",
  "google-drive",
  "icloud",
  "dropbox",
  "microvm",
];

export function NewProjectDialog(props: {
  readonly open: boolean;
  readonly signedIn: boolean;
  readonly machines: ReadonlyArray<{ id: string; label: string }>;
  readonly cloudEnvironmentId: EnvironmentId | null;
  readonly onClose: () => void;
  readonly onSubmit: (state: NewProjectWizardState) => void;
  readonly onNeedAccount: () => void;
}) {
  const gt = useGT();
  const [state, setState] = useState<NewProjectWizardState>(DEFAULT_NEW_PROJECT_WIZARD);
  const [browsePath, setBrowsePath] = useState("~/");
  const [entries, setEntries] = useState<ReadonlyArray<{ name: string; fullPath: string }>>([]);
  const [browseError, setBrowseError] = useState<string | null>(null);
  const fields = nextNewProjectFields(state.where);
  const browseLocal = useAtomQueryRunner(filesystemEnvironment.browse, {
    reportFailure: false,
    refresh: true,
  });
  const browseCloud = useAtomQueryRunner(cloudProjectEnvironment.cloudWorkspaceBrowse, {
    reportFailure: false,
    refresh: true,
  });
  const browseDrive = useAtomQueryRunner(cloudProjectEnvironment.remoteDriveBrowse, {
    reportFailure: false,
    refresh: true,
  });

  // Adjust state during render when the dialog opens or the machine list changes, instead of
  // an effect that would render once with stale wizard state first.
  const [resetToken, setResetToken] = useState({ open: props.open, machines: props.machines });
  if (resetToken.open !== props.open || resetToken.machines !== props.machines) {
    setResetToken({ open: props.open, machines: props.machines });
    if (props.open) {
      setState({
        ...DEFAULT_NEW_PROJECT_WIZARD,
        environmentId: props.machines[0]?.id ?? null,
      });
      setBrowsePath("~/");
      setEntries([]);
      setBrowseError(null);
    }
  }

  // oxlint-disable-next-line t9io/no-unreasoned-state-sync -- browses the current folder over the wire; results land in local state after cancellation checks
  useEffect(() => {
    if (!props.open || state.createNewFolder || fields.needsGithub) return;
    let cancelled = false;
    const load = async () => {
      setBrowseError(null);
      if (state.where === "local") {
        if (state.environmentId === null) return;
        const result = await browseLocal({
          environmentId: state.environmentId as EnvironmentId,
          input: { partialPath: browsePath },
        });
        if (cancelled) return;
        if (result._tag === "Failure") {
          setEntries([]);
          setBrowseError(gt`Could not browse that folder.`);
          return;
        }
        setBrowsePath(result.value.parentPath);
        setEntries(result.value.entries);
        setState((current) => ({ ...current, folderPath: result.value.parentPath }));
        return;
      }
      if (props.cloudEnvironmentId === null || !props.signedIn) return;
      if (state.where === "cloud") {
        const result = await browseCloud({
          environmentId: props.cloudEnvironmentId,
          input: browsePath === "~/" ? {} : { partialPath: browsePath },
        });
        if (cancelled) return;
        if (result._tag === "Failure") {
          setEntries([]);
          setBrowseError(gt`Could not browse that folder.`);
          return;
        }
        setBrowsePath(result.value.parentPath);
        setEntries(result.value.entries);
        setState((current) => ({ ...current, folderPath: result.value.parentPath }));
        return;
      }
      const provider = driveProviderForWhere(state.where);
      if (provider === null) return;
      const result = await browseDrive({
        environmentId: props.cloudEnvironmentId,
        input: { provider, folderId: browsePath === "~/" ? "root" : browsePath },
      });
      if (cancelled) return;
      if (result._tag === "Failure") {
        setEntries([]);
        setBrowseError(gt`Could not browse that folder.`);
        return;
      }
      setBrowsePath(result.value.folderId);
      setEntries(result.value.entries);
      setState((current) => ({ ...current, folderPath: result.value.folderId }));
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [
    browseCloud,
    browseDrive,
    browseLocal,
    browsePath,
    fields.needsGithub,
    gt,
    props.cloudEnvironmentId,
    props.open,
    props.signedIn,
    state.createNewFolder,
    state.environmentId,
    state.where,
  ]);

  const whereLabel = (where: NewProjectWhere) => {
    switch (where) {
      case "local":
        return gt`Local folder`;
      case "cloud":
        return gt`Cloud folder`;
      case "google-drive":
        return gt`Google Drive`;
      case "icloud":
        return gt`iCloud`;
      case "dropbox":
        return gt`Dropbox`;
      case "microvm":
        return gt`Cloud editing (Firecracker)`;
    }
  };

  return (
    <Dialog open={props.open} onOpenChange={(open) => (!open ? props.onClose() : undefined)}>
      <DialogPopup>
        <DialogHeader>
          <DialogTitle>
            <T>New project</T>
          </DialogTitle>
          <DialogDescription>
            <T>Choose where to work, then pick a folder or create a new one.</T>
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <label className="flex flex-col gap-1 text-sm">
            <T>Where to work</T>
            <Select
              value={state.where}
              onValueChange={(value) => {
                if (value === null) return;
                const where = value as NewProjectWhere;
                setBrowsePath(where === "local" ? "~/" : where === "cloud" ? "~/" : "root");
                setState((current) => ({
                  ...current,
                  where,
                  folderPath:
                    where === "google-drive" || where === "icloud" || where === "dropbox"
                      ? "root"
                      : "",
                }));
              }}
            >
              <SelectTrigger aria-label={gt`Where to work`}>
                <SelectValue>{whereLabel(state.where)}</SelectValue>
              </SelectTrigger>
              <SelectPopup>
                {WHERE_OPTIONS.map((where) => (
                  <SelectItem key={where} value={where}>
                    {whereLabel(where)}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          </label>
          {fields.needsAccount && !props.signedIn ? (
            <Button size="sm" onClick={props.onNeedAccount}>
              <T>Sign in to use this cloud service</T>
            </Button>
          ) : null}
          {fields.needsMachine ? (
            <label className="flex flex-col gap-1 text-sm">
              <T>Machine</T>
              <Select
                value={state.environmentId}
                onValueChange={(value) =>
                  setState((current) => ({ ...current, environmentId: value }))
                }
              >
                <SelectTrigger aria-label={gt`Machine`}>
                  <SelectValue>
                    {props.machines.find((machine) => machine.id === state.environmentId)?.label ??
                      gt`Choose a machine`}
                  </SelectValue>
                </SelectTrigger>
                <SelectPopup>
                  {props.machines.map((machine) => (
                    <SelectItem key={machine.id} value={machine.id}>
                      {machine.label}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </label>
          ) : null}
          {fields.needsFolder ? (
            <>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={state.createNewFolder}
                  onChange={(event) =>
                    setState((current) => ({ ...current, createNewFolder: event.target.checked }))
                  }
                />
                <T>Create a new folder</T>
              </label>
              {state.createNewFolder ? (
                <Input
                  value={state.newFolderName}
                  onChange={(event) =>
                    setState((current) => ({ ...current, newFolderName: event.target.value }))
                  }
                  placeholder={gt`Project name`}
                />
              ) : (
                <div className="flex flex-col gap-2">
                  <div className="truncate text-xs text-muted-foreground">
                    {state.folderPath || browsePath}
                  </div>
                  {browseError === null ? null : (
                    <p className="text-sm text-destructive">{browseError}</p>
                  )}
                  <ul className="max-h-48 overflow-auto rounded-md border border-border">
                    {entries.map((entry) => (
                      <li key={entry.fullPath}>
                        <button
                          type="button"
                          className="w-full px-2 py-1 text-left text-sm hover:bg-muted"
                          onClick={() => setBrowsePath(entry.fullPath)}
                        >
                          {entry.name}
                        </button>
                      </li>
                    ))}
                  </ul>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setState((current) => ({ ...current, folderPath: browsePath }))}
                  >
                    <T>Use this folder</T>
                  </Button>
                </div>
              )}
            </>
          ) : null}
          {fields.needsGithub ? (
            <Input
              value={state.githubRepository}
              onChange={(event) =>
                setState((current) => ({ ...current, githubRepository: event.target.value }))
              }
              placeholder={gt`owner/repository`}
            />
          ) : null}
        </DialogPanel>
        <DialogFooter>
          <Button size="sm" variant="outline" onClick={props.onClose}>
            <T>Cancel</T>
          </Button>
          <Button
            size="sm"
            disabled={!canSubmitNewProject(state, props.signedIn)}
            onClick={() => props.onSubmit(state)}
          >
            <T>Create</T>
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
