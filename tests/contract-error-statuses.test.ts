import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { requestAccessorySearch } from "../lib/accessory-search/upstream";
import {
  requestAddCondition,
  requestAlertItems,
  requestConditions,
  requestDeleteCondition,
  requestSubscribe,
  requestUnsubscribe,
  requestVapidKey,
} from "../lib/alerts/model.backend";
import { requestArmoryPage } from "../lib/character/armory-page";
import { requestCollectibleOwnership, requestCollectibleStanding } from "../lib/character/collectible-standing.backend";
import { requestItemTooltips } from "../lib/character/item-tooltips.backend";
import { requestPopular } from "../lib/character/popular";
import { requestPublicSummary } from "../lib/character/public-summary";
import { requestRankHistory } from "../lib/character/rank-history.backend";
import { requestRank } from "../lib/character/rank.backend";
import { requestReceipt } from "../lib/character/receipt.backend";
import {
  requestCardCollection,
  requestCardRefresh,
  requestHistory,
  requestRosterPower,
  requestRosterPowerRefresh,
  requestSiblings,
  requestViews,
} from "../lib/character/related";
import { requestSuggest } from "../lib/character/suggest";
import { requestTitles } from "../lib/character/titles.backend";
import { requestCharacter } from "../lib/character/upstream";
import { requestGemRanking, requestOptions as requestCombatOptions, requestSimulation } from "../lib/combat-power/upstream";
import { requestCritSpeed } from "../lib/crit-speed/upstream";
import { requestNews, requestPatchNotes, requestSchedule } from "../lib/home/upstream";
import {
  requestAccessoryBoard,
  requestAccessoryHistory,
  requestAccessoryListings,
} from "../lib/market/auction-accessories.backend";
import { requestGemBoard, requestGemHistory, requestGemListings, requestGemSkills } from "../lib/market/auction-gems.backend";
import { requestItemMinutes } from "../lib/market/minutes.backend";
import {
  requestBoard,
  requestItemHistory,
  requestItemPrices,
  requestItems,
  requestOptions as requestMarketOptions,
  requestPrices,
  requestQuote,
  requestTabs,
} from "../lib/market/upstream";
import { requestAdvancedPlan, requestPlan, requestSpecialStoneValues } from "../lib/refining/upstream";
import {
  requestSpecUp,
  requestSpecUpDetail,
  requestSpecUpGoal,
  requestSpecUpGoalStep,
  requestSpecUpPath,
  requestSpecUpPathStep,
} from "../lib/spec-up/upstream";
import { requestBestCombatPower } from "../lib/stats/best-combat-power.backend";
import { requestClassBuildCells, requestClassBuildTop, requestClassBuilds } from "../lib/stats/class-builds.backend";
import { requestClassShareTrend } from "../lib/stats/class-share-trend.backend";
import { requestCollectibleRanking } from "../lib/stats/collectible-ranking.backend";
import { requestEmblemEquip } from "../lib/stats/emblem-equip.backend";
import { requestGemLevels } from "../lib/stats/gem-levels.backend";
import { requestGuildDetail } from "../lib/stats/guild-detail.backend";
import { requestGuildRanking } from "../lib/stats/guild-ranking.backend";
import { requestLevelCombatPower } from "../lib/stats/level-combat-power.backend";
import { requestPopularGuilds } from "../lib/stats/popular-guilds.backend";
import { requestPopulation } from "../lib/stats/population.backend";
import { requestEfficiencyRanking, requestRankings } from "../lib/stats/rankings.backend";
import { requestRosterRanking } from "../lib/stats/roster-ranking.backend";
import { requestTitleDates, requestTitleEquip } from "../lib/stats/title-equip.backend";
import { requestStats } from "../lib/stats/upstream";
import { rankingTargets } from "../lib/refining/special";
import { parseCollectibleQuery } from "../lib/stats/collectible-ranking";
import { parseGuildQuery } from "../lib/stats/guild-ranking";
import { parseRosterQuery } from "../lib/stats/roster-ranking";

