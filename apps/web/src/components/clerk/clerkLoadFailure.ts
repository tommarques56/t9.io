import { useClerk } from "../../cloud/supabaseAuth";

export function useClerkLoadFailed() {
  return useClerk().status === "error";
}

export function retryClerkLoad() {
  window.location.reload();
}
