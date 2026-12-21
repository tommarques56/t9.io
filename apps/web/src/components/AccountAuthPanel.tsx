import { T, useGT } from "gt-react";
import { useState } from "react";

import {
  hasSupabasePublicConfig,
  signInWithPassword,
  signOutAccount,
  signUpWithPassword,
  syncAccountSnapshot,
} from "../cloud/supabaseClient";
import { Button } from "./ui/button";

export function AccountAuthPanel(props: {
  readonly signedIn: boolean;
  readonly email: string | null;
  readonly onChanged: () => void;
}) {
  const gt = useGT();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"sign-in" | "sign-up">("sign-in");
  const [error, setError] = useState<string | null>(null);

  if (!hasSupabasePublicConfig()) {
    return (
      <p className="text-sm text-muted-foreground">
        <T>Account login is not configured on this build. Local use still works as a guest.</T>
      </p>
    );
  }

  if (props.signedIn) {
    return (
      <div className="flex items-center gap-2">
        <span className="text-sm">{props.email ?? gt`Signed in`}</span>
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            void signOutAccount().then(props.onChanged);
          }}
        >
          <T>Sign out</T>
        </Button>
      </div>
    );
  }

  return (
    <form
      className="flex w-full max-w-sm flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        setError(null);
        const action = mode === "sign-in" ? signInWithPassword : signUpWithPassword;
        void action(email, password)
          .then((result) => {
            if (result.error) setError(result.error.message);
            else {
              if (result.data.session) void syncAccountSnapshot(result.data.session);
              props.onChanged();
            }
          })
          .catch((cause: unknown) => {
            setError(cause instanceof Error ? cause.message : gt`Could not sign in.`);
          });
      }}
    >
      <input
        className="rounded-md border border-border bg-background px-2 py-1 text-sm"
        type="email"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        placeholder={gt`Email`}
        autoComplete="email"
      />
      <input
        className="rounded-md border border-border bg-background px-2 py-1 text-sm"
        type="password"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        placeholder={gt`Password`}
        autoComplete={mode === "sign-in" ? "current-password" : "new-password"}
      />
      {error === null ? null : <p className="text-sm text-destructive">{error}</p>}
      <div className="flex gap-2">
        <Button size="sm" type="submit">
          {mode === "sign-in" ? <T>Sign in</T> : <T>Create account</T>}
        </Button>
        <Button
          size="sm"
          type="button"
          variant="outline"
          onClick={() => setMode(mode === "sign-in" ? "sign-up" : "sign-in")}
        >
          {mode === "sign-in" ? <T>Need an account?</T> : <T>Have an account?</T>}
        </Button>
      </div>
    </form>
  );
}
