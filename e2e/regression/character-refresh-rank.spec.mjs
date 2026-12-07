// 회귀(web #2501, PM 총괄 12-08): 탭을 바꿀 때 서버를 다시 거치지 않게 되어, 열린 화면이 새 순위를 받는 길은 '갱신'이다.
// 갱신 한 번에 캐릭터 1번과 순위 1번을 묻고(탭 전환은 둘 다 0번), 순위를 다시 묻다 실패하면 이전 순위가 그대로이며
// 새 오류 문장이 없고, 캐릭터 갱신은 그대로 끝난다. 이름은 시험마다 새로 만든다(목 서버가 이름별로 센다).
import { test, expect, characterPath, gotoReady } from "../support/fixtures.mjs";

const CHARACTER = "/api/characters";
const RANK = "/api/characters/rank";

/** Counts the page's character and rank asks from now on. */
function countAsks(page) {
  const asks = { character: 0, rank: 0 };
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (path === CHARACTER) asks.character++;
    if (path === RANK) asks.rank++;
  });
  return asks;
}

const freshName = (testInfo, tag) => `갱신순위${tag}${testInfo.workerIndex}${testInfo.repeatEachIndex}${Date.now()}`;
const refreshButton = (page) => page.getByRole("button", { name: "갱신", exact: true });
const done = (page) => page.getByText("갱신이 완료됐어요.", { exact: true });

test("갱신 한 번에 캐릭터와 순위를 한 번씩 묻고, 탭을 바꿀 때는 둘 다 묻지 않는다 @regression", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 360, height: 900 });
  const name = freshName(testInfo, "수");
  await gotoReady(page, characterPath(name));
  const asks = countAsks(page);
  const tabs = page.getByRole("navigation", { name: "캐릭터 정보 탭" });
  for (const label of ["스킬", "전투"]) {
    const link = tabs.getByRole("link", { name: label, exact: true });
    await link.click();
    await expect(link).toHaveAttribute("aria-current", "page");
  }
  await page.waitForTimeout(500);
  expect(asks, "탭 전환").toEqual({ character: 0, rank: 0 });

  // The rank answer held 3 s: the refresh ends without waiting for it.
  let rankIn = false;
  await page.route((url) => url.pathname === RANK, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 3_000));
    await route.continue();
  });
  const rankAnswered = page.waitForResponse((r) => new URL(r.url()).pathname === RANK).then(() => (rankIn = true));
  await refreshButton(page).click();
  await expect(done(page)).toBeAttached();
  expect(rankIn, "갱신 완료가 순위 답을 기다림").toBe(false);
  await rankAnswered;
  await page.waitForTimeout(500);
  expect(asks, "갱신 한 번").toEqual({ character: 1, rank: 1 });
});

test.describe("순위 실패", () => {
  // The failed ask is logged by the browser (a 500); the page itself shows nothing new.
  test.use({ allowConsoleErrors: true });

  test("갱신 때 순위를 다시 묻다 실패하면 이전 순위가 그대로이고 오류 문장이 없으며, 캐릭터 갱신은 끝난다 @regression", async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 360, height: 900 });
    const name = freshName(testInfo, "실패");
    await gotoReady(page, characterPath(name));
    const row = page.getByRole("region", { name: `${name} 캐릭터 요약` }).locator("p[class*=bannerRank]");
    const panel = page.getByRole("region", { name: "순위", exact: true });
    await expect(row.getByRole("button")).toBeVisible();
    const before = { row: await row.textContent(), panel: await panel.textContent() };

    let failed = 0;
    await page.route((url) => url.pathname === RANK, async (route) => {
      failed++;
      await route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ success: false, error: { code: "INTERNAL_ERROR", message: "x" } }) });
    });
    const rankAnswered = page.waitForResponse((r) => new URL(r.url()).pathname === RANK);
    await refreshButton(page).click();
    await expect(done(page)).toBeAttached();
    await rankAnswered;
    await page.waitForTimeout(500);

    expect(failed, "순위를 다시 물음").toBe(1);
    expect({ row: await row.textContent(), panel: await panel.textContent() }, "배너와 순위 패널의 글").toEqual(before);
    // No alert of the page's own (Next's route announcer is an alert too, always there).
    await expect(page.locator("[role=alert]:not(#__next-route-announcer__)")).toHaveCount(0);
  });
});
