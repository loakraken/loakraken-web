// Each character tab's code: its own chunk, fetched when first used (tabs.tsx). Apart from tabs.tsx so a move to a
// character page can start the tab's code before that page is up (nav-pending.tsx). A page reached on the client
// draws its tab through the lazy path, which otherwise asks for the chunk only once the page has mounted: the panel
// then waits with the orb (~350 ms at 360 / CPU x4 after a header search, web profiling 12-10). The server-drawn
// tab (a page opened by its address) is eager and does not come through here.
// The same import() calls tabs.tsx uses: once a chunk has come, the module cache makes another call free.
export const loadSimulator = () => import("./simulator-tab");
export const loadSpecUp = () => import("./spec-up-tab");
export const loadGuild = () => import("./guild-tab");
export const loadInner = () => import("./inner");
export const loadCombat = () => import("./combat-tab");
export const loadSkills = () => import("./skills-tab");
export const loadArkPassive = () => import("./ark-passive-tab");
export const loadStats = () => import("./stats-tab");
export const loadSiblings = () => import("./siblings-tab");
export const loadEvidence = () => import("./evidence-tab");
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
