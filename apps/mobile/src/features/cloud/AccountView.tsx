import { T, useGT } from "gt-react-native";
import { useEffect, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";

import { T9ConnectProfilePage } from "./T9ConnectProfilePage";
import { signInMobile, signOutMobile, signUpMobile, useAuth, useUser } from "./supabaseAuth";

export function AccountView(props: { readonly onClose: () => void }) {
  const { isLoaded, isSignedIn } = useAuth({ treatPendingAsSignedOut: false });
  const { user } = useUser();
  const gt = useGT();
  const [shownSignedIn, setShownSignedIn] = useState<boolean | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"sign-in" | "sign-up">("sign-in");
  const [error, setError] = useState<string | null>(null);
  if (isLoaded && shownSignedIn === null) setShownSignedIn(isSignedIn === true);
  const { onClose } = props;

  useEffect(() => {
    if (shownSignedIn !== null && isLoaded && (isSignedIn === true) !== shownSignedIn) onClose();
  }, [isLoaded, isSignedIn, onClose, shownSignedIn]);

  return (
    <View collapsable={false} className="flex-1 overflow-hidden bg-sheet px-4 py-6">
      {shownSignedIn === null ? null : shownSignedIn ? (
        <View className="flex-1 gap-4">
          <Text className="text-base text-foreground">
            {user?.primaryEmailAddress?.emailAddress ?? user?.id}
          </Text>
          <T9ConnectProfilePage />
          <Pressable
            onPress={() => {
              void signOutMobile();
            }}
          >
            <Text className="text-base text-foreground">
              <T>Sign out</T>
            </Text>
          </Pressable>
        </View>
      ) : (
        <View className="gap-3">
          <Text className="text-lg font-semibold text-foreground">
            {mode === "sign-in" ? <T>Sign in</T> : <T>Create account</T>}
          </Text>
          <TextInput
            className="rounded-md border border-border px-3 py-2 text-foreground"
            autoCapitalize="none"
            keyboardType="email-address"
            placeholder={gt`Email`}
            value={email}
            onChangeText={setEmail}
          />
          <TextInput
            className="rounded-md border border-border px-3 py-2 text-foreground"
            secureTextEntry
            placeholder={gt`Password`}
            value={password}
            onChangeText={setPassword}
          />
          {error === null ? null : <Text className="text-sm text-destructive">{error}</Text>}
          <Pressable
            onPress={() => {
              setError(null);
              const action = mode === "sign-in" ? signInMobile : signUpMobile;
              void action(email, password).then((result) => {
                if (result.error) setError(result.error.message);
              });
            }}
          >
            <Text className="text-base text-foreground">
              {mode === "sign-in" ? <T>Sign in</T> : <T>Create account</T>}
            </Text>
          </Pressable>
          <Pressable onPress={() => setMode(mode === "sign-in" ? "sign-up" : "sign-in")}>
            <Text className="text-sm text-muted-foreground">
              {mode === "sign-in" ? <T>Need an account?</T> : <T>Have an account?</T>}
            </Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}
