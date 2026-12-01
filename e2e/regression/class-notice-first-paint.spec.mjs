// 회귀(흔들림 점검 12-01, CI에서 가끔 실패하던 것): 직업 통계의 조건 줄('… 최근 30일 · … 기준 · 공식 통계가 아니에요')은 여러
// 글자 조각으로 그려져, 첫 HTML이 '최근 30'에서 끊기면 '30'이 줄 끝에 들어갔다가 '일'이 오면 한 단어('30일')가 되어 다음
// 줄로 내려갔다. 줄 끝에 걸리는 너비는 글꼴(웹 글꼴이 아직 안 그려진 때)과 숫자에 따라 달라 CI에서만 가끔 걸렸다. 이제 이 줄은
// 다 온 뒤에 한 번에 그린다. 글꼴 · 시각과 상관없이 확인하려고 너비를 바꿔 가며 끊어 본다: 고치기 전 걸리던 띠(368–380px, 4px씩)와
// 양 끝 · 흔한 폰 너비(320 · 360 · 420). 26개 너비를 다 돌던 판(약 180초)은 이 띠에서만 걸렸다.
import { test, expect, gotoReady } from "../support/fixtures.mjs";
import { cutEverywhere } from "../support/first-paint.mjs";

test("직업 통계 조건 줄: 어느 너비에서도 끊겨 온 조각이 줄을 바꾸지 않는다 @regression", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 360, height: 900 });
  await gotoReady(page, `/stats/classes/${encodeURIComponent("바드")}`);
  await page.evaluate(() => document.fonts.ready);
  await expect(page.getByText(/공식 통계가 아니에요/)).toBeVisible();
  const moved = [];
  for (const width of [320, 360, 368, 372, 376, 380, 420]) {
    await page.setViewportSize({ width, height: 900 });
    const cut = await cutEverywhere(page, "p|공식 통계가 아니에요");
    expect(cut.probed, `${width}px: 조각을 끊어 본 수`).toBeGreaterThan(5);
    if (cut.value > 0) moved.push(`${width}px ${cut.value}: ${cut.moved.slice(0, 2).join(" / ")}`);
  }
  expect(moved).toEqual([]);
});
