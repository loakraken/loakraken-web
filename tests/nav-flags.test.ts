import assert from "node:assert/strict";
import test from "node:test";
import sitemap from "../app/sitemap";
import { GET } from "../app/api/flags/route";
import { HUBS, NAV_SECTIONS, sectionOf } from "../components/site/nav-data";

function withFlag<T>(value: string, run: () => T, name = "CRIT_SPEED_TOOL") {
  const before = process.env[name];
  process.env[name] = value;
  try {
    return run();
  } finally {
    if (before === undefined) delete process.env[name];
    else process.env[name] = before;
  }
}

const paths = () => sitemap().map((entry) => new URL(entry.url).pathname);

test("the sitemap leaves out the crit-speed tool while it is hidden (web #237)", () => {
  assert.ok(withFlag("on", paths).includes("/tools/crit-speed"));
  const hidden = withFlag("off", paths);
  assert.ok(!hidden.includes("/tools/crit-speed"));
  assert.ok(hidden.includes("/tools/refining"));
});

test("the menu's flag answer follows the same switch", async () => {
  assert.equal((await withFlag("off", GET).json()).critSpeed, false);
  assert.equal((await withFlag("on", GET).json()).critSpeed, true);
  const search = NAV_SECTIONS.flatMap((section) => section.search ?? []);
  assert.equal(search.find((link) => link.href === "/tools/crit-speed")?.flag, "critSpeed");
});

test("the combat-power simulator stays findable behind its own flag (사용자 지적 10-11)", async () => {
  assert.equal((await withFlag("off", GET, "COMBAT_POWER_SIM").json()).combatPower, false);
  assert.equal((await withFlag("on", GET, "COMBAT_POWER_SIM").json()).combatPower, true);
  const tools = NAV_SECTIONS.find((section) => section.id === "tools");
  assert.equal(tools?.search?.find((item) => item.href === "/tools/combat-power")?.flag, "combatPower");
  assert.ok(HUBS.growth.tabs.some((tab) => tab.href === "/tools/combat-power" && tab.flag === "combatPower"));
  assert.ok(tools?.match?.includes("/tools/combat-power"));
});

test("the bracelet simulator: one switch for the page list, the menu answer, search, its hub tab and the catalog", async () => {
  const { visibleTools } = await import("../lib/tools/catalog");
  assert.ok(withFlag("on", paths, "BRACELET_SIM").includes("/tools/bracelet"));
  assert.ok(!withFlag("off", paths, "BRACELET_SIM").includes("/tools/bracelet"));
  assert.equal((await withFlag("off", GET, "BRACELET_SIM").json()).braceletSim, false);
  assert.equal((await withFlag("on", GET, "BRACELET_SIM").json()).braceletSim, true);
  const tools = NAV_SECTIONS.find((section) => section.id === "tools");
  assert.equal(tools?.search?.find((item) => item.href === "/tools/bracelet")?.flag, "braceletSim");
  assert.equal(sectionOf("/tools/bracelet"), "tools");
  // Flagged, so last: the tabs on screen never move when it joins.
  assert.deepEqual(HUBS.growth.tabs.at(-1), { label: "팔찌 효과", href: "/tools/bracelet", flag: "braceletSim" });
  const flags = { critSpeed: true, combatPower: true, accessorySearch: true, hellReward: true };
  assert.ok(visibleTools({ ...flags, braceletSim: true }).some((tool) => tool.href === "/tools/bracelet"));
  assert.ok(!visibleTools({ ...flags, braceletSim: false }).some((tool) => tool.href === "/tools/bracelet"));
});

test("the menu lists hubs only (user 11-01); every page left out is a tab of a listed hub and still searchable", () => {
  const rows = (id: string) =>
    NAV_SECTIONS.find((section) => section.id === id)!.groups.flatMap((group) => group.links).filter((link) => link.href);
  assert.deepEqual(rows("market").map((link) => link.href), ["/market"]);
  assert.deepEqual(rows("tools").map((link) => [link.label, link.href]), [
    ["캐릭터 성장", "/tools/refining"],
    ["레이드", "/tools/raid-rewards"],
    ["골드 효율", "/tools/loa-shop"],
  ]);
  // 랭킹 sits under 통계 (user 11-03), a page of its own beside the one /stats row.
  assert.deepEqual(rows("stats").map((link) => link.href), ["/stats", "/rankings"]);
  assert.ok(!rows("character").some((link) => link.href === "/rankings"));
  assert.equal(sectionOf("/rankings"), "stats");
  assert.equal(NAV_SECTIONS.find((section) => section.id === "tools")!.all?.href, "/tools");
  // Each hub row opens the hub's first tab.
  assert.equal(HUBS.market.tabs[0].href, "/market");
  assert.equal(HUBS.growth.tabs[0].href, "/tools/refining");
  assert.equal(HUBS.raid.tabs[0].href, "/tools/raid-rewards");
  assert.equal(HUBS.gold.tabs[0].href, "/tools/loa-shop");
  // Every page that left the menu is a tab of a hub still in it (or a /stats tab), and in the search list.
  const menu = new Set(NAV_SECTIONS.flatMap((section) => section.groups.flatMap((group) => group.links)).map((l) => l.href));
  // A one-page section (소개, user 11-08) is in the menu as its link; parts of that page (#…) count as it.
  const pages = new Set(NAV_SECTIONS.flatMap((section) => (section.link ? [section.link.href.split("#")[0]] : [])));
  // A tab's views (also, e.g. 장신구 매물 검색 inside 장신구) count as that tab.
  const tabs = new Set(
    Object.values(HUBS).flatMap((hub) =>
      menu.has(hub.tabs[0].href) ? hub.tabs.flatMap((t) => [t.href, ...(t.also ?? [])]) : [],
    ),
  );
  for (const link of NAV_SECTIONS.flatMap((section) => section.search ?? []))
    assert.ok(
      menu.has(link.href) || tabs.has(link.href!) || link.href!.startsWith("/stats?tab=") || pages.has(link.href!.split("#")[0]),
      link.href,
    );
  for (const hub of Object.values(HUBS))
    for (const tab of hub.tabs)
      assert.ok(menu.has(tab.href) || NAV_SECTIONS.some((section) => section.search?.some((link) => link.href === tab.href)), `${tab.href} searchable`);
  // 악세 경매 검색 stays under 시세 and marks 시세 as current.
  assert.equal(sectionOf("/market/accessory-search"), "market");
  assert.equal(sectionOf("/market/accessories/search"), "market");
  assert.equal(sectionOf("/tools/auction"), "tools");
});

test("the 레이드 hub names its 지옥 · 나락 tab only while that tab is on (QA v0.3.11)", async () => {
  const { describedLink } = await import("../components/site/nav-data");
  const tools = NAV_SECTIONS.find((section) => section.id === "tools");
  const raid = tools?.groups.flatMap((group) => group.links).find((link) => link.label === "레이드");
  assert.ok(raid);
  assert.ok(!describedLink(raid, {}).description.includes("지옥"));
  assert.ok(!describedLink(raid, { hellReward: false }).description.includes("지옥"));
  assert.equal(describedLink(raid, { hellReward: true }).description, "보상표·더보기 손익·지옥과 나락 보상·경매 입찰가·기여도·컨닝페이퍼");
  assert.ok(HUBS.raid.tabs.some((tab) => tab.href === "/tools/hell-reward" && tab.flag === "hellReward"));
});
