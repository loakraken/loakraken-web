// 2부 day on the web without a code change, per tool (WEB_PAUSED_TOOLS, PM 총괄 12-04): official notice 13608 changes
// the base of several tools, and which of them stop for a while is decided on 2부 day from the update note. A listed tool
// shows its title and one line saying why (PausedPage, as REFINING_TOOL), is not indexed, leaves the sitemap and the
// site menu, and its own web routes answer 404, so nothing reaches the api or the official API. Routes other pages also
// use (the market prices) stay open. An empty list changes nothing.

/**
 * What a page the 2부 update changed shows while its switch is off (official notice 13608, PM 총괄 12-01). Here, not in
 * PausedPage: the character page's card panel shows it too, and importing PausedPage there put its header and its CSS
 * module (shared by the tool pages) into the character page, which merged the simulator tab's CSS into the first load.
 */
export const PAUSED_TEXT = "2부 업데이트로 바뀐 기능이라 지금은 보여 드리지 않아요.";

/** Each pausable tool: its page (null: a panel inside the character page) and the title its paused page keeps. */
export const PAUSABLE_TOOLS = {
  "material-quote": { path: "/market/quote", title: "재료 구매 견적" },
  "more-reward": { path: "/tools/more-reward", title: "더보기 손익" },
  "raid-rewards": { path: "/tools/raid-rewards", title: "레이드 보상표" },
  homework: { path: "/tools/homework", title: "숙제 체크" },
  auction: { path: "/tools/auction", title: "경매 입찰가" },
  "abidos-craft": { path: "/tools/abidos-craft", title: "아비도스 제작 손익" },
  "life-energy": { path: "/tools/life-energy", title: "생명의 기운 효율" },
  contribution: { path: "/tools/contribution", title: "기여도 계산기" },
  "shop-exchange": { path: "/tools/shop-exchange", title: "상점 교환 효율" },
  "loa-shop": { path: "/tools/loa-shop", title: "로아샵 효율" },
  // 원정대 카드 기록 (the character page's combat tab and 원정대 > 카드 기록).
  "card-collection": { path: null, title: "원정대 카드 기록" },
} as const satisfies Record<string, { path: string | null; title: string }>;
export type PausableTool = keyof typeof PAUSABLE_TOOLS;
export const PAUSABLE_KEYS = Object.keys(PAUSABLE_TOOLS) as PausableTool[];

// Comma separated, the keys exactly as above (lower case, '-'), spaces around a comma allowed. Anything else (an upper-
// case key, keys split by spaces) is an unknown key: ignored, so a typo pauses nothing rather than the wrong tool.
const keys = (raw: string | null | undefined) =>
  (raw ?? "")
    .split(",")
    .map((key) => key.trim())
    .filter(Boolean);
const known = (key: string): key is PausableTool => Object.hasOwn(PAUSABLE_TOOLS, key);

/** The listed keys the web knows, in its own order, once each. */
export function parsePausedTools(raw: string | null | undefined): PausableTool[] {
  const asked = new Set(keys(raw));
  return PAUSABLE_KEYS.filter((key) => asked.has(key));
}

/** The listed keys the web does not know (ignored; the server warns about them once). */
export function unknownPausedTools(raw: string | null | undefined): string[] {
  return [...new Set(keys(raw))].filter((key) => !known(key));
}

/** The pages of these tools (the sitemap and the site menu leave them out). */
export function pausedPaths(tools: readonly PausableTool[]): string[] {
  return tools.flatMap((tool) => {
    const path = PAUSABLE_TOOLS[tool].path;
    return path ? [path] : [];
  });
}
