import {
  emptyOfflineProjectCache,
  type OfflineProjectCache,
} from "@t9.io/client-runtime/offline/project-cache";

const caches = new Map<string, OfflineProjectCache>();

async function cacheFile(projectId: string) {
  const { Directory, File, Paths } = await import("expo-file-system");
  const directory = new Directory(Paths.document, "t9-offline-projects");
  directory.create({ idempotent: true, intermediates: true });
  return new File(directory, `${projectId}.json`);
}

export async function loadOfflineProjectCache(projectId: string): Promise<OfflineProjectCache> {
  const cached = caches.get(projectId);
  if (cached) return cached;
  try {
    const file = await cacheFile(projectId);
    if (file.exists) {
      const parsed = JSON.parse(await file.text()) as OfflineProjectCache;
      caches.set(projectId, parsed);
      return parsed;
    }
  } catch {
    // Fall through to an empty cache.
  }
  const empty = emptyOfflineProjectCache(projectId);
  caches.set(projectId, empty);
  return empty;
}

export async function saveOfflineProjectCache(cache: OfflineProjectCache): Promise<void> {
  caches.set(cache.projectId, cache);
  const { writeFileAtomically } = await import("../lib/atomic-file");
  await writeFileAtomically(await cacheFile(cache.projectId), JSON.stringify(cache));
}
