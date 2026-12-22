import { RegistryContext } from "@effect/atom-react";
import { T9UIKit } from "app-t9uikit";
import { msg } from "gt-i18n";
import { useState } from "react";
import { renderRoot, Text, TextInput, View, ViewController } from "nitro-ui-renderer";

import { signInWithPassword, signUpWithPassword } from "../../cloud/supabaseClient.ts";
import { m as mNow, useMessages } from "../../i18n/messages.ts";
import { appAtomRegistry } from "../../state/registry.ts";
import { Button } from "../../ui/Button.tsx";
import { Pressable } from "../../ui/Pressable.tsx";
import { ScrollPage } from "../../ui/ScrollPage.tsx";
import { useTheme } from "../../ui/theme.ts";

let sheet: ViewController | undefined;
let native: T9UIKit | undefined;
let pendingDismiss: (() => void) | undefined;
let pendingSignedIn: (() => void) | undefined;
const uikit = () => (native ??= new T9UIKit());

function ModeTab(props: {
  readonly label: string;
  readonly selected: boolean;
  readonly onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={props.onPress}
      layout={{
        flex: 1,
        minHeight: 40,
        alignItems: "center",
        justifyContent: "center",
      }}
      style={{
        background: props.selected ? theme.primary : undefined,
        cornerRadius: 20,
      }}
    >
      <Text
        fontSize={14}
        fontWeight="medium"
        color={props.selected ? theme.primaryForeground : theme.foreground}
      >
        {props.label}
      </Text>
    </Pressable>
  );
}

function AccountSignInForm() {
  const theme = useTheme();
  const m = useMessages();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"sign-in" | "sign-up">("sign-in");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const canSubmit = email.trim() !== "" && password !== "" && !busy;

  const submit = async () => {
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    const result =
      mode === "sign-in"
        ? await signInWithPassword(email.trim(), password)
        : await signUpWithPassword(email.trim(), password);
    setBusy(false);
    if (result.error) {
      setError(result.error.message);
      return;
    }
    if (result.data.session === null) {
      setError(mNow(msg("Check your email to finish creating the account.")));
      return;
    }
    pendingSignedIn?.();
    uikit().dismissSheet();
  };

  return (
    <ScrollPage paddingTop={24} paddingBottom={32}>
      <View layout={{ gap: 16, paddingLeft: 24, paddingRight: 24 }}>
        <Text fontSize={24} fontWeight="bold" color={theme.foreground}>
          {mode === "sign-in" ? m(msg("Sign in")) : m(msg("Create account"))}
        </Text>
        <Text fontSize={14} color={theme.secondary} numberOfLines={0}>
          {mode === "sign-in"
            ? m(msg("Use your T9.io account to sync chats and models."))
            : m(msg("Create a T9.io account with your email and a password."))}
        </Text>
        <View
          layout={{ flexDirection: "row", padding: 4, gap: 4 }}
          style={{ background: theme.subtle, cornerRadius: 24 }}
        >
          <ModeTab
            label={m(msg("Sign in"))}
            selected={mode === "sign-in"}
            onPress={() => setMode("sign-in")}
          />
          <ModeTab
            label={m(msg("Create account"))}
            selected={mode === "sign-up"}
            onPress={() => setMode("sign-up")}
          />
        </View>
        <Text fontSize={13} fontWeight="medium" color={theme.foreground}>
          {m(msg("Email"))}
        </Text>
        <TextInput
          placeholder={m(msg("Email"))}
          defaultValue={email}
          onTextChanged={(change) => setEmail(change.text)}
          layout={{ height: 48, paddingLeft: 14, paddingRight: 14, borderWidth: 1 }}
          style={{
            background: theme.inputBackground,
            cornerRadius: 16,
            borderColor: theme.inputBorder,
          }}
        />
        <Text fontSize={13} fontWeight="medium" color={theme.foreground}>
          {m(msg("Password"))}
        </Text>
        <TextInput
          placeholder={m(msg("Password"))}
          defaultValue={password}
          onTextChanged={(change) => setPassword(change.text)}
          layout={{ height: 48, paddingLeft: 14, paddingRight: 14, borderWidth: 1 }}
          style={{
            background: theme.inputBackground,
            cornerRadius: 16,
            borderColor: theme.inputBorder,
          }}
        />
        {error === null ? null : (
          <Text fontSize={13} color={theme.danger} numberOfLines={0}>
            {error}
          </Text>
        )}
        <Button
          fullWidth
          tone="primary"
          disabled={!canSubmit}
          label={mode === "sign-in" ? m(msg("Sign in")) : m(msg("Create account"))}
          onPress={() => {
            void submit();
          }}
        />
      </View>
    </ScrollPage>
  );
}

export function presentAccountSignIn(onSignedIn: () => void, onDismiss: () => void): void {
  pendingSignedIn = onSignedIn;
  pendingDismiss = onDismiss;
  if (sheet === undefined) {
    sheet = new ViewController();
    renderRoot(
      <RegistryContext.Provider value={appAtomRegistry}>
        <AccountSignInForm />
      </RegistryContext.Provider>,
      sheet,
    );
  }
  uikit().presentSheet(
    sheet,
    mNow(msg("Sign in")),
    "",
    () => {},
    () => {
      pendingDismiss?.();
      pendingDismiss = undefined;
      pendingSignedIn = undefined;
    },
  );
}
