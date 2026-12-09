// Each character tab's code: its own chunk, fetched when first used (tabs.tsx). Apart from tabs.tsx so a move to a
// character page can start the tab's code before that page is up (nav-pending.tsx). A page reached on the client
// draws its tab through the lazy path, which otherwise asks for the chunk only once the page has mounted: the panel
// then waits with the orb (~350 ms at 360 / CPU x4 after a header search, web profiling 12-10). The server-drawn
// tab (a page opened by its address) is eager and does not come through here.
// The same import() calls tabs.tsx uses: once a chunk has come, the module cache makes another call free.
// Each goes through a one-line re-export (tab-entry/) rather than the tab file itself: the eager forms in tabs.tsx import
// the tab files inline, and the build lists every dynamic import of those files in each route's loadable manifest. Reached
// from the root layout (nav-pending.tsx), a direct import of them put every tab in every route's list, with chunk files the
// build never wrote, and the server drawn tab then preloaded a missing file (404).
export const loadSimulator = () => import("./tab-entry/simulator");
export const loadSpecUp = () => import("./tab-entry/spec-up");
export const loadGuild = () => import("./tab-entry/guild");
export const loadInner = () => import("./tab-entry/inner");
export const loadCombat = () => import("./tab-entry/combat");
export const loadSkills = () => import("./tab-entry/skills");
export const loadArkPassive = () => import("./tab-entry/ark-passive");
export const loadStats = () => import("./tab-entry/stats");
export const loadSiblings = () => import("./tab-entry/siblings");
export const loadEvidence = () => import("./tab-entry/evidence");
export const TAB_CODE: Partial<Record<string, () => Promise<unknown>>> = {
  combat: loadCombat,
  skills: loadSkills,
  arkpassive: loadArkPassive,
  stats: loadStats,
  siblings: loadSiblings,
  evidence: loadEvidence,
  simulator: loadSimulator,
  specup: loadSpecUp,
  guild: loadGuild,
  collectibles: loadInner,
  avatars: loadInner,
};
/** Starts a tab's code; an unknown id does nothing, and a failure is left to the tab itself (it retries on its own). */
export const fetchTabCode = (id: string) =>
  void TAB_CODE[id]?.().catch(() => undefined);
/** The tab a character page address opens: its ?tab=, or 전투 when it has none (the page's own default). */
export const tabOfAddress = (url: URL) =>
  url.searchParams.get("tab") || "combat";
