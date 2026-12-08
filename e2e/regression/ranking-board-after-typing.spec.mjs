// 회귀(v0.3.21 RC 점검 P2-1): /rankings에서 레벨(또는 길드 이름)을 넣고 300ms 적용 전에 다른 랭킹 종류를 누르면, 그
// 이동이 오는 사이 넣은 값의 늦은 적용이 주소를 바꿔 이동을 덮었다(누른 종류가 사라지고 넣은 값만 주소에 남음). 이제 종류를
// 누르면 아직 적용하지 않은 값은 버리고 누른 종류로 간다. 종류 말고 다른 곳(머리글의 홈 링크)을 눌러도 같았다: 이제 칸을
// 떠날 때 넣은 값을 바로 적용하므로, 누른 곳으로 가는 이동이 그 뒤에 와서 이긴다.
import { test, expect, gotoReady } from "../support/fixtures.mjs";

const address = (page) => new URL(page.url()).searchParams;

// The widths QA saw it at (390, 1280) are set here, so one project is enough.
test.beforeEach(() => test.skip(test.info().project.name !== "desktop-1440", "너비는 시험 안에서 정한다"));

const LEVEL = { role: "textbox", name: "아이템 레벨 이상" };

for (const width of [390, 1280])
for (const { board, open, field, value, param } of [
  { board: "캐릭터", open: "/rankings", field: LEVEL, value: "1680", param: "itemLevelMin" },
  // The character board's guild name (only with a server).
  { board: "캐릭터(길드)", open: `/rankings?server=${encodeURIComponent("루페온")}`, field: { role: "textbox", name: "길드" }, value: "길드", param: "guild" },
  { board: "팔찌", open: "/rankings?type=bracelets", field: LEVEL, value: "1680", param: "itemLevelMin" },
  { board: "길드", open: "/rankings?type=guilds", field: { role: "searchbox", name: "길드 찾기" }, value: "길드", param: "guild" },
])
  test(`${width}: ${board} 랭킹: 값을 넣고 적용 전에 원정대를 누르면 원정대로 간다 @regression`, async ({ page }) => {
    // The page's timers move only when the test moves them, and the move to 원정대 is held until the late apply has
    // had its time: the order QA saw at ~250 ms (click, then the apply while the move is on its way) on every run.
    await page.setViewportSize({ width, height: 900 });
    await page.clock.install();
    await gotoReady(page, open);
    let release;
    const held = new Promise((resolve) => (release = resolve));
    let asked = false;
    await page.route(
      (url) => url.pathname === "/rankings" && url.searchParams.get("type") === "roster",
      async (route) => {
        if (route.request().headers()["rsc"] === "1") {
          asked = true;
          await held;
        }
        await route.continue();
      },
    );
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1_000));
    await page.getByRole(field.role, { name: field.name }).fill(value);
    await page.clock.runFor(250);
    await page.getByRole("tab", { name: "원정대" }).click();
    await expect.poll(() => asked, { message: "원정대로 가는 요청" }).toBe(true);
    // The typed value's 300 ms comes while the move is on its way.
    await page.clock.runFor(500);
    release();
    await page.clock.resume();
    await expect(page.getByRole("tab", { name: "원정대", selected: true })).toBeVisible();
    await expect.poll(() => address(page).get("type")).toBe("roster");
    expect(address(page).get(param), "버린 값").toBeNull();
    await expect(page.getByRole("form", { name: "원정대 랭킹 조건" })).toBeVisible();
  });

// Not a board tab: a link elsewhere on the page (the header's home link), clicked inside the 300 ms.
for (const width of [390, 1280])
  test(`${width}: 캐릭터 랭킹: 값을 넣고 적용 전에 머리글의 홈 링크를 누르면 홈으로 간다 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.clock.install();
    // Every ask for the home's page data is held from the start, its prefetch too: the move is on its way (not
    // already done from a prefetch) when the late apply would come.
    let release;
    const held = new Promise((resolve) => (release = resolve));
    await page.route(
      (url) => url.pathname === "/",
      async (route) => {
        if (route.request().headers()["rsc"] === "1") await held;
        await route.continue();
      },
    );
    // Not gotoReady: its network-idle wait never ends while the home link's prefetch is held (a production server
    // prefetches a link in view). The board is ready when the page has woken and the field takes input.
    await page.goto("/rankings");
    await page.waitForFunction(() => window.__lkHydrated);
    await expect(page.getByRole(LEVEL.role, { name: LEVEL.name })).toBeEditable();
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1_000));
    await page.getByRole(LEVEL.role, { name: LEVEL.name }).fill("1680");
    await page.clock.runFor(250);
    await page.getByRole("link", { name: "LOAKraken 홈" }).click();
    // Where the typed value's 300 ms would come while the move is on its way.
    await page.clock.runFor(500);
    release();
    await page.clock.resume();
    await expect.poll(() => new URL(page.url()).pathname, { message: "누른 홈으로" }).toBe("/");
    await expect(page.getByRole("heading", { level: 1, name: "로스트아크 캐릭터 검색" })).toBeAttached();
  });