// Every error status a route's contract declares must reach the browser as that status. A status
// missing from the module's errorCodes turns into a 502 (requestBackend), so a contract 429 lost its
// wait and read as "could not load" (#2456). The contract stays the source of truth: no status is
// passed on unless the contract declares it for that route.
//
// Not passed on: 406 and 415 say the web's own request was malformed at the HTTP level (it always
// sends JSON with Accept: application/json), and 500 says the backend broke. To the visitor these
// are the same as a 502, so they need no entry.
const NOT_PASSED_ON = new Set([406, 415, 500]);

const root = fileURLToPath(new URL("..", import.meta.url));
const ORIGIN = "http://backend.test";

type Operation = { contract: string; method: string; path: string; pattern: RegExp; statuses: number[] };

const escape = (text: string) => text.replace(/[.*+?^$()|[\]\\]/g, "\\$&");

const operations: Operation[] = readdirSync(join(root, "contracts"))
  .filter((file) => file.endsWith(".openapi.json"))
  .flatMap((file) => {
    const contract = JSON.parse(readFileSync(join(root, "contracts", file), "utf8")) as {
      paths?: Record<string, Record<string, { responses?: Record<string, unknown> }>>;
    };
    return Object.entries(contract.paths ?? {}).flatMap(([path, methods]) =>
      Object.entries(methods)
        .filter(([, operation]) => operation.responses)
        .map(([method, operation]) => ({
          contract: file.replace(".openapi.json", ""),
          method: method.toUpperCase(),
          path,
          pattern: new RegExp(`^${path.split(/\{[^}]+\}/).map(escape).join("[^/]+")}$`),
          statuses: Object.keys(operation.responses ?? {})
            .map(Number)
            .filter((status) => status >= 400 && !NOT_PASSED_ON.has(status)),
        })),
    );
  });

type Seen = { method: string; pathname: string };

/** A backend that answers every request with `status` and records what it was asked. */
const answering = (status: number, seen: Seen[]) =>
  (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    seen.push({ method: (init?.method ?? "GET").toUpperCase(), pathname: url.pathname });
    return Response.json(
      { code: "CONTRACT_STATUS_GUARD", message: "guard" },
      { status, headers: { "Retry-After": "30" } },
    );
  }) as typeof fetch;

type Outcome = { ok: boolean; error?: { status: number } };

const SUBSCRIPTION = "3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b";
const TOKEN = "q9Vd2kX4mN7pR1sT5uW8yZ0aB3cE6fH9jL2nP5rS8tU";
const ACCESSORY = { grade: "ANCIENT", role: "DEALER", minQuality: 0 } as const;
const QUOTE_ITEM = {
  itemId: 123,
  requiredQuantity: 250,
  ownedQuantity: 40,
  search: { categoryCode: 50000, itemName: "검증 재료", pageNo: 1 },
};
const SPECIAL = { targets: rankingTargets() };
const BUILDS = { className: "블레이드", activeDays: 30 as const };
const CELLS = { className: "블레이드", characterName: "모험가", activeDays: 7 as const };

