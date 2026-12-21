import { useClerk } from "../../cloud/supabaseAuth";

export function useT9ConnectAuthPrompt() {
  const clerk = useClerk();
  const openAuthPrompt = () => {
    clerk.openSignIn();
  };
  return { openAuthPrompt };
}
