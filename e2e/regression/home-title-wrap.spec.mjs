// 회귀(QA 라이브 11-28 P2-2 · P2-3): 320에서 긴 이벤트 제목('8주년 기념 PC방 PARTY TIME')과 기타 일정의 긴 이름
// ('[습격]프라이겔리-[점령]-[습격]리베르탄')이 '…'로 잘려 끝까지 읽을 수 없었다. 이제 둘째 줄로 넘어가 다 보이고, 첫 화면부터
// 그 자리라 아무것도 움직이지 않는다(흔들림 0). 홈 · /news 이벤트, 홈 기타 일정. 1280에서는 한 줄 그대로(지키는 판).
import { test, expect, expectNoHorizontalOverflow } from "../support/fixtures.mjs";
import { shiftsSince, watchShifts } from "../support/shifts.mjs";

const EVENT = "8주년 기념 PC방 PARTY TIME";
const ROUTE = "[습격]프라이겔리-[점령]-[습격]리베르탄";

/** Whole text drawn (not cut by an ellipsis or clipped) and on how many lines. */
const drawn = (locator) =>
  locator.evaluate((el) => {
    const style = getComputedStyle(el);
    const line = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.2;
    return {
      // Geometry only: the text runs past its box (develop: one line, clipped behind an ellipsis).
      cut: el.scrollWidth > el.clientWidth + 1,
      lines: Math.round(el.getBoundingClientRect().height / line),
    };
  });

for (const width of [320, 1280])
  for (const path of ["/", "/news"])
    test(`${width} ${path}: 긴 이벤트 제목이 잘리지 않는다 @regression`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await watchShifts(page);
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      const title = page.locator("strong", { hasText: EVENT }).first();
      await expect(title).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      const { cut, lines } = await drawn(title);
      expect(cut, "잘림").toBe(false);
      if (width === 320) expect(lines, "줄 수").toBe(2);
      else expect(lines, "줄 수").toBe(1);
      await page.waitForTimeout(800);
      const { all, moved } = await shiftsSince(page);
      expect(all, `흔들림 (${moved})`).toBe(0);
      await expectNoHorizontalOverflow(page);
    });

for (const width of [320, 1280])
  test(`${width} /: 기타 일정의 긴 이름이 잘리지 않는다 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    const others = page.locator("summary", { hasText: "기타 일정" }).first();
    test.skip(!(await others.count()), "오늘 기타 일정 없음");
    await others.click();
    const name = page.locator("strong", { hasText: ROUTE }).first();
    await expect(name).toBeVisible();
    const { cut, lines } = await drawn(name);
    expect(cut, "잘림").toBe(false);
    expect(lines, "줄 수").toBe(width === 320 ? 2 : 1);
    await expectNoHorizontalOverflow(page);
  });
