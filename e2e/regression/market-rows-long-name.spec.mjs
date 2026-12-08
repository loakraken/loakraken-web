// 회귀(#2494, A7; PM 총괄 #2505 P2): 시세 보드의 좁은 줄에서 두 줄을 넘는 이름은 두 줄에서 잘리고(…), 그 줄도 다른 줄과
// 불러오는 줄과 같은 높이다. 두 글꼴 모두. 읽히는 이름은 전체다. 목의 이름은 모두 두 줄 안이라 첫 줄의 이름을 페이지에서
// 긴 이름으로 바꾼다. 줄 높이 시험의 전체 설명은 market-rows-face에 있다.
import { test, expect, gotoReady } from "../support/fixtures.mjs";
import { drawnFace } from "../support/fonts.mjs";
import { ROWS, useBlockedFont, drawSiteFont } from "../support/market-rows.mjs";

const LONG = "아주 긴 이름의 시험용 품목 상급 아비도스 융화 재료 묶음 선택 상자";
for (const face of ["site", "fallback"])
  test.describe(`${face} 글꼴 긴 이름`, () => {
    test.use({ allowConsoleErrors: face === "fallback" });
    for (const width of [861, 1020])
      test(`@A7 ${width} ${face} 시세: 두 줄을 넘는 이름은 두 줄에서 잘리고 줄 높이는 그대로 @regression`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        const errors = face === "fallback" ? await useBlockedFont(page) : [];
        await gotoReady(page, "/market");
        const rows = page.locator(ROWS);
        await expect(rows.first()).toBeVisible();
        if (face === "site") expect(await drawSiteFont(page), "사이트 글꼴 준비").toBe(true);
        else expect(await drawnFace(page), "맞추지 않은 시스템 글꼴").toBe("untuned");
        const seen = await rows.first().evaluate(async (button, long) => {
          const strong = button.querySelector("strong");
          const text = [...strong.childNodes].find((n) => n.nodeType === Node.TEXT_NODE && n.textContent.trim());
          text.textContent = long;
          await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
          const leading = Number(getComputedStyle(document.documentElement).getPropertyValue("--leading-body"));
          return {
            skeleton: Math.round(20 + 54 * leading),
            cut: strong.scrollHeight > strong.clientHeight + 1,
            heights: [...button.closest("ul").querySelectorAll(":scope > li > button")].map((b) => Math.round(b.getBoundingClientRect().height)),
          };
        }, LONG);
        expect(seen.cut, "긴 이름은 두 줄에서 잘림").toBe(true);
        expect(new Set(seen.heights).size, `줄 높이가 모두 같음 (${seen.heights})`).toBe(1);
        expect(seen.heights[0], "불러오는 줄과 같은 높이").toBe(seen.skeleton);
        await expect(rows.first(), "읽히는 이름은 전체").toHaveAccessibleName(new RegExp(LONG));
        expect(errors, "글꼴 파일 말고 콘솔 오류 없음").toEqual([]);
      });
  });
