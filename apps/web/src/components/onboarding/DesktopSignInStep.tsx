import { useAuth, useClerk } from "../../cloud/supabaseAuth";
import { managedCapabilityDenial } from "@t9.io/client-runtime/contract-labels";
import * as Schema from "effect/Schema";
import { T, useGT } from "gt-react";
import { useState, type ReactNode } from "react";

import { hasSupabasePublicConfig } from "../../cloud/supabaseClient";
import { isElectron } from "../../env";
import { useLocalStorage } from "../../hooks/useLocalStorage";
import { useClientSettings, useClientSettingsHydrationStatus } from "../../hooks/useSettings";
import { workspaceAreaProps } from "../../lib/workspaceFocus";
import { usePrimaryManagedPolicy } from "../../state/managedPolicy";
import { AccountAuthPanel } from "../AccountAuthPanel";
import { InlineButton } from "../ui/button";
import { SidebarInset } from "../ui/sidebar";
import { WorkspacePageHeader } from "../WorkspacePageHeader";

const SKIPPED_STORAGE_KEY = "t9io:desktop-welcome-sign-in-skipped:v1";

export function DesktopSignInStep({
  enabled,
  children,
}: {
  readonly enabled: boolean;
  readonly children: ReactNode;
}) {
  const hydrated = useClientSettingsHydrationStatus() === "ready";
  const onboardingDone = useClientSettings((settings) => settings.onboardingCompletedAt) !== null;
  const connectDenied = managedCapabilityDenial(usePrimaryManagedPolicy(), "connect") !== undefined;
  const [skipped, setSkipped] = useLocalStorage(SKIPPED_STORAGE_KEY, false, Schema.Boolean);
  const [skippedNow, setSkippedNow] = useState(false);
  if (
    !enabled ||
    !isElectron ||
    !hasSupabasePublicConfig() ||
    !hydrated ||
    onboardingDone ||
    connectDenied ||
    skipped ||
    skippedNow
  ) {
    return children;
  }
  return (
    <SignedOutGate
      onSkip={() => {
        setSkippedNow(true);
        setSkipped(true);
      }}
    >
      {children}
    </SignedOutGate>
  );
}

function SignedOutGate({
  onSkip,
  children,
}: {
  readonly onSkip: () => void;
  readonly children: ReactNode;
}) {
  const { isLoaded, isSignedIn } = useAuth({ treatPendingAsSignedOut: false });
  if (isLoaded && isSignedIn) return children;
  if (!isLoaded) return children;
  return <SignInPage onSkip={onSkip} />;
}

function SignInPage({ onSkip }: { readonly onSkip: () => void }) {
  const gt = useGT();
  const clerk = useClerk();
  return (
    <SidebarInset
      {...workspaceAreaProps("home", 1, gt`Welcome`)}
      role="main"
      className="h-dvh min-h-0 overflow-hidden overscroll-y-none"
    >
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-stage">
        <img
          alt=""
          src="/welcome-dark.jpg"
          className="pointer-events-none absolute inset-0 size-full object-cover"
        />
        <WorkspacePageHeader electron />
        <div className="relative flex min-h-0 flex-1 overflow-y-auto scrollbar-gutter-both px-5 pt-3 pb-10 [@media(max-height:30rem)]:pt-1 [@media(max-height:30rem)]:pb-3">
          <div className="m-auto w-full max-w-98 rounded-2xl border border-white/10 bg-background/92 p-6 shadow-lg backdrop-blur-sm">
            <h1 className="text-3xl font-semibold tracking-tight text-foreground">
              <T>Welcome to T9.io</T>
            </h1>
            <p className="mt-2.5 text-sm text-muted-foreground [@media(max-height:30rem)]:mt-1.5">
              <T>Sign in below for the best experience</T>
            </p>
            <div className="mt-6">
              <AccountAuthPanel
                signedIn={clerk.session !== null}
                email={clerk.user?.email ?? null}
                onChanged={() => undefined}
              />
            </div>
            <div className="mt-2 flex justify-center text-sm [@media(max-height:30rem)]:mt-0.5">
              <InlineButton tone="muted" onClick={onSkip}>
                <span className="flex min-h-11 items-center px-3 underline decoration-current/50 underline-offset-2 [@media(max-height:30rem)]:min-h-9">
                  {gt`Skip for now`}
                </span>
              </InlineButton>
            </div>
          </div>
        </div>
      </div>
    </SidebarInset>
  );
}
