function isLoopbackHostname(hostname: string): boolean {
  return hostname === "127.0.0.1" || hostname === "localhost" || hostname === "[::1]";
}

function isBareOrigin(url: URL): boolean {
  return (
    url.username.length === 0 &&
    url.password.length === 0 &&
    url.search.length === 0 &&
    url.hash.length === 0 &&
    /^\/+$/u.test(url.pathname)
  );
}

export function normalizeSecureRelayUrl(value: string): string | null {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" || !isBareOrigin(url)) {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}

/** HTTPS origins, plus HTTP loopback for local Docker (Supabase, relay). */
export function normalizeCloudPublicUrl(value: string): string | null {
  const secure = normalizeSecureRelayUrl(value);
  if (secure !== null) return secure;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "http:" || !isLoopbackHostname(url.hostname) || !isBareOrigin(url)) {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}

export function isSecureRelayUrl(value: string): boolean {
  return normalizeSecureRelayUrl(value) !== null;
}
