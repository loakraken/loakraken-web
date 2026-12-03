// 회귀(#2271, PM 총괄 12-02): 860 이하에서 품목 정보는 한 줄에 하나(이름 + 값). 1분 갱신으로 보고 있는 품목의 값이
// 7자리가 돼도(20G → 9,999,999G) 값이 꺾이지 않고, 정보 칸 · 아래 시세판 자리가 그대로(흔들림 0). 전에는 두 칸씩이라
// 값이 꺾여 칸이 커지고 시세판이 ~51px 밀렸음.
import { test, expect } from "../support/fixtures.mjs";
import { watchShifts } from "../support/shifts.mjs";

const board = (page) => page.locator('section[aria-labelledby="board-heading"]');

for (const width of [860, 390, 320])
  test(`${width}: 갱신으로 보고 있는 품목의 값이 7자리가 돼도 품목 정보 · 시세판 자리 그대로, 값은 한 줄 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await page.clock.install();
    await page.route("**/api/markets/board?*", async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      // The first page comes from the server: a browser request is the minute refresh. The first item is the detail's.
      if (new URL(route.request().url()).searchParams.get("tab") === "ENGRAVING_BOOK" && body.ok) {
        const first = body.envelope.data.items[0];
        first.currentMinPrice = 9_999_999;
        // At the value column's edge at 320 (PM-프론트 nit on #2272): a 7-digit price with two decimals.
        first.yesterdayAvgPrice = 9_876_543.21;
        first.recentPrice = 9_999_000;
        first.changeDay = 1.25;
      }
      await route.fulfill({ response, json: body });
    });
    await page.goto("/market?tab=ENGRAVING_BOOK");
    await page.waitForLoadState("load");
    const facts = page.locator("dl").filter({ hasText: "전일 평균 대비" });
    await expect(facts).toBeVisible();
    await expect(facts).toContainText("20G");
    const boxes = async () => ({
      facts: await facts.evaluate((dl) => [...dl.children].map((d) => d.getBoundingClientRect().toJSON())),
      board: (await board(page).boundingBox()).y,
    });
    const before = await boxes();
    // page.clock fakes performance.now(), so the shifts are counted by the log's length, not a time mark.
    const logged = await page.evaluate(() => window.__shiftLog.length);
    await page.clock.fastForward(61_000);
    await expect(facts).toContainText("9,999,999G");
    await expect(facts).toContainText("9,876,543.21G");
    await expect(facts).toContainText("▲123,455.79G");
    expect(await boxes()).toEqual(before);
    // Every value (and its small line) on one line, never broken inside.
    // Each value text (the dd's own text, a b) and each small part, measured on its own: one line each.
    const broken = await facts.evaluate((dl) =>
      [...dl.querySelectorAll("dd")]
        .flatMap((dd) => [...dd.childNodes, ...dd.querySelectorAll("b, small")])
        .filter((n) => (n.nodeType === 3 ? n.textContent.trim() : n.nodeType === 1 && n.matches("b, small")))
        .flatMap((node) => {
          // The drawn text only: a screen reader's twin (.sr-only, '상승 …', a11y audit P3-9) is a 1px box, not a line.
          const texts = [];
          if (node.nodeType === 3) texts.push(node);
          else
            for (const walk = document.createTreeWalker(node, NodeFilter.SHOW_TEXT); walk.nextNode(); )
              if (!walk.currentNode.parentElement.closest(".sr-only")) texts.push(walk.currentNode);
          const tops = texts.flatMap((text) => {
            const range = document.createRange();
            range.selectNodeContents(text);
            return [...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top));
          });
          return new Set(tops).size > 1 ? [node.textContent] : [];
        }),
    );
    expect(broken, "꺾인 값").toEqual([]);
    const shifts = await page.evaluate((from) => window.__shiftLog.slice(from), logged);
    expect(shifts, "갱신 흔들림").toEqual([]);
  });

// PM-프론트 P3 on #2272: a bundle's '개당' line is there whether the price is known or not ('개당 —'): when a refresh
// lost the price, the line went and the board below moved.
for (const width of [390, 320])
  test(`${width}: 갱신으로 묶음 품목의 가격이 사라져도('개당 —') 품목 정보 · 시세판 자리 그대로 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await page.clock.install();
    await page.route("**/api/markets/board?*", async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      if (new URL(route.request().url()).searchParams.get("tab") === "ENGRAVING_BOOK" && body.ok)
        body.envelope.data.items[0].currentMinPrice = null;
      await route.fulfill({ response, json: body });
    });
    await page.goto("/market?tab=ENGRAVING_BOOK");
    await page.waitForLoadState("load");
    const facts = page.locator("dl").filter({ hasText: "전일 평균 대비" });
    await expect(facts).toContainText(/개당 [\d,.]+G/);
    const boxes = async () => ({
      facts: await facts.evaluate((dl) => [...dl.children].map((d) => d.getBoundingClientRect().toJSON())),
      board: (await board(page).boundingBox()).y,
    });
    const before = await boxes();
    const logged = await page.evaluate(() => window.__shiftLog.length);
    await page.clock.fastForward(61_000);
    await expect(facts).toContainText("개당 —");
    expect(await boxes()).toEqual(before);
    expect(await page.evaluate((from) => window.__shiftLog.slice(from), logged), "갱신 흔들림").toEqual([]);
  });