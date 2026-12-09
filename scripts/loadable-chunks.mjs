// Reads the build's per-route react-loadable-manifest.json lists (next/dynamic: the files a server-drawn dynamic part
// names, so the page asks for them early). Every file a list names must be one the build wrote: a list that names a
// missing file makes the page ask for it, a 404 in the browser console (#2610: a root-layout import of the character
// tabs made the build list them on every route, each with one file it never wrote).

/**
 * @param {{ route: string, manifest: Record<string, { files?: string[] }> }[]} routes  one manifest per route
 * @param {(file: string) => boolean} written  whether the build wrote this file (a path under .next, as listed)
 * @returns {{ counts: { route: string, entries: number }[], missing: { route: string, entry: string, file: string }[],
 *   unreadable: "no-manifests" | "no-files" | null }}
 *   unreadable: the build is not in the shape this check reads, so nothing was checked (a Next or Turbopack upgrade
 *   that moves the lists or drops their file names). A check with nothing to read must not pass.
 */
export function loadableReport(routes, written) {
  const counts = [];
  const missing = [];
  let entryCount = 0;
  let fileCount = 0;
  for (const { route, manifest } of routes) {
    const entries = Object.entries(manifest);
    counts.push({ route, entries: entries.length });
    entryCount += entries.length;
    for (const [entry, { files = [] }] of entries)
      for (const file of files) {
        fileCount += 1;
        if (!written(file)) missing.push({ route, entry, file });
      }
  }
  const unreadable =
    routes.length === 0
      ? "no-manifests"
      : entryCount > 0 && fileCount === 0
        ? "no-files"
        : null;
  return { counts, missing, unreadable };
}