// One row per request function, with arguments its own checks accept, so each one reaches the backend.
const ROWS: [string, (fetcher: typeof fetch) => Promise<Outcome>][] = [
  ["requestAccessorySearch", (fetcher) => requestAccessorySearch({ slot: "NECKLACE", grade: "ANCIENT" }, ORIGIN, { fetcher })],
  ["requestVapidKey", (fetcher) => requestVapidKey(ORIGIN, { fetcher })],
  ["requestAlertItems", (fetcher) => requestAlertItems(ORIGIN, { fetcher })],
  [
    "requestSubscribe",
    (fetcher) =>
      requestSubscribe({ endpoint: "https://push.test/abc", keys: { p256dh: "p256dh", auth: "auth" } }, ORIGIN, { fetcher }),
  ],
  ["requestUnsubscribe", (fetcher) => requestUnsubscribe(SUBSCRIPTION, TOKEN, ORIGIN, { fetcher })],
  ["requestConditions", (fetcher) => requestConditions(SUBSCRIPTION, TOKEN, ORIGIN, { fetcher })],
  [
    "requestAddCondition",
    (fetcher) =>
      requestAddCondition(SUBSCRIPTION, TOKEN, { itemId: 6861012, comparator: "AT_OR_ABOVE", price: 100 }, ORIGIN, { fetcher }),
  ],
  ["requestDeleteCondition", (fetcher) => requestDeleteCondition(SUBSCRIPTION, TOKEN, "7", ORIGIN, { fetcher })],
  ["requestArmoryPage", (fetcher) => requestArmoryPage("모험가", ORIGIN, { fetcher })],
  ["requestCollectibleStanding", (fetcher) => requestCollectibleStanding("모험가", ORIGIN, { fetcher })],
  ["requestCollectibleOwnership", (fetcher) => requestCollectibleOwnership("ISLAND_HEART", ORIGIN, { fetcher })],
  ["requestItemTooltips", (fetcher) => requestItemTooltips("모험가", ORIGIN, { fetcher })],
  ["requestPopular", (fetcher) => requestPopular("7d", 10, ORIGIN, { fetcher })],
  ["requestPublicSummary", (fetcher) => requestPublicSummary("모험가", ORIGIN, { fetcher })],
  ["requestRankHistory", (fetcher) => requestRankHistory("모험가", "아만", null, ORIGIN, { fetcher })],
  ["requestRank", (fetcher) => requestRank("모험가", ORIGIN, { fetcher })],
  ["requestReceipt", (fetcher) => requestReceipt("모험가", false, ORIGIN, { fetcher })],
  ["requestSiblings", (fetcher) => requestSiblings("모험가", ORIGIN, { fetcher })],
  ["requestHistory", (fetcher) => requestHistory("모험가", "아만", ORIGIN, { fetcher })],
  ["requestViews", (fetcher) => requestViews("모험가", ORIGIN, { fetcher })],
  ["requestCardCollection", (fetcher) => requestCardCollection("모험가", ORIGIN, { fetcher })],
  ["requestCardRefresh", (fetcher) => requestCardRefresh("모험가", ORIGIN, { fetcher })],
  ["requestRosterPower", (fetcher) => requestRosterPower("모험가", ORIGIN, { fetcher })],
  ["requestRosterPowerRefresh", (fetcher) => requestRosterPowerRefresh("모험가", ORIGIN, { fetcher })],
  ["requestSuggest", (fetcher) => requestSuggest("모험", ORIGIN, { fetcher })],
  ["requestTitles", (fetcher) => requestTitles("모험가", ORIGIN, { fetcher })],
  ["requestCharacter", (fetcher) => requestCharacter("모험가", ORIGIN, { fetcher })],
  [
    "requestSimulation",
    (fetcher) =>
      requestSimulation(
        { characterName: "모험가", changes: [{ kind: "ARK_PASSIVE_POINT", tree: "깨달음", karmaLevel: 30 }] },
        ORIGIN,
        { fetcher, karma: true },
      ),
  ],
  ["requestGemRanking", (fetcher) => requestGemRanking({ characterName: "모험가", grade: "HERO" }, ORIGIN, { fetcher })],
  ["requestCombatOptions", (fetcher) => requestCombatOptions(ORIGIN, { fetcher })],
  ["requestCritSpeed", (fetcher) => requestCritSpeed({ characterName: "모험가" }, ORIGIN, { fetcher })],
  ["requestSchedule", (fetcher) => requestSchedule("2026-10-09", ORIGIN, { fetcher })],
  ["requestNews", (fetcher) => requestNews(8, ORIGIN, { fetcher })],
  ["requestPatchNotes", (fetcher) => requestPatchNotes({ category: "UPDATE", page: 1 }, ORIGIN, { fetcher })],
  ["requestAccessoryBoard", (fetcher) => requestAccessoryBoard(ACCESSORY, ORIGIN, { fetcher })],
  [
    "requestAccessoryListings",
    (fetcher) => requestAccessoryListings(ACCESSORY, { slot: "NECKLACE", levels: ["HIGH"], page: 1 }, ORIGIN, { fetcher }),
  ],
  [
    "requestAccessoryHistory",
    (fetcher) => requestAccessoryHistory(ACCESSORY, { slot: "NECKLACE", levels: ["HIGH"] }, "90d", ORIGIN, { fetcher }),
  ],
  ["requestGemBoard", (fetcher) => requestGemBoard(ORIGIN, { fetcher })],
  ["requestGemListings", (fetcher) => requestGemListings({ kind: "겁화", level: 10, page: 1 }, ORIGIN, { fetcher })],
  ["requestGemSkills", (fetcher) => requestGemSkills(ORIGIN, { fetcher })],
  ["requestGemHistory", (fetcher) => requestGemHistory({ kind: "겁화", level: 10 }, "90d", ORIGIN, { fetcher })],
  ["requestItemMinutes", (fetcher) => requestItemMinutes(66102006, ORIGIN, { fetcher })],
  ["requestMarketOptions", (fetcher) => requestMarketOptions(ORIGIN, { fetcher })],
  ["requestItems", (fetcher) => requestItems(new URLSearchParams("categoryCode=50000"), ORIGIN, { fetcher })],
  [
    "requestQuote",
    (fetcher) => requestQuote({ priceBasis: "CURRENT_MIN_PRICE", items: [QUOTE_ITEM] }, ORIGIN, { fetcher }),
  ],
  ["requestPrices", (fetcher) => requestPrices({ priceBasis: "CURRENT_MIN_PRICE", names: ["운명의 수호석"] }, ORIGIN, { fetcher })],
  ["requestItemPrices", (fetcher) => requestItemPrices({ items: [{ itemId: 66102006, tab: "ENGRAVING_BOOK" }] }, ORIGIN, { fetcher })],
  ["requestTabs", (fetcher) => requestTabs(ORIGIN, { fetcher })],
  ["requestBoard", (fetcher) => requestBoard(new URLSearchParams("tab=ENGRAVING_BOOK&sort=rise"), ORIGIN, { fetcher })],
  ["requestItemHistory", (fetcher) => requestItemHistory("66102006", ORIGIN, { fetcher })],
  [
    "requestPlan",
    (fetcher) => requestPlan({ grade: "UPHWA", equipmentType: "ARMOR", fromStage: 18, toStage: 20 }, ORIGIN, { fetcher }),
  ],
  [
    "requestAdvancedPlan",
    (fetcher) => requestAdvancedPlan({ grade: "UPHWA", equipmentType: "ARMOR", fromStage: 0, toStage: 20 }, ORIGIN, { fetcher }),
  ],
  ["requestSpecialStoneValues", (fetcher) => requestSpecialStoneValues(SPECIAL, ORIGIN, { fetcher })],
  ["requestSpecUp", (fetcher) => requestSpecUp("모험가", null, ORIGIN, { fetcher })],
  ["requestSpecUpGoal", (fetcher) => requestSpecUpGoal("모험가", "12507.5", ORIGIN, { fetcher })],
  ["requestSpecUpPath", (fetcher) => requestSpecUpPath("모험가", "EFFICIENCY", ORIGIN, { fetcher })],
  ["requestSpecUpDetail", (fetcher) => requestSpecUpDetail("모험가", "EQUIPMENT_REFINE:0", ORIGIN, { fetcher })],
  ["requestSpecUpGoalStep", (fetcher) => requestSpecUpGoalStep("모험가", "2", "12507.5", ORIGIN, { fetcher })],
  ["requestSpecUpPathStep", (fetcher) => requestSpecUpPathStep("모험가", "2", "EFFICIENCY", ORIGIN, { fetcher })],
  ["requestStats summary", (fetcher) => requestStats("summary", {}, ORIGIN, { fetcher })],
  ["requestStats classes", (fetcher) => requestStats("classes", {}, ORIGIN, { fetcher })],
  ["requestStats servers", (fetcher) => requestStats("servers", {}, ORIGIN, { fetcher })],
  ["requestStats distribution", (fetcher) => requestStats("distribution", { metric: "ITEM_LEVEL" }, ORIGIN, { fetcher })],
  ["requestBestCombatPower", (fetcher) => requestBestCombatPower({ server: "아만" }, ORIGIN, { fetcher })],
  ["requestClassBuilds", (fetcher) => requestClassBuilds(BUILDS, ORIGIN, { fetcher })],
  ["requestClassBuildTop", (fetcher) => requestClassBuildTop(BUILDS, ORIGIN, { fetcher })],
  ["requestClassBuildCells", (fetcher) => requestClassBuildCells(CELLS, ORIGIN, { fetcher })],
  ["requestClassShareTrend", (fetcher) => requestClassShareTrend(30, ORIGIN, { fetcher })],
  ["requestCollectibleRanking", (fetcher) => requestCollectibleRanking(parseCollectibleQuery(new URLSearchParams()), ORIGIN, { fetcher })],
  ["requestEmblemEquip", (fetcher) => requestEmblemEquip({ server: "카단" }, ORIGIN, { fetcher })],
  ["requestGemLevels", (fetcher) => requestGemLevels({ server: "아만" }, ORIGIN, { fetcher })],
  ["requestGuildDetail", (fetcher) => requestGuildDetail({ serverName: "아만", guildName: "모험단", activeDays: 30 }, ORIGIN, { fetcher })],
  ["requestGuildRanking", (fetcher) => requestGuildRanking(parseGuildQuery(new URLSearchParams()), ORIGIN, { fetcher })],
  ["requestLevelCombatPower", (fetcher) => requestLevelCombatPower({ server: "아만" }, ORIGIN, { fetcher })],
  ["requestPopularGuilds", (fetcher) => requestPopularGuilds({ period: "7d", server: "아만" }, ORIGIN, { fetcher })],
  ["requestPopulation", (fetcher) => requestPopulation("아만", ORIGIN, { fetcher })],
  ["requestRankings", (fetcher) => requestRankings({ metric: "COMBAT_POWER", page: 1 }, ORIGIN, { fetcher })],
  ["requestEfficiencyRanking bracelets", (fetcher) => requestEfficiencyRanking("bracelets", { page: 1 }, ORIGIN, { fetcher })],
  ["requestEfficiencyRanking gems", (fetcher) => requestEfficiencyRanking("gems", { page: 1 }, ORIGIN, { fetcher })],
  ["requestRosterRanking", (fetcher) => requestRosterRanking(parseRosterQuery(new URLSearchParams()), ORIGIN, { fetcher })],
  ["requestTitleDates", (fetcher) => requestTitleDates("아만", ORIGIN, { fetcher })],
  ["requestTitleEquip", (fetcher) => requestTitleEquip({ server: "아만" }, ORIGIN, { fetcher })],
];

