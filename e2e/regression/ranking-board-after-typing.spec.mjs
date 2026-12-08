// 회귀(v0.3.21 RC 점검 P2-1): /rankings에서 레벨(또는 길드 이름)을 넣고 300ms 적용 전에 다른 랭킹 종류를 누르면, 그
// 이동이 오는 사이 넣은 값의 늦은 적용이 주소를 바꿔 이동을 덮었다(누른 종류가 사라지고 넣은 값만 주소에 남음). 이제 종류를
// 누르면 아직 적용하지 않은 값은 버리고 누른 종류로 간다.
import { test, expect, gotoReady } from "../support/fixtures.mjs";

const address = (page) => new URL(page.url()).searchParams;

// The widths QA saw it at (390, 1280) are set here, so one project is enough.
test.beforeEach(() => test.skip(test.info().project.name !== "desktop-1440", "너비는 시험 안에서 정한다"));

for (const width of [390, 1280])
for (const { board, open, field, value, param } of [
  { board: "캐릭터", open: "/rankings", field: { role: "textbox", name: "아이템 레벨 이상" }, value: "1680", param: "itemLevelMin" },
  { board: "팔찌", open: "/rankings?type=bracelets", field: { role: "textbox", name: "아이템 레벨 이상" }, value: "1680", param: "itemLevelMin" },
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
