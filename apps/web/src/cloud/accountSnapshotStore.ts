import type { AccountSnapshot } from "@t9.io/client-runtime/account/sync";
import { EMPTY_ACCOUNT_SNAPSHOT } from "@t9.io/client-runtime/account/sync";

const SETTINGS_KEY = "t9io:client-settings:v1";
const PREFS_KEY = "t9io:client-preferences:v1";
const LINKED_KEY = "t9io:linked-environments:v1";
const PROJECTS_KEY = "t9io:cloud-projects:v1";

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

export function readLocalAccountSnapshot(): AccountSnapshot {
  const preferences = {
    ...readJson<Record<string, unknown>>(PREFS_KEY, {}),
    theme: window.localStorage.getItem("t9io:theme"),
    ui: window.localStorage.getItem("t9io:ui-state:v1"),
  };
  return {
    settings: readJson(SETTINGS_KEY, {}),
    preferences,
    linkedEnvironments: readJson(LINKED_KEY, []),
    cloudProjects: readJson(PROJECTS_KEY, []),
  };
}

export function writeLocalAccountSnapshot(snapshot: AccountSnapshot): void {
  window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(snapshot.settings));
  window.localStorage.setItem(PREFS_KEY, JSON.stringify(snapshot.preferences));
  window.localStorage.setItem(LINKED_KEY, JSON.stringify(snapshot.linkedEnvironments));
  window.localStorage.setItem(PROJECTS_KEY, JSON.stringify(snapshot.cloudProjects));
  const theme = snapshot.preferences.theme;
  const ui = snapshot.preferences.ui;
  if (typeof theme === "string") window.localStorage.setItem("t9io:theme", theme);
  if (typeof ui === "string") window.localStorage.setItem("t9io:ui-state:v1", ui);
}

export { EMPTY_ACCOUNT_SNAPSHOT };
