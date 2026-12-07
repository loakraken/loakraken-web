// 회귀(#2494, A7; #2491 CI의 header-late-part 901 시세): 첫 로드에서 시세 보드 줄의 아이콘이 내려갔다(644→662, 첫 그림 뒤
// 193ms). 사이트 글꼴(display: optional)이 오기 전에는 대체 글꼴로 배치하고, 글꼴이 오면 다시 배치한다. 보드 칸이 좁은
// 폭(두 칸 861~1000쯤, 한 칸 421~470쯤: 이름 칸 140~200px)에서는 이름과 '전일 평균 · 거래량' 줄이 글꼴의 글자 폭에 따라
// 한 줄 또는 두 줄이 되어, 줄 높이가 74→111px로 바뀌었다. 이제 보드 칸이 420px 이하이면 줄마다 높이를 미리 잡은 좁은 줄
// (폰: 부분마다 한 줄, 421 이상: 이름과 가격이 두 줄을 같이 쓰고 보조 줄은 줄 전체 폭에 한 줄씩)이라, 줄의 높이와 아이콘
// 자리는 글꼴과 상관없다. 421 이상의 좁은 줄은 100px 이하로 모두 같은 높이다(폰 줄 175px의 빈 줄, #2494 후속).
// 같은 줄의 다른 시험: market-rows-cut-site · market-rows-cut-fallback(첫 HTML 끊김), market-rows-press(정렬 · 티어),
// market-rows-long-name(긴 이름). CI 묶음이 나눠 갖도록 파일을 나눴다(공통: support/market-rows.mjs).
import { test, expect } from "../support/fixtures.mjs";
import { drawnFace, useUntunedSystemFace } from "../support/fonts.mjs";
import { ROWS, WIDTHS, heights, measure, drawSiteFont } from "../support/market-rows.mjs";

for (const width of WIDTHS)
  test(`@A7 ${width} 시세: 사이트 글꼴이 늦게 와도 보드 줄의 높이와 아이콘 자리는 그대로 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    let release;
    const gate = new Promise((resolve) => (release = resolve));
    // A face of other widths first (the untuned system stack: the matched fallbacks draw near the site font's widths
    // on purpose, and CI's Linux face cannot be drawn here), the site font file held back until the rows are measured.
    await useUntunedSystemFace(page);
    await page.route(/\.woff2(\?|$)/, async (route) => {
      await gate;
      await route.continue();
    });
    // Not gotoReady: its network wait would sit on the held font.
    await page.goto("/market", { waitUntil: "domcontentloaded" });
    await expect(page.locator(ROWS).first()).toBeVisible();
    await page.waitForFunction(() => Object.keys(document.body).some((key) => key.startsWith("__reactFiber$")));
    expect(await drawnFace(page), "글꼴이 오기 전: 맞추지 않은 시스템 글꼴").toBe("untuned");
    const before = await measure(page);
    expect(before.rows.length, "보드 줄").toBeGreaterThan(5);
    release();
    expect(await drawSiteFont(page), "사이트 글꼴 준비").toBe(true);
    const after = await measure(page);
    // Proof the two really are drawn in different faces: otherwise the same rows prove nothing.
    expect(Math.abs(after.text - before.text), `글자 폭이 바뀌어야 함 (전 ${before.text}, 후 ${after.text})`).toBeGreaterThan(1);
    expect(after.rows, "줄마다 위 · 높이 · 아이콘 자리").toEqual(before.rows);
    // Above the phones: every row one height, at most 100px (the phone row at 421-1020 was 175px, mostly held blank lines).
    if (width > 420) {
      expect(new Set(heights(after.rows)).size, `줄 높이가 모두 같음 (${heights(after.rows)})`).toBe(1);
      expect(heights(after.rows)[0], "줄 높이").toBeLessThanOrEqual(100);
    }
    // Pressing a row (it becomes the chosen one) moves no row.
    await page.locator(ROWS).nth(1).click();
    await expect(page.locator(ROWS).nth(1)).toHaveAttribute("aria-pressed", "true");
    expect((await measure(page)).rows, "줄을 누른 뒤 줄마다 위 · 높이 · 아이콘 자리").toEqual(after.rows);
  });
