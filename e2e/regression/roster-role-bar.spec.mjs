// 회귀: 원정대 탭 구성의 '역할' 막대(api #1201). 딜러 · 서포터 · 확인 전 순서(수와 상관없이), 확인 전은 있을 때만,
// 비율 합 100.0%. 확인한 캐릭터가 하나도 없으면 막대 대신 한 줄 안내. 좁은 화면에서도 넘치지 않고 첫 로드에 흔들림이 없다.
import { test, expect, characterPath, gotoReady } from "../support/fixtures.mjs";
import { shiftsSince, watchShifts } from "../support/shifts.mjs";

const EMPTY = "아직 확인한 캐릭터가 없어 역할을 셀 수 없어요.";

/** Whether anything in the region sticks out of it or the page scrolls sideways. */
const overflow = (region) =>
  region.evaluate((section) => {
    const box = section.getBoundingClientRect();
    const out = [...section.querySelectorAll("*")].filter((node) => {
      const r = node.getBoundingClientRect();
      return r.width > 0 && (r.left < box.left - 0.5 || r.right > box.right + 0.5);
    });
    return { page: document.documentElement.scrollWidth - window.innerWidth, out: out.map((n) => n.textContent.trim()) };
  });

for (const width of [320, 1280]) {
  test(`${width} 원정대 역할 막대: 딜러 · 서포터 · 확인 전 순서, 합 100% @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await gotoReady(page, characterPath("역할원정대", "siblings"));
    const roles = page.getByRole("region", { name: "역할", exact: true });
    await expect(roles.getByRole("listitem")).toHaveText([/^딜러\s*2명 · 50\.0%$/, /^서포터\s*1명 · 25\.0%$/, /^확인 전\s*1명 · 25\.0%$/]);
    await expect(roles).not.toContainText(EMPTY);
    expect(await overflow(roles)).toEqual({ page: 0, out: [] });
    const load = await shiftsSince(page);
    expect(load.all, `첫 로드 흔들림 (${load.moved})`).toBe(0);
  });

  test(`${width} 원정대 역할: 확인한 캐릭터가 없으면 막대 대신 안내 한 줄 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await gotoReady(page, characterPath("상세", "siblings"));
    const roles = page.getByRole("region", { name: "역할", exact: true });
    await expect(roles).toContainText(EMPTY);
    await expect(roles.getByRole("listitem")).toHaveCount(0);
    expect(await overflow(roles)).toEqual({ page: 0, out: [] });
    const load = await shiftsSince(page);
    expect(load.all, `첫 로드 흔들림 (${load.moved})`).toBe(0);
  });

  // web #2093 P3: a refetch can turn the line into bars, or one bar into three; the section keeps one height so
  // nothing below moves.
  test(`${width} 원정대 역할 칸 높이: 안내 한 줄 · 막대 1줄 · 3줄이 같다 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const heights = {};
    for (const [name, rows] of [["상세", 0], ["역할딜러만", 1], ["역할원정대", 3]]) {
      await gotoReady(page, characterPath(name, "siblings"));
      const roles = page.getByRole("region", { name: "역할", exact: true });
      await expect(roles.getByRole("listitem")).toHaveCount(rows);
      // The role group's own content (top to its last child's bottom): at wide widths the three groups share a grid
      // row, so the section box itself is stretched to the tallest group of that roster.
      heights[name] = await roles.evaluate((section) => {
        const bottom = section.lastElementChild.getBoundingClientRect().bottom;
        return Math.round((bottom - section.getBoundingClientRect().top) * 100) / 100;
      });
    }
    expect(heights["역할딜러만"], JSON.stringify(heights)).toBe(heights["상세"]);
    expect(heights["역할원정대"], JSON.stringify(heights)).toBe(heights["상세"]);
  });

  test(`${width} 원정대 역할: 안내 한 줄이 막대 3줄로 바뀌어도 아래가 움직이지 않는다 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await gotoReady(page, characterPath("상세", "siblings"));
    const roles = page.getByRole("region", { name: "역할", exact: true });
    await expect(roles).toContainText(EMPTY);
    // Replays the refetch on a copy of the section: the line is swapped for three rows copied from the 직업 bars
    // (the same row markup), with the role section at the top of the screen so what is below it is in view.
    const swap = await roles.evaluate(async (section) => {
      const frame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const copy = section.cloneNode(true);
      section.replaceWith(copy);
      copy.scrollIntoView({ block: "start" });
      await frame();
      const line = [...copy.querySelectorAll("p")].find((p) => p.textContent.includes("셀 수 없어요"));
      const source = [...document.querySelectorAll("section[aria-label^='직업'] li")][0];
      const rows = document.createElement("ul");
      for (let i = 0; i < 3; i++) rows.append(source.cloneNode(true));
      const below = copy.parentElement.closest("section, div")?.nextElementSibling ?? copy.nextElementSibling;
      // Content height (top to the last child's bottom): the section box is stretched by its grid row at wide widths.
      const content = () => copy.lastElementChild.getBoundingClientRect().bottom - copy.getBoundingClientRect().top;
      const before = content();
      const entries = [];
      const observer = new PerformanceObserver((list) => entries.push(...list.getEntries()));
      observer.observe({ type: "layout-shift" });
      line.replaceWith(rows);
      await frame();
      await frame();
      entries.push(...observer.takeRecords());
      observer.disconnect();
      return {
        grew: Math.round((content() - before) * 100) / 100,
        shift: +entries.reduce((sum, entry) => sum + entry.value, 0).toFixed(7),
        below: below ? below.tagName : null,
      };
    });
    expect(swap.grew, JSON.stringify(swap)).toBe(0);
    expect(swap.shift, JSON.stringify(swap)).toBe(0);
  });
}
