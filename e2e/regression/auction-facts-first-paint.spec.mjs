// 회귀(#2369): 경매 입찰가 화면의 '판매하면 받는 골드 · 판매 수수료 · 1인 분배금' 묶음은 첫 HTML이 그 안에서 끊겨도 자리를
// 바꾸지 않는다. 폰 폭(520 이하)에서는 셋째 항목이 줄 전체를 쓰는데, 그 규칙이 '마지막 항목'이어서, 둘째 항목에서 끊기면
// 둘째가 잠시 줄 전체로 그려졌다가 셋째가 오면 오른쪽 칸으로 옮겨 갔다(320 × 1100: 31,1059 257x39 → 167,1004 121x56).
// 이 묶음은 화면 높이 900 아래에 있어 첫 그림 훑기(stats-first-paint-sweep, 높이 900)가 보지 못한다. 그래서 묶음이
// 첫 화면에 들어오는 높이 1100 · 1400에서 모든 시작 태그 직후 · 글자 노드 직후로 잘라 본다.
import { test, expect, gotoReady } from "../support/fixtures.mjs";
import { cutEverywhere } from "../support/first-paint.mjs";

for (const width of [320, 360])
  for (const height of [1100, 1400])
    test(`@A7 ${width}x${height} 경매 입찰가: 첫 HTML이 판매 수수료 묶음 안에서 끊겨도 항목이 자리를 바꾸지 않는다 @regression`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width, height });
      await gotoReady(page, "/tools/auction");
      await page.evaluate(() => document.fonts.ready);
      // The case is real: the group is on the first screen at this height.
      const top = await page.getByText("판매 수수료 5%(1골드 이하 면제)", { exact: true }).evaluate((el) => el.getBoundingClientRect().top);
      expect(top, "판매 수수료 항목이 첫 화면 안").toBeLessThan(height);
      const cut = await cutEverywhere(page, null);
      expect(cut.probed, "잘라 본 곳").toBeGreaterThan(20);
      expect(cut.value > 0 ? [`${cut.value}: ${cut.moved.join(" / ")}`] : [], "움직인 상자").toEqual([]);
    });
