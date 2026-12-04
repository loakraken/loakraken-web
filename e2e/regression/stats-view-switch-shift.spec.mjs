// web #957: on /stats 분포, 표로 보기 ↔ 그래프로 보기 switches the three charts (distribution, gem levels, item level
// × combat power) between bars/line and tables. Each keeps one box for both views and its table scrolls inside it,
// so the presses log no layout shift (they logged 0.0255 at 1280 and 0.2054 at 360) and every note, heading and the
// footer under them keeps its box, compared directly (a redraw that moved them would still fail here).
import { test, expect, gotoReady } from "../support/fixtures.mjs";
import { watchShifts, shiftsDuring } from "../support/shifts.mjs";

const boxes = (page) =>
  page.evaluate(() =>
    // The x labels under the distribution and gem bars sit outside the switched box; the line chart's own are inside it.
    [...document.querySelectorAll('main h2, main [class*="note"], main [class*="axis"]:not([class*="Slot"] *), footer')].map((el) => {
      const r = el.getBoundingClientRect();
      // Page coordinates: a press may scroll the page to bring its button into view.
      return `${el.tagName.toLowerCase()}.${String(el.className).split(" ")[0]} ${Math.round(r.x + scrollX)},${Math.round(r.y + scrollY)} ${Math.round(r.width)}x${Math.round(r.height)}`;
    }),
  );

for (const width of [1280, 360])
  test(`통계 분포: 표로 보기 ↔ 그래프로 보기를 두 번씩 눌러도 아래 내용이 움직이지 않는다 ${width} @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await gotoReady(page, "/stats?tab=distribution");
    const bars = page.getByRole("list", { name: "전투력 구간별 인원" });
    await expect(bars).toBeVisible();
    // The two charts at the end come together after both answers; wait for them before the first box.
    await expect(page.getByRole("heading", { name: "아이템 레벨별 전투력" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "보석 레벨 분포" })).toBeVisible();
    // The best-per-class table comes last of all (it may land after the charts); the footer box is taken after it.
    await expect(page.getByRole("region", { name: "직업별 최고 전투력" })).toBeVisible();
    const before = await boxes(page);
    const binCount = await bars.getByRole("listitem").count();

    for (let round = 0; round < 2; round++) {
      const toTable = await shiftsDuring(page, () => page.getByRole("button", { name: "표로 보기" }).click());
      expect(toTable.all, `표로 보기 흔들림 (${toTable.moved})`).toBe(0);
      expect(await boxes(page), "표로 보기 뒤 제목·안내·바닥글 자리").toEqual(before);

      // The table holds every bin, scrolls inside the bars' box, is a tab stop for that, and its header row stays on top.
      const region = page.getByRole("region", { name: "전투력 구간별 인원" });
      await expect(region.locator("tbody tr")).toHaveCount(binCount);
      await expect(region).toHaveAttribute("tabindex", "0");
      const header = await region.evaluate((el) => {
        el.scrollTop = el.scrollHeight;
        const top = el.getBoundingClientRect().top;
        return { scrolls: el.scrollHeight > el.clientHeight, headTop: Math.round(el.querySelector("thead th").getBoundingClientRect().top - top) };
      });
      expect(header).toEqual({ scrolls: true, headTop: 0 });

      const toBars = await shiftsDuring(page, () => page.getByRole("button", { name: "그래프로 보기" }).click());
      expect(toBars.all, `그래프로 보기 흔들림 (${toBars.moved})`).toBe(0);
      expect(await boxes(page), "그래프로 보기 뒤 제목·안내·바닥글 자리").toEqual(before);
      await expect(bars.getByRole("listitem")).toHaveCount(binCount);
    }
  });
