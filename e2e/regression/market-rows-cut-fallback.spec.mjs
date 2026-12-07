// 회귀(#2494, A7): 시세 보드의 첫 HTML이 보드 어디서 끊겨도 먼저 그려진 줄이 움직이지 않는다, 사이트 글꼴 파일이 오지 않아
// 맞추지 않은 대체 글꼴로 그린 쪽. 막은 글꼴 파일의 오류만 허용하고 다른 콘솔 오류는 따로 모아 없음을 본다.
// 사이트 글꼴 쪽은 market-rows-cut-site, 줄 높이 시험의 전체 설명은 market-rows-face에 있다.
import { test } from "../support/fixtures.mjs";
import { CUT_WIDTHS, expectBoardCutHolds, useBlockedFont } from "../support/market-rows.mjs";

test.use({ allowConsoleErrors: true });

for (const width of CUT_WIDTHS)
  test(`@A7 ${width} fallback 시세: 첫 HTML이 보드 어디서 끊겨도 먼저 그려진 줄이 움직이지 않는다 @regression`, async ({ page }) => {
    test.slow();
    await page.setViewportSize({ width, height: 900 });
    const errors = await useBlockedFont(page);
    await expectBoardCutHolds(page, "fallback", errors);
  });
