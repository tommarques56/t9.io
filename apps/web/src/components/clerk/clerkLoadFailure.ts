export function useClerkLoadFailed() {
  // The Supabase auth shim has no failed-load status; a broken load surfaces as a missing session.
  return false;
}

export function retryClerkLoad() {
  window.location.reload();
}
