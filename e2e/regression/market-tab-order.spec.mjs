// 회귀(사용자 12-05): 시세 분류 줄은 재련 재료 · 보석 · 장신구 · 나머지 거래소 분류 순서다. 휴대폰(320 · 390)에서도
// 보석 · 장신구가 넘기지 않고 첫 화면에 보이고, 키보드(Tab) 순서가 보이는 순서와 같으며, 세 화면 모두 고른 항목이
// 보이고 흔들림 0, 가로 넘침 없음. /market의 기본 분류는 그대로 재련 재료.
import { test, expect, gotoReady, expectNoHorizontalOverflow } from "../support/fixtures.mjs";
import { shiftsSince, watchShifts } from "../support/shifts.mjs";

const row = (page) => page.getByRole("navigation", { name: "시세 분류" });
const FIRST = ["재련 재료", "보석", "장신구", "재련 추가 재료"];
const PAGES = [
  ["/market", "재련 재료"],
  ["/market/gems", "보석"],
  ["/market/accessories", "장신구"],
];

// In view without a swipe: inside the row and clear of its 28px fades, the start one once the row is scrolled and
// the end one while more lies past it.
const inView = (page, label) =>
  row(page).evaluate((nav, label) => {
    const scroller = nav.firstElementChild;
    const fade = parseFloat(getComputedStyle(scroller).getPropertyValue("--scroll-fade-size")) || 0;
    const start = scroller.scrollLeft > 1 ? fade : 0;
    const end = scroller.scrollLeft + scroller.clientWidth < scroller.scrollWidth - 1 ? fade : 0;
    const a = scroller.getBoundingClientRect();
    const b = [...nav.querySelectorAll("a")].find((link) => link.textContent === label).getBoundingClientRect();
    return b.left >= a.left + start - 1 && b.right <= a.right - end + 1;
  }, label);

for (const width of [320, 390, 768, 1440])
  for (const [path, name] of PAGES)
    test(`${width} ${path}: 재련 재료 다음 보석 · 장신구, 키보드 순서 = 보이는 순서, 고른 '${name}' 보임, 흔들림 0 @regression`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await watchShifts(page);
      await gotoReady(page, path);
      // The row as drawn (the PR's before/after picture).
      if (process.env.SHOTS_DIR && (width === 390 || width === 1440) && path === "/market")
        await row(page).screenshot({ path: `${process.env.SHOTS_DIR}/market-tab-order-${width}.png` });
      const links = row(page).getByRole("link");
      await expect(links).toHaveCount(11);
      expect((await links.allTextContents()).slice(0, 4)).toEqual(FIRST);
      await expect(row(page).locator('[aria-current="page"]')).toHaveText(name);

      // On a phone the two boards are in view without a swipe (the row unscrolled on /market). 320 has its own
      // test below (open bug #2355).
      if (path === "/market" && width !== 320)
        for (const label of ["보석", "장신구"]) expect(await inView(page, label), `${label} 보임`).toBe(true);
      expect(await inView(page, name), `고른 '${name}' 보임`).toBe(true);

      // Drawn left to right in the order of the page (no reordering by CSS), so Tab goes the way the eye does.
      const lefts = await links.evaluateAll((list) => list.map((link) => link.getBoundingClientRect().left));
      expect(lefts).toEqual([...lefts].sort((a, b) => a - b));
      // Then by keyboard (Tab may scroll the row, so after the in-view checks).
      await links.first().focus();
      await page.keyboard.press("Tab");
      await expect(row(page).getByRole("link", { name: "보석", exact: true })).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(row(page).getByRole("link", { name: "장신구", exact: true })).toBeFocused();

      await expectNoHorizontalOverflow(page);
      const shift = await shiftsSince(page);
      expect(shift.all, `흔들림 (${shift.moved})`).toBe(0);
    });

// Open bug #2355: at 320 장신구 sits under the end fade and the › button. Marked to fail until the chips drop
// their icons at 359px and below; that PR removes the mark (an unexpected pass here says it is time).
test("320 /market: 보석 · 장신구가 넘기지 않고 흐림 밖에 보임 @regression", async ({ page }) => {
  test.fail(true, "#2355: 320에서 장신구가 끝 흐림 밑에 걸려요");
  await page.setViewportSize({ width: 320, height: 900 });
  await gotoReady(page, "/market");
  await expect(row(page).getByRole("link")).toHaveCount(11);
  for (const label of ["보석", "장신구"]) expect(await inView(page, label), `${label} 보임`).toBe(true);
});
