import { msg } from "gt-i18n";

export type AccountSessionSnapshot = {
  readonly signedIn: boolean;
  readonly accountId: string | null;
  readonly email: string | null;
  readonly accessToken: string | null;
};

export const GUEST_ACCOUNT: AccountSessionSnapshot = {
  signedIn: false,
  accountId: null,
  email: null,
  accessToken: null,
};

export const CLOUD_SERVICE_LOGIN_MESSAGE = msg(
  "Sign in to use cloud folders, Drive, cloud editing, tunnels, and hosted models.",
);

export function accountRequiredForStorage(
  storage: "local" | "cloud" | "google-drive" | "icloud" | "dropbox" | "microvm",
): boolean {
  return storage !== "local";
}
