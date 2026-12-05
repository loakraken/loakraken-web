// 회귀(web #2378): 숙제 체크를 내린 채 새로고침하면, 저장된 숙제를 읽기 전의 짧은 화면 위에 스크롤이 되살아나
// 맨 아래 사이트 정보가 보였다가 숙제가 그려지며 밀려났다(320 · 390에서 0.18). 스크롤도 짧은 화면 끝에서 멈췄다.
// 이제 위 · 가운데 · 끝 어디서 새로고침해도 흔들림 0이고, 숙제가 그려진 뒤 내린 자리로 돌아온다.
import { test, expect, gotoReady } from "../support/fixtures.mjs";
import { watchShifts, shiftsSince } from "../support/shifts.mjs";

/** 26 characters saved before the page loads (no raids), kept across the reload. */
const seed = (page) =>
  page.addInitScript(() => {
    const KST = 9 * 3600_000;
    const now = Date.now();
    const kst = new Date(now + KST);
    const day = (kst.getUTCDay() + 7 - 3) % 7;
    let week = Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate() - day, 6) - KST;
    if (week > now) week -= 7 * 86400_000;
    const characters = Array.from({ length: 26 }, (_, i) => ({
      name: `캐릭${String(i + 1).padStart(2, "0")}`,
      server: "시험서버",
      className: "블레이드",
      itemLevel: 1700 - i,
      gold: i < 6,
      raids: [],
    }));
    if (!localStorage.getItem("loakraken-homework"))
      localStorage.setItem("loakraken-homework", JSON.stringify({ version: 1, week, characters }));
  });

const frames = (page) => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));

/**
 * Finds the 숙제 체크 page's own code (the chunk with its hero copy) as the page loads, so a reload can hold it
 * (codex #2383 P3-2): with it held, the loading shell is always what the browser restores the scroll on, as
 * on a slow connection, instead of a race with a warm chunk. Call before the first load.
 */
function findChunk(page) {
  let url = null;
  page.on("response", async (response) => {
    if (url || !/\/_next\/static\/chunks\/.*\.js(\?|$)/.test(response.url())) return;
    const text = await response.text().catch(() => "");
    if (text.includes("원정대 주간 레이드와 골드")) url = response.url();
  });
  return async () => {
    await expect.poll(() => url, { message: "숙제 체크 코드 조각" }).not.toBeNull();
    return url;
  };
}

/** Holds that chunk from now on; `release()` lets it through. */
async function holdChunk(page, url) {
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  await page.route(url, async (route) => {
    await gate;
    await route.continue();
  });
  return release;
}

/** Reloads with the page's code held until the loading shell has been painted. */
async function reloadHeld(page, url) {
  const release = await holdChunk(page, url);
  await page.reload({ waitUntil: "commit" });
  await expect(page.getByText("숙제 체크를 불러오고 있어요.")).toBeVisible();
  await frames(page);
  release();
}

for (const width of [320, 390, 1440]) {
  for (const [spot, at] of [
    ["위", () => 0],
    ["가운데", (max) => Math.round(max / 2)],
    ["끝", (max) => max],
  ]) {
    test(`${width}: ${spot}에서 새로고침 → 흔들림 0, 스크롤은 내린 자리로 @regression`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await seed(page);
      await watchShifts(page);
      const chunk = findChunk(page);
      await gotoReady(page, "/tools/homework");
      const last = page.getByRole("region", { name: "캐릭26 숙제" });
      await expect(last).toBeAttached();
      const max = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
      expect(max, "숙제가 화면보다 김").toBeGreaterThan(400);
      await page.evaluate((y) => scrollTo(0, y), at(max));
      await frames(page);
      const saved = await page.evaluate(() => scrollY);

      await reloadHeld(page, await chunk());
      await expect(last).toBeAttached();
      await frames(page);
      const shifts = await shiftsSince(page);
      expect.soft(shifts.all, `새로고침 흔들림: ${shifts.moved}`).toBe(0);
      await expect.poll(() => page.evaluate(() => Math.round(scrollY)), { message: "되살린 스크롤" }).toBe(Math.round(saved));
      // Held there: nothing moves the page after it came back.
      await frames(page);
      expect(await page.evaluate(() => Math.round(scrollY)), "돌아온 뒤 그대로").toBe(Math.round(saved));
      const after = await shiftsSince(page);
      expect(after.all, `돌아온 뒤 흔들림: ${after.moved}`).toBe(0);
    });
  }
}

// codex #2383 P2: leaving inside the site while the page's code is still coming left the browser's restore off
// ("manual") and the spot behind. Entries pushed after copy that mode, so Back / Forward stopped restoring the
// scroll on every page until a full load, and coming back to 숙제 체크 jumped to the old spot.
test("320: 새로고침 중(코드를 기다리는 동안) 홈으로 옮기면 → 뒤로 · 앞으로의 스크롤 되살리기가 그대로 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await seed(page);
  const chunk = findChunk(page);
  await gotoReady(page, "/tools/homework");
  const last = page.getByRole("region", { name: "캐릭26 숙제" });
  await expect(last).toBeAttached();
  await page.evaluate(() => scrollTo(0, Math.round((document.documentElement.scrollHeight - innerHeight) / 2)));
  await frames(page);
  expect(await page.evaluate(() => scrollY), "숙제 가운데").toBeGreaterThan(400);

  const release = await holdChunk(page, await chunk());
  await page.reload({ waitUntil: "commit" });
  await expect(page.getByText("숙제 체크를 불러오고 있어요.")).toBeVisible();
  await page.waitForFunction(() => window.__lkHydrated);
  await page.getByRole("link", { name: "LOAKraken 홈" }).click();
  await expect(page).toHaveURL(/\/$/);
  release();
  await expect.poll(() => page.evaluate(() => history.scrollRestoration), { message: "되살리기를 브라우저에 돌려줌" }).toBe("auto");

  const max = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  expect(max, "홈이 화면보다 김").toBeGreaterThan(200);
  const spot = Math.min(600, max);
  await page.evaluate((y) => scrollTo(0, y), spot);
  await frames(page);

  // The unused spot is gone, so coming back inside the site does not send the page there again (the browser
  // restores that entry as it does any other).
  expect(await page.evaluate(() => window.__hwScroll), "쓰지 않은 자리 지움").toBeUndefined();
  await page.goBack();
  await expect(page).toHaveURL(/\/tools\/homework$/);
  await expect(last).toBeAttached();
  await expect.poll(() => page.evaluate(() => history.scrollRestoration), { message: "숙제 체크 항목도 되살리기 켜짐" }).toBe("auto");

  // Forward to the home: the browser restores where it was.
  await page.goForward();
  await expect(page).toHaveURL(/\/$/);
  await expect.poll(() => page.evaluate(() => Math.round(scrollY)), { message: "홈 스크롤 되살림" }).toBe(spot);
});
