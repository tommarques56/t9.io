import { ServerIcon } from "lucide-react";
import { useState } from "react";
import { T, useGT } from "gt-react";

import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { AddEnvironmentDialog } from "../settings/AddEnvironmentDialog";
import { SidebarHeaderIconButton } from "./SidebarThreadHeader";
import type { EnvironmentPresentation } from "../../state/environments";

export function ChatEnvironmentButton({
  savedEnvironments,
}: {
  readonly savedEnvironments: ReadonlyArray<EnvironmentPresentation>;
}) {
  const gt = useGT();
  const [choiceOpen, setChoiceOpen] = useState(false);
  const [remoteOpen, setRemoteOpen] = useState(false);
  const [remoteError, setRemoteError] = useState<string | null>(null);
  const [localReady, setLocalReady] = useState(false);

  return (
    <>
      <SidebarHeaderIconButton
        label={gt`New environment`}
        tooltip={gt`New environment`}
        onClick={() => {
          setLocalReady(false);
          setChoiceOpen(true);
        }}
      >
        <ServerIcon />
      </SidebarHeaderIconButton>
      <Dialog open={choiceOpen} onOpenChange={setChoiceOpen}>
        <DialogPopup>
          <DialogHeader>
            <DialogTitle>
              <T>New environment</T>
            </DialogTitle>
            <DialogDescription>
              <T>Choose this device, or a distant connected device.</T>
            </DialogDescription>
          </DialogHeader>
          <DialogPanel className="grid gap-2">
            <Button
              variant="outline"
              onClick={() => {
                setLocalReady(true);
              }}
            >
              <T>Local</T>
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                setChoiceOpen(false);
                setRemoteOpen(true);
              }}
            >
              <T>Distant connected device</T>
            </Button>
            {localReady ? (
              <p className="text-sm text-muted-foreground">
                <T>This device is the local environment. New threads can run here.</T>
              </p>
            ) : null}
          </DialogPanel>
        </DialogPopup>
      </Dialog>
      <AddEnvironmentDialog
        open={remoteOpen}
        routeTarget={null}
        error={remoteError}
        savedEnvironments={savedEnvironments}
        onOpenChange={setRemoteOpen}
        onErrorChange={setRemoteError}
        showTrigger={false}
      />
    </>
  );
}
