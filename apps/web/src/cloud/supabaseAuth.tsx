import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { T } from "gt-react";

import { AccountAuthPanel } from "../components/AccountAuthPanel";
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../components/ui/dialog";
import { I18nProvider } from "../i18n/I18nProvider";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../components/ui/tooltip";
import {
  getSupabaseClient,
  hasSupabasePublicConfig,
  readSupabaseSession,
  signOutAccount,
} from "./supabaseClient";

type AuthPromptMode = "sign-in" | "sign-up";

interface SupabaseAuthState {
  readonly isLoaded: boolean;
  readonly session: Session | null;
  readonly user: User | null;
  readonly prompt: AuthPromptMode | null;
}

interface SupabaseAuthContextValue extends SupabaseAuthState {
  readonly getToken: (options?: unknown) => Promise<string | null>;
  readonly signOut: (options?: { readonly redirectUrl?: string }) => Promise<void>;
  readonly openSignIn: (options?: unknown) => void;
  readonly openSignUp: (options?: unknown) => void;
  readonly closePrompt: () => void;
}

const guestState: SupabaseAuthContextValue = {
  isLoaded: true,
  session: null,
  user: null,
  prompt: null,
  getToken: async () => null,
  signOut: async () => undefined,
  openSignIn: () => undefined,
  openSignUp: () => undefined,
  closePrompt: () => undefined,
};

const SupabaseAuthContext = createContext<SupabaseAuthContextValue>(guestState);

export function SupabaseAuthProvider({ children }: { readonly children: ReactNode }) {
  const [isLoaded, setIsLoaded] = useState(!hasSupabasePublicConfig());
  const [session, setSession] = useState<Session | null>(null);
  const [prompt, setPrompt] = useState<AuthPromptMode | null>(null);

  // oxlint-disable-next-line t9io/no-unreasoned-state-sync -- keeps session state in step with the Supabase auth client while the provider is mounted
  useEffect(() => {
    const supabase = getSupabaseClient();
    // Without a public config the initial state is already loaded and signed out.
    if (supabase === null) return;
    let cancelled = false;
    void readSupabaseSession().then((next) => {
      if (cancelled) return;
      setSession(next);
      setIsLoaded(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      setIsLoaded(true);
      if (next) setPrompt(null);
    });
    return () => {
      cancelled = true;
      data.subscription.unsubscribe();
    };
  }, []);

  const getToken = async (_options?: unknown) => {
    const current = session ?? (await readSupabaseSession());
    return current?.access_token ?? null;
  };

  const signOut = async (options?: { readonly redirectUrl?: string }) => {
    await signOutAccount();
    setSession(null);
    if (options?.redirectUrl) window.location.assign(options.redirectUrl);
  };

  const value: SupabaseAuthContextValue = {
    isLoaded,
    session,
    user: session?.user ?? null,
    prompt,
    getToken,
    signOut,
    openSignIn: () => setPrompt("sign-in"),
    openSignUp: () => setPrompt("sign-up"),
    closePrompt: () => setPrompt(null),
  };

  return (
    <SupabaseAuthContext.Provider value={value}>
      {children}
      {prompt === null ? null : (
        <I18nProvider>
          <Dialog open onOpenChange={(open) => (!open ? value.closePrompt() : undefined)}>
            <DialogPopup className="max-w-md">
              <DialogHeader>
                <DialogTitle>
                  {prompt === "sign-up" ? <T>Create account</T> : <T>Sign in</T>}
                </DialogTitle>
                <DialogDescription>
                  <T>Use your T9.io account to sync chats and models.</T>
                </DialogDescription>
              </DialogHeader>
              <DialogPanel>
                <AccountAuthPanel
                  showTitle={false}
                  signedIn={session !== null}
                  email={session?.user.email ?? null}
                  onChanged={() => {
                    void readSupabaseSession().then((next) => {
                      setSession(next);
                      if (next) setPrompt(null);
                    });
                  }}
                />
              </DialogPanel>
            </DialogPopup>
          </Dialog>
        </I18nProvider>
      )}
    </SupabaseAuthContext.Provider>
  );
}

export function useAuth(_options?: { readonly treatPendingAsSignedOut?: boolean }) {
  const auth = useContext(SupabaseAuthContext);
  return {
    isLoaded: auth.isLoaded,
    isSignedIn: auth.session !== null,
    userId: auth.user?.id ?? null,
    getToken: auth.getToken,
  };
}

export function useUser() {
  const auth = useContext(SupabaseAuthContext);
  const email = auth.user?.email ?? null;
  return {
    isLoaded: auth.isLoaded,
    isSignedIn: auth.user !== null,
    user: auth.user
      ? {
          id: auth.user.id,
          primaryEmailAddress: email ? { emailAddress: email } : null,
          emailAddresses: email ? [{ emailAddress: email }] : [],
        }
      : null,
  };
}

export function useClerk() {
  const auth = useContext(SupabaseAuthContext);
  return {
    status: auth.isLoaded ? ("ready" as const) : ("loading" as const),
    session: auth.session
      ? {
          getToken: async (_options?: unknown) => auth.session?.access_token ?? null,
        }
      : null,
    user: auth.user,
    signOut: auth.signOut,
    openSignIn: auth.openSignIn,
    openSignUp: auth.openSignUp,
    openUserProfile: (_options?: unknown) => undefined,
    client: null,
    __internal_oauthTransport: null,
  };
}

export function UserButton({
  children,
}: {
  readonly appearance?: unknown;
  readonly children?: ReactNode;
}) {
  const { user } = useUser();
  const clerk = useClerk();
  if (!user) return null;
  const email = user.primaryEmailAddress?.emailAddress;
  const signOutButton = (
    <button
      type="button"
      className="truncate rounded-lg px-1 py-0.5 text-left text-xs hover:bg-sidebar-row-hover"
      onClick={() => void clerk.signOut()}
    >
      {email ?? user.id}
    </button>
  );
  return (
    <div className="flex flex-col gap-1">
      {email ? (
        <Tooltip>
          <TooltipTrigger render={signOutButton} />
          <TooltipPopup>{email}</TooltipPopup>
        </Tooltip>
      ) : (
        signOutButton
      )}
      {children}
    </div>
  );
}

UserButton.UserProfilePage = function UserProfilePage(_props: {
  readonly label?: string;
  readonly labelIcon?: ReactNode;
  readonly url?: string;
  readonly children?: ReactNode;
}) {
  return null;
};
