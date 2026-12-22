import { T, useGT } from "gt-react-native";
import { useEffect, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import type { TextInputInstance } from "react-native";

import { AppText as Text, AppTextInput as TextInput } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { FitSheet } from "../../components/ui/FitSheet";
import { SheetHeader } from "../../components/ui/SheetHeader";
import { T9ConnectProfilePage } from "./T9ConnectProfilePage";
import { signInMobile, signOutMobile, signUpMobile, useAuth, useUser } from "./supabaseAuth";

export function AccountView(props: { readonly onClose: () => void }) {
  const { isLoaded, isSignedIn } = useAuth({ treatPendingAsSignedOut: false });
  const { user } = useUser();
  const gt = useGT();
  const passwordRef = useRef<TextInputInstance>(null);
  const [shownSignedIn, setShownSignedIn] = useState<boolean | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"sign-in" | "sign-up">("sign-in");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (isLoaded && shownSignedIn === null) setShownSignedIn(isSignedIn === true);
  const { onClose } = props;
  const canSubmit = email.trim() !== "" && password !== "" && !busy;

  // oxlint-disable-next-line t9io/no-unreasoned-state-sync -- auth finishes outside this sheet; close it once the signed-in state actually changes
  useEffect(() => {
    if (shownSignedIn !== null && isLoaded && (isSignedIn === true) !== shownSignedIn) onClose();
  }, [isLoaded, isSignedIn, onClose, shownSignedIn]);

  const submit = () => {
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    const action = mode === "sign-in" ? signInMobile : signUpMobile;
    void action(email.trim(), password)
      .then((result) => {
        if (result.error) setError(result.error.message);
      })
      .finally(() => setBusy(false));
  };

  return (
    <FitSheet
      avoidsKeyboard
      header={
        <SheetHeader
          presentation="inline"
          title={
            shownSignedIn ? gt`Account` : mode === "sign-in" ? gt`Sign in` : gt`Create account`
          }
          onClose={onClose}
        />
      }
      footer={
        shownSignedIn ? undefined : (
          <Button
            tone="primary"
            fullWidth
            loading={busy}
            disabled={!canSubmit}
            label={mode === "sign-in" ? gt`Sign in` : gt`Create account`}
            onPress={submit}
          />
        )
      }
    >
      {shownSignedIn === null ? null : shownSignedIn ? (
        <View className="gap-4">
          <Text className="text-base text-foreground">
            {user?.primaryEmailAddress?.emailAddress ?? user?.id}
          </Text>
          <T9ConnectProfilePage />
          <Button
            tone="secondary"
            fullWidth
            label={gt`Sign out`}
            onPress={() => {
              void signOutMobile();
            }}
          />
        </View>
      ) : (
        <View className="gap-5">
          <Text className="text-sm text-foreground-muted">
            {mode === "sign-in" ? (
              <T>Use your T9.io account to sync chats and models.</T>
            ) : (
              <T>Create a T9.io account with your email and a password.</T>
            )}
          </Text>
          <View className="flex-row rounded-full bg-subtle p-1">
            <Pressable
              accessibilityRole="button"
              className={`min-h-11 flex-1 items-center justify-center rounded-full ${mode === "sign-in" ? "bg-primary" : ""}`}
              onPress={() => setMode("sign-in")}
            >
              <Text
                className={`text-sm font-t9-medium ${mode === "sign-in" ? "text-primary-foreground" : "text-foreground"}`}
              >
                <T>Sign in</T>
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              className={`min-h-11 flex-1 items-center justify-center rounded-full ${mode === "sign-up" ? "bg-primary" : ""}`}
              onPress={() => setMode("sign-up")}
            >
              <Text
                className={`text-sm font-t9-medium ${mode === "sign-up" ? "text-primary-foreground" : "text-foreground"}`}
              >
                <T>Create account</T>
              </Text>
            </Pressable>
          </View>
          <View className="gap-1.5">
            <Text className="text-sm font-t9-medium text-foreground">
              <T>Email</T>
            </Text>
            <TextInput
              autoCapitalize="none"
              autoComplete="email"
              autoCorrect={false}
              keyboardType="email-address"
              returnKeyType="next"
              textContentType="emailAddress"
              placeholder={gt`Email`}
              value={email}
              onChangeText={setEmail}
              onSubmitEditing={() => passwordRef.current?.focus()}
            />
          </View>
          <View className="gap-1.5">
            <Text className="text-sm font-t9-medium text-foreground">
              <T>Password</T>
            </Text>
            <TextInput
              ref={passwordRef}
              autoComplete={mode === "sign-in" ? "password" : "new-password"}
              returnKeyType="go"
              secureTextEntry
              textContentType={mode === "sign-in" ? "password" : "newPassword"}
              placeholder={gt`Password`}
              value={password}
              onChangeText={setPassword}
              onSubmitEditing={submit}
            />
          </View>
          {error === null ? null : <Text className="text-sm text-destructive">{error}</Text>}
        </View>
      )}
    </FitSheet>
  );
}
