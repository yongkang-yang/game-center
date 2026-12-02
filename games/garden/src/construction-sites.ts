export function activeSites<T>(expansion?: { site?: T | null; parallelSite?: T }): T[] {
  return [expansion?.site, expansion?.parallelSite].filter((site): site is T => site != null);
}
