// web #2017 CI on WebKit (React #418 on the character page): the Korean day period written by our own code, so the
// first client render matches the server HTML on WebKit too. Real WebKit plus the 'AM' engine of that CI build
// (support/day-period.mjs); a hydration error fails the fixture's console check. Only the opt-in 'webkit-phone' project
// runs this folder (E2E_WEBKIT=1, the CI job 'e2e webkit').
import { test, expect, characterPath, gotoReady } from "../support/fixtures.mjs";
import { fakeEnglishDayPeriod } from "../support/day-period.mjs";

test("캐릭터 화면: 시각이 서버 HTML과 같아 하이드레이션 오류가 없다(WebKit, 'AM' 엔진 포함) @webkit", async ({ page }) => {
  await fakeEnglishDayPeriod(page);
  await gotoReady(page, characterPath("상세"));
  await expect(page.getByText(/\d+월 \d+일 (오전|오후) \d+:\d\d/).first()).toBeVisible();
  await expect(page.getByText(/\d+월 \d+일 (AM|PM) \d+:\d\d/)).toHaveCount(0);
  await page.waitForTimeout(500);
});

test("캐릭터 화면: 시각이 서버 HTML과 같아 하이드레이션 오류가 없다(WebKit 그대로) @webkit", async ({ page }) => {
  await gotoReady(page, characterPath("상세"));
  await expect(page.getByText(/\d+월 \d+일 (오전|오후) \d+:\d\d/).first()).toBeVisible();
  await page.waitForTimeout(500);
});
