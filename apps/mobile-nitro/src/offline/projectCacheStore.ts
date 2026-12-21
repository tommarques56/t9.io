import {
  emptyOfflineProjectCache,
  type OfflineProjectCache,
} from "@t9.io/client-runtime/offline/project-cache";

const caches = new Map<string, OfflineProjectCache>();

export async function loadOfflineProjectCache(projectId: string): Promise<OfflineProjectCache> {
  const cached = caches.get(projectId);
  if (cached) return cached;
  try {
    const raw = globalThis.localStorage?.getItem(`t9io.offline.${projectId}`);
    if (raw) {
      const parsed = JSON.parse(raw) as OfflineProjectCache;
      caches.set(projectId, parsed);
      return parsed;
    }
  } catch {
    // Keep going with an empty cache.
  }
  const empty = emptyOfflineProjectCache(projectId);
  caches.set(projectId, empty);
  return empty;
}

export async function saveOfflineProjectCache(cache: OfflineProjectCache): Promise<void> {
  caches.set(cache.projectId, cache);
  try {
    globalThis.localStorage?.setItem(`t9io.offline.${cache.projectId}`, JSON.stringify(cache));
  } catch {
    // Memory cache still holds the edit.
  }
}
