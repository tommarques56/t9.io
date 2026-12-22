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
import { Input } from "./ui/input";
import { Label } from "./ui/label";

export function AccountAuthPanel(props: {
  readonly signedIn: boolean;
  readonly email: string | null;
  readonly onChanged: () => void;
  readonly showTitle?: boolean;
}) {
  const gt = useGT();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"sign-in" | "sign-up">("sign-in");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!hasSupabasePublicConfig()) {
    return (
      <p className="text-sm text-muted-foreground">
        <T>Account login is not configured on this build. Local use still works as a guest.</T>
      </p>
    );
  }

  if (props.signedIn) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-sm text-foreground">{props.email ?? gt`Signed in`}</p>
        <Button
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

  const submit = () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const action = mode === "sign-in" ? signInWithPassword : signUpWithPassword;
    void action(email.trim(), password)
      .then((result) => {
        if (result.error) setError(result.error.message);
        else {
          if (result.data.session) void syncAccountSnapshot(result.data.session);
          props.onChanged();
        }
      })
      .catch((cause: unknown) => {
        setError(cause instanceof Error ? cause.message : gt`Could not sign in.`);
      })
      .finally(() => setBusy(false));
  };

  return (
    <form
      className="flex w-full flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      {props.showTitle === false ? null : (
        <div className="flex flex-col gap-1">
          <h2 className="text-xl font-semibold tracking-tight text-foreground">
            {mode === "sign-in" ? <T>Sign in</T> : <T>Create account</T>}
          </h2>
          <p className="text-sm text-muted-foreground">
            {mode === "sign-in" ? (
              <T>Use your T9.io account to sync chats and models.</T>
            ) : (
              <T>Create a T9.io account with your email and a password.</T>
            )}
          </p>
        </div>
      )}
      <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
        <Button
          type="button"
          size="sm"
          className="w-full"
          variant={mode === "sign-in" ? "default" : "ghost"}
          onClick={() => setMode("sign-in")}
        >
          <T>Sign in</T>
        </Button>
        <Button
          type="button"
          size="sm"
          className="w-full"
          variant={mode === "sign-up" ? "default" : "ghost"}
          onClick={() => setMode("sign-up")}
        >
          <T>Create account</T>
        </Button>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="account-email">
          <T>Email</T>
        </Label>
        <Input
          id="account-email"
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder={gt`Email`}
          autoComplete="email"
          size="lg"
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="account-password">
          <T>Password</T>
        </Label>
        <Input
          id="account-password"
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder={gt`Password`}
          autoComplete={mode === "sign-in" ? "current-password" : "new-password"}
          size="lg"
        />
      </div>
      {error === null ? null : <p className="text-sm text-destructive">{error}</p>}
      <Button
        type="submit"
        size="lg"
        className="w-full"
        disabled={busy || email.trim() === "" || password === ""}
      >
        {busy
          ? mode === "sign-in"
            ? gt`Signing in…`
            : gt`Creating account…`
          : mode === "sign-in"
            ? gt`Sign in`
            : gt`Create account`}
      </Button>
    </form>
  );
}
