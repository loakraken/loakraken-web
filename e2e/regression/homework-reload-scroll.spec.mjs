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
      await gotoReady(page, "/tools/homework");
      const last = page.getByRole("region", { name: "캐릭26 숙제" });
      await expect(last).toBeAttached();
      const max = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
      expect(max, "숙제가 화면보다 김").toBeGreaterThan(400);
      await page.evaluate((y) => scrollTo(0, y), at(max));
      await frames(page);
      const saved = await page.evaluate(() => scrollY);

      await page.reload();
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
