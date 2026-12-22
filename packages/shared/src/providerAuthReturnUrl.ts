import { isPrivateNetworkHost } from "./hostClassification.ts";
import { isLoopbackHost } from "./preview.ts";

const HOSTED_APP_ORIGINS = new Set(["https://app.t9.io", "https://nightly.app.t9.io"]);

export function providerAuthReturnUrl(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    const desktop = ["t9io:", "t9io-dev:"].includes(url.protocol) && url.host === "app";
    const mobile =
      ["t9io:", "t9io-dev:"].includes(url.protocol) &&
      (url.host === "settings" ||
        url.pathname === "/settings" ||
        url.pathname.startsWith("/settings/"));
    const web =
      ["http:", "https:"].includes(url.protocol) &&
      (isLoopbackHost(url.hostname) ||
        isPrivateNetworkHost(url.hostname) ||
        HOSTED_APP_ORIGINS.has(url.origin));
    const allowedPath =
      url.pathname === "/welcome" ||
      url.pathname === "/settings" ||
      url.pathname.startsWith("/settings/") ||
      (mobile &&
        (url.pathname === "/provider-accounts" || url.pathname.startsWith("/provider-accounts/")));
    if (url.username || url.password || (!desktop && !mobile && !web) || !allowedPath)
      return undefined;
    for (const key of Array.from(url.searchParams.keys())) {
      if (
        url.pathname === "/welcome" ||
        !["machine", "project", "checkout", "environmentId", "instanceId"].includes(key)
      ) {
        url.searchParams.delete(key);
      }
    }
    if (url.pathname !== "/welcome" || !/^#agents:[\w-]+$/u.test(url.hash)) url.hash = "";
    return url.toString();
  } catch {
    return undefined;
  }
}