/** The contract operation a request went to, by method and path. */
const operationOf = ({ method, pathname }: Seen) =>
  operations.filter((operation) => operation.method === method && operation.pattern.test(pathname));

// No contract for this route yet: nothing to hold it to. Listed so a contract arriving turns this test red.
const NO_CONTRACT = new Set(["requestArmoryPage"]);

for (const [name, call] of ROWS)
  test(`${name}: every error status its contract declares reaches the browser as is`, async () => {
    const seen: Seen[] = [];
    await call(answering(418, seen));
    assert.ok(seen.length > 0, `${name} never reached the backend: fix its arguments in ROWS`);
    const matched = operationOf(seen[0]);
    if (NO_CONTRACT.has(name)) {
      assert.deepEqual(matched, [], `${name} has a contract now: take it off NO_CONTRACT`);
      return;
    }
    assert.ok(matched.length > 0, `${seen[0].method} ${seen[0].pathname} is in no contract`);
    const statuses = [...new Set(matched.flatMap((operation) => operation.statuses))].sort();
    const lost: string[] = [];
    for (const status of statuses) {
      const result = await call(answering(status, []));
      const got = result.ok ? "ok" : result.error?.status;
      if (got !== status) lost.push(`${status} → ${got}`);
    }
    assert.deepEqual(lost, [], `${matched.map((o) => `${o.contract} ${o.method} ${o.path}`).join(", ")}`);
  });

test("every backend path the web calls has a row above", async () => {
  const reached: Seen[] = [];
  for (const [, call] of ROWS) await call(answering(418, reached));
  const walk = (dir: string): string[] =>
    readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) =>
      entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)],
    );
  const missing: string[] = [];
  for (const file of walk("lib").filter((f) => f.endsWith(".ts") && !f.endsWith(".d.ts"))) {
    const source = readFileSync(join(root, file), "utf8");
    for (const [, literal] of source.matchAll(/["'`](\/api\/v1\/[^"'`]*)["'`]/g)) {
      // A template's ${...} is one path segment or a suffix (a query, "/top"): match it loosely.
      const pattern = new RegExp(`^${literal.split(/\$\{[^}]*\}/).map(escape).join("[^/]*")}$`);
      if (!reached.some(({ pathname }) => pattern.test(pathname))) missing.push(`${file}: ${literal}`);
    }
  }
  assert.deepEqual(missing, []);
});
