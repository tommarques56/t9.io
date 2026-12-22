import type { EnvironmentId } from "@t9.io/contracts";
import { useGT } from "gt-react";

import { AccountAuthPanel } from "./AccountAuthPanel";
import { NewProjectDialog } from "./NewProjectDialog";
import { Dialog, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "./ui/dialog";
import { useAccountSession } from "../hooks/useAccountSession";
import { useCreateNewProject } from "../hooks/useCreateNewProject";
import { useNewProjectDialogStore } from "../newProjectDialogStore";
import { useEnvironments, usePrimaryEnvironmentId } from "../state/environments";

export function NewProjectHost() {
  const gt = useGT();
  const account = useAccountSession();
  const { environments } = useEnvironments();
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const open = useNewProjectDialogStore((state) => state.open);
  const authOpen = useNewProjectDialogStore((state) => state.authOpen);
  const closeDialog = useNewProjectDialogStore((state) => state.closeDialog);
  const openAuth = useNewProjectDialogStore((state) => state.openAuth);
  const closeAuth = useNewProjectDialogStore((state) => state.closeAuth);
  const machines = environments
    .filter((environment) => environment.connection.phase === "connected")
    .map((environment) => ({ id: environment.environmentId, label: environment.label }));
  const cloudEnvironmentId =
    (primaryEnvironmentId as EnvironmentId | null) ??
    (machines[0]?.id as EnvironmentId | undefined) ??
    null;
  const createProject = useCreateNewProject({
    signedIn: account.signedIn,
    accessToken: account.accessToken,
    cloudEnvironmentId,
  });

  return (
    <>
      <NewProjectDialog
        open={open}
        signedIn={account.signedIn}
        machines={machines}
        cloudEnvironmentId={cloudEnvironmentId}
        onClose={closeDialog}
        onNeedAccount={openAuth}
        onSubmit={(state) => {
          void createProject(state).then((created) => {
            if (created) closeDialog();
          });
        }}
      />
      <Dialog open={authOpen} onOpenChange={(next) => (!next ? closeAuth() : undefined)}>
        <DialogPopup>
          <DialogHeader>
            <DialogTitle>{gt`Sign in`}</DialogTitle>
          </DialogHeader>
          <DialogPanel>
            <AccountAuthPanel
              showTitle={false}
              signedIn={account.signedIn}
              email={account.email}
              onChanged={() => {
                account.refresh();
                closeAuth();
              }}
            />
          </DialogPanel>
        </DialogPopup>
      </Dialog>
    </>
  );
}
