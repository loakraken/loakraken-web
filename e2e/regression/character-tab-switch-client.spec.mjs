// 회귀(#2498): 캐릭터 화면의 탭은 서버를 다시 거치지 않고 주소(replaceState)만 바꿔 넘어간다. 예전에는 탭을 바꿀 때마다
// 서버가 페이지를 다시 그리며 캐릭터를 다시 조회했고, 그 조회가 150ms를 넘기면 페이지 모양이 달라져 캐릭터 화면 전체가
// 새로 만들어졌다. 여기서는 (1) 탭을 바꿔도 서버 렌더·캐릭터 조회가 늘지 않고 패널 요청은 한 번씩인지, (2) 탭을 빠르게
// 연달아 눌러도 마지막 탭에 닿는지, (3) 서버가 미리 넣어 주던 원정대·카드 기록이 이제 패널에서 늦게(800ms) 와도
// 화면이 밀리지 않는지 본다.
import { test, expect, characterPath, gotoReady } from "../support/fixtures.mjs";
import { shiftsDuring, watchShifts } from "../support/shifts.mjs";

const MOCK = `http://127.0.0.1:${process.env.E2E_MOCK_PORT ?? 3201}`;
const searches = async (request, name) => ((await (await request.get(`${MOCK}/__counts`)).json())[name] ?? 0);
// A name no other spec reads, so the mock's count is this test's alone.
const fresh = (prefix) => `${prefix}${test.info().workerIndex}${Date.now().toString(36)}`;
const tabBar = (page) => page.getByRole("navigation", { name: "캐릭터 정보 탭" });
const heading = (page) => page.locator("#character-tab-heading");

test.describe("캐릭터 탭 전환(서버 없이) @regression", () => {
  test.beforeEach(() => test.skip(test.info().project.name !== "desktop-1440", "한 번이면 된다(요청 수)"));

  test("탭을 바꿔도 서버 렌더와 캐릭터 조회는 늘지 않고, 패널 요청은 한 번씩이다", async ({ page, request }) => {
    const name = fresh("탭전환");
    const asks = { siblings: 0, cards: 0, rsc: 0 };
    page.on("request", (r) => {
      const url = r.url();
      if (url.includes("/api/characters/siblings?")) asks.siblings++;
      if (url.includes("/api/characters/card-collection?")) asks.cards++;
      // A server render on the client: the router's payload request. Not the router's prefetches (Next fetches the
      // static part of every link in view, on develop as here; they never ask for the character).
      const headers = r.headers();
      if ((headers["rsc"] === "1" || url.includes("_rsc=")) && headers["next-router-prefetch"] !== "1") asks.rsc++;
    });
    await gotoReady(page, characterPath(name, "skills"));
    const before = await searches(request, name);
    // Each tab waits for its panel's own ask (none for 통계): a quick next click would otherwise leave the tab before
    // its body's code is in, and the panel would never ask.
    for (const [label, path] of [["원정대", "/api/characters/siblings?"], ["전투", "/api/characters/card-collection?"], ["통계", null]]) {
      const link = tabBar(page).getByRole("link", { name: label, exact: true });
      // Bounded: on a build whose switch is a server render the panel never asks, and the counts below say so.
      const asked = path ? page.waitForResponse((r) => r.url().includes(path), { timeout: 10_000 }).catch(() => null) : null;
      await link.click();
      await expect(link).toHaveAttribute("aria-current", "page");
      await expect(heading(page)).toHaveText(`${label} 탭`);
      await asked;
    }
    await page.waitForLoadState("networkidle");
    console.log(`탭 전환 요청: 캐릭터 조회 ${(await searches(request, name)) - before}, ${JSON.stringify(asks)}`);
    expect(await searches(request, name), "탭 전환으로 늘어난 캐릭터 조회").toBe(before);
    expect(asks.rsc, "탭 전환의 서버 렌더 요청").toBe(0);
    expect(asks.siblings, "원정대 요청").toBe(1);
    expect(asks.cards, "카드 기록 요청").toBe(1);
  });

  test("탭을 빠르게 연달아 눌러도 마지막 탭에 닿는다", async ({ page }) => {
    await gotoReady(page, characterPath(fresh("빠른탭"), "combat"));
    const bar = tabBar(page);
    // No wait between the clicks: each lands while the router may still be taking in the one before.
    for (const label of ["스킬", "통계", "아바타", "원정대"]) await bar.getByRole("link", { name: label, exact: true }).click();
    await expect(page).toHaveURL(/\?tab=siblings$/);
    await expect(bar.getByRole("link", { name: "원정대", exact: true })).toHaveAttribute("aria-current", "page");
    await expect(heading(page)).toHaveText("원정대 탭");
    await expect(bar.locator("[aria-current='page']")).toHaveCount(1);
    // And back to 전투 the same way: the address drops ?tab=.
    for (const label of ["통계", "전투"]) await bar.getByRole("link", { name: label, exact: true }).click();
    await expect(page).toHaveURL(/\/character\/[^?]+$/);
    await expect(heading(page)).toHaveText("전투 탭");
  });

  test("ctrl 클릭은 링크 그대로: 새 탭에 그 탭 주소가 열리고, 이 페이지는 그대로다", async ({ page, context }) => {
    await gotoReady(page, characterPath(fresh("새탭"), "combat"));
    const opened = context.waitForEvent("page");
    await tabBar(page).getByRole("link", { name: "스킬", exact: true }).click({ modifiers: ["Control"] });
    const other = await opened;
    // A new tab starts as about:blank and its load state can be that blank document's, so wait for the address itself
    // (PM-프론트 #2501: CI read 'about:blank').
    const first = other.url();
    await other.waitForURL(/\?tab=skills$/);
    console.log(`ctrl 클릭 새 탭: 처음 ${first} → ${new URL(other.url()).search}`);
    await expect(heading(page)).toHaveText("전투 탭");
    await other.close();
  });

  // The roster and the card record came with the server's render of a switch; now their panels ask, here 800 ms late
  // (past the 0.5 s after input that CLS leaves out). What CLS counts (quiet) must stay 0.
  for (const width of [320, 360])
    for (const [label, path] of [["원정대", "/api/characters/siblings?"], ["전투", "/api/characters/card-collection?"]])
      test(`${width}: ${label} 탭으로 넘어가 그 패널의 답이 800ms 늦어도 화면이 밀리지 않는다`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await page.route((url) => url.href.includes(path), async (route) => {
          await new Promise((done) => setTimeout(done, 800));
          await route.continue();
        });
        await watchShifts(page);
        await gotoReady(page, characterPath(fresh("늦은패널"), "skills"));
        const answered = page.waitForResponse((r) => r.url().includes(path));
        const shift = await shiftsDuring(page, () => tabBar(page).getByRole("link", { name: label, exact: true }).click(), 2000);
        await answered;
        console.log(`${width} ${label} 늦은 답: 전체 ${shift.all}, 입력 직후 ${shift.input}, CLS ${shift.quiet} (${shift.moved.slice(0, 400)})`);
        expect(shift.quiet, `${label} 패널이 늦게 와서 밀림 (${shift.moved})`).toBe(0);
      });
});
