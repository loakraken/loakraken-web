// 회귀(#2494, A7): 시세 보드의 첫 HTML이 보드 어디서 끊겨도 먼저 그려진 줄이 움직이지 않는다, 사이트 글꼴로 그린 쪽.
// 대체 글꼴 쪽은 market-rows-cut-fallback, 줄 높이 시험의 전체 설명은 market-rows-face에 있다.
import { test } from "../support/fixtures.mjs";
import { CUT_WIDTHS, expectBoardCutHolds } from "../support/market-rows.mjs";

for (const width of CUT_WIDTHS)
  test(`@A7 ${width} site 시세: 첫 HTML이 보드 어디서 끊겨도 먼저 그려진 줄이 움직이지 않는다 @regression`, async ({ page }) => {
    test.slow();
    await page.setViewportSize({ width, height: 900 });
    await expectBoardCutHolds(page, "site");
  });
