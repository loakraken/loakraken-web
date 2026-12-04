// WEB_PAUSED_TOOLS (2부 day, PM 총괄 12-04): one list switch that pauses tools by key. Strict parse; per key: the page
// leaves the sitemap and the site menu, and the tool's own web routes answer 404 before any backend call.
import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { PAUSABLE_KEYS, PAUSABLE_TOOLS, parsePausedTools, pausedPaths, unknownPausedTools } from "../lib/paused-tools";
import { isToolPaused, pausedTools } from "../lib/tools/flags";
import { HUBS, menuHref, NAV_SECTIONS } from "../components/site/nav-data";
import { menuMatches } from "../lib/search/panel";
import sitemap from "../app/sitemap";
import { GET as flagsGET } from "../app/api/flags/route";

async function withPaused<T>(value: string | undefined, run: () => T | Promise<T>): Promise<T> {
  const before = process.env.WEB_PAUSED_TOOLS;
  if (value === undefined) delete process.env.WEB_PAUSED_TOOLS;
  else process.env.WEB_PAUSED_TOOLS = value;
  try {
    return await run();
  } finally {
    if (before === undefined) delete process.env.WEB_PAUSED_TOOLS;
    else process.env.WEB_PAUSED_TOOLS = before;
  }
}

test("strict parse: exact keys, spaces around commas, unknown keys ignored and listed", () => {
  assert.deepEqual(parsePausedTools(undefined), []);
  assert.deepEqual(parsePausedTools(""), []);
  assert.deepEqual(parsePausedTools(" homework , auction,homework "), ["homework", "auction"]);
  // Upper case, keys split by spaces, the removed 돌파고 page and a typo pause nothing.
  assert.deepEqual(parsePausedTools("HOMEWORK, auction loa-shop, stone, raid-reward"), []);
  assert.deepEqual(unknownPausedTools("HOMEWORK, auction loa-shop, stone, homework"), ["HOMEWORK", "auction loa-shop", "stone"]);
  assert.deepEqual(parsePausedTools(PAUSABLE_KEYS.join(",")), PAUSABLE_KEYS);
  assert.deepEqual(unknownPausedTools(PAUSABLE_KEYS.join(",")), []);
});

test("unknown keys: one console warning per server process", () => {
  const warn = console.warn;
  const said: string[] = [];
  console.warn = (message: string) => said.push(message);
  try {
    assert.deepEqual(pausedTools({ WEB_PAUSED_TOOLS: "homework,typo" }), ["homework"]);
    assert.deepEqual(pausedTools({ WEB_PAUSED_TOOLS: "typo,other" }), []);
  } finally {
    console.warn = warn;
  }
  assert.equal(said.length, 1);
  assert.match(said[0], /WEB_PAUSED_TOOLS: ignored unknown keys typo; accepted: material-quote, /);
});

test("each key pauses only itself", () => {
  for (const key of PAUSABLE_KEYS)
    for (const other of PAUSABLE_KEYS)
      assert.equal(isToolPaused(other, { WEB_PAUSED_TOOLS: key }), other === key, `${key} → ${other}`);
  assert.equal(isToolPaused("homework", {}), false);
});

test("the sitemap and the menu answer leave out exactly the paused pages", async () => {
  const paths = () => sitemap().map((entry) => new URL(entry.url).pathname);
  const all = await withPaused(undefined, paths);
  for (const key of PAUSABLE_KEYS) {
    const path = PAUSABLE_TOOLS[key].path;
    const listed = await withPaused(key, paths);
    const answer = await withPaused(key, async () => (await flagsGET().json()).paused);
    assert.deepEqual(answer, path ? [path] : [], key);
    if (!path) continue;
    assert.ok(all.includes(path), `${path} listed while running`);
    assert.deepEqual(listed, all.filter((p) => p !== path), key);
  }
  assert.deepEqual(await withPaused(undefined, async () => (await flagsGET().json()).paused), []);
  assert.deepEqual(pausedPaths(["card-collection"]), []);
});

test("site menu: a paused tool is left out, a hub's entry opens its first running tab", () => {
  assert.equal(menuHref("/tools/more-reward", {}), "/tools/more-reward");
  assert.equal(menuHref("/tools/homework", { paused: ["/tools/homework"] }), null);
  // 레이드 opens 보상표; with it paused, 더보기 손익.
  assert.equal(HUBS.raid.tabs[0].href, "/tools/raid-rewards");
  assert.equal(menuHref("/tools/raid-rewards", { paused: ["/tools/raid-rewards"] }), "/tools/more-reward");
  // 골드 효율 with every tab paused: left out.
  const gold = HUBS.gold.tabs.map((tab) => tab.href);
  assert.equal(menuHref("/tools/loa-shop", { paused: gold }), null);
  assert.equal(menuHref("/tools/loa-shop", { paused: gold.slice(0, 2) }), "/tools/life-energy");
  // Every pausable page the menu links to is handled (menu links and search entries).
  const menu = NAV_SECTIONS.flatMap((s) => [...(s.search ?? []), ...s.groups.flatMap((g) => g.links)]).map((l) => l.href);
  for (const key of PAUSABLE_KEYS) {
    const path = PAUSABLE_TOOLS[key].path;
    if (path && menu.includes(path) && !Object.values(HUBS).some((h) => h.tabs[0]?.href === path))
      assert.equal(menuHref(path, { paused: [path] }), null, path);
  }
});

test("typed search: a paused tool is not offered", () => {
  assert.ok(menuMatches("숙제", {}).some((hit) => hit.href === "/tools/homework"));
  assert.ok(!menuMatches("숙제", { paused: ["/tools/homework"] }).some((hit) => hit.href === "/tools/homework"));
  assert.ok(!menuMatches("생명의 기운", { paused: ["/tools/life-energy"] }).some((hit) => hit.href === "/tools/life-energy"));
});

// The pages themselves (PausedPage, noindex, 0 calls) are checked in a browser: e2e/byok/paused-tools.spec.mjs.

test("tool-only routes answer 404 while paused, before any backend call", async () => {
  // The routes are server modules: stand in for the "server-only" marker (as post-same-site.test.ts).
  const require = createRequire(import.meta.url);
  require.cache[require.resolve("server-only")] = { exports: {}, loaded: true } as NodeJS.Module;
  const { POST: quote } = await import("../app/api/markets/material-quotes/route");
  const { GET: cards } = await import("../app/api/characters/card-collection/route");
  const { POST: refill } = await import("../app/api/characters/card-collection/refresh/route");
  const fetchBefore = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async () => {
    calls += 1;
    throw new Error("no backend call while paused");
  }) as typeof fetch;
  try {
    const q = await withPaused("material-quote", () =>
      quote(new Request("http://localhost/api/markets/material-quotes", { method: "POST", body: "{}", headers: { "content-type": "application/json" } })),
    );
    assert.equal(q.status, 404);
    const c = await withPaused("card-collection", () => cards(new Request("http://localhost/api/characters/card-collection?characterName=a")));
    assert.equal(c.status, 404);
    const r = await withPaused("card-collection", () =>
      refill(new Request("http://localhost/api/characters/card-collection/refresh?characterName=a", { method: "POST" })),
    );
    assert.equal(r.status, 404);
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = fetchBefore;
  }
});
