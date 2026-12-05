// 회귀(사용자 12-05): 시세 분류 줄은 재련 재료 · 보석 · 장신구 · 나머지 거래소 분류 순서다. 휴대폰(320 · 359 · 360 · 390)에서도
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

// In view without a swipe: inside the row and clear of its 28px fades (the start one once the row is scrolled, the
// end one while more lies past it) and of the ‹ › buttons while they are shown (the › reaches past the fade).
// Throws with a clear message when the label is not a link in the row (a closed item is drawn as a span).
const inView = async (page, label) => {
  // The ‹ › buttons follow OverflowRow's flags, set after paint: when the row overflows, wait for one of them.
  await expect
    .poll(() =>
      row(page).evaluate((nav) => {
        const scroller = nav.firstElementChild;
        const over = scroller.scrollWidth > scroller.clientWidth + 1;
        return !over || nav.hasAttribute("data-overflow-end") || nav.hasAttribute("data-overflow-start");
      }),
    )
    .toBe(true);
  const box = await row(page).evaluate((nav, label) => {
    const scroller = nav.firstElementChild;
    const fade = parseFloat(getComputedStyle(scroller).getPropertyValue("--scroll-fade-size")) || 0;
    const a = scroller.getBoundingClientRect();
    let left = a.left + (scroller.scrollLeft > 1 ? fade : 0);
    let right = a.right - (scroller.scrollLeft + scroller.clientWidth < scroller.scrollWidth - 1 ? fade : 0);
    for (const arrow of nav.querySelectorAll("[data-overflow-arrow]")) {
      const style = getComputedStyle(arrow);
      if (style.display === "none" || style.visibility === "hidden") continue;
      const r = arrow.getBoundingClientRect();
      if (arrow.dataset.overflowArrow === "next") right = Math.min(right, r.left);
      else left = Math.max(left, r.right);
    }
    const link = [...nav.querySelectorAll("a")].find((item) => item.textContent === label);
    if (!link) return null;
    const b = link.getBoundingClientRect();
    return { left, right, b: { left: b.left, right: b.right } };
  }, label);
  if (!box) throw new Error(`시세 분류 줄에 '${label}' 링크가 없어요`);
  return box.b.left >= box.left - 1 && box.b.right <= box.right + 1;
};

for (const width of [320, 359, 360, 390, 768, 1440])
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

      // On a phone the two boards are in view without a swipe (the row unscrolled on /market); below 360px the
      // marks are dropped for that (#2355).
      if (path === "/market")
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

// #2355: below 360px the items drop their marks, nothing else. Each is still named by its label alone, and is
// 44px to tap; from 360 up the marks are there.
for (const width of [320, 359, 360])
  test(`${width} /market: 분류 표시는 360 미만에서만 숨김, 이름 그대로, 누름 자리 44px @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await gotoReady(page, "/market");
    const links = row(page).getByRole("link");
    await expect(links).toHaveCount(11);
    expect((await links.allTextContents()).slice(0, 4)).toEqual(FIRST);
    for (const name of FIRST) await expect(row(page).getByRole("link", { name, exact: true })).toHaveCount(1);
    // Every item has its mark (none is skipped), then each one is shown only from 360 up.
    const marks = await links.evaluateAll((all) => all.map((link) => link.querySelector("svg")?.checkVisibility() ?? null));
    expect(marks.filter((shown) => shown !== null).length, "표시가 있는 분류").toBe(11);
    expect(marks, "표시 보임").toEqual(marks.map(() => width >= 360));
    const taps = await links.evaluateAll((all) => all.map((link) => parseFloat(getComputedStyle(link, "::after").height)));
    for (const h of taps) expect(h, "누름 자리 높이").toBeGreaterThanOrEqual(44);
  });

// #2366: the row moved the chosen item into view at first paint and when the choice changed, not when the row's
// widths changed. Across 359 ↔ 360 (a phone turned, zoom) every item gains or loses its mark (#2355, about 22px
// each), so a choice near the end (아바타) went under the end fade or out of the row. Now it comes back into view.
for (const [from, to] of [
  [359, 360],
  [360, 359],
])
  test(`/market?tab=AVATAR ${from} → ${to}: 폭이 바뀌어도 고른 '아바타'가 보임 @regression`, async ({ page }) => {
    await page.setViewportSize({ width: from, height: 900 });
    await gotoReady(page, "/market?tab=AVATAR");
    await expect(row(page).locator('[aria-current="page"]')).toHaveText("아바타");
    expect(await inView(page, "아바타"), `${from}에서 '아바타' 보임`).toBe(true);
    await page.setViewportSize({ width: to, height: 900 });
    await expect.poll(() => inView(page, "아바타"), { message: `${to}로 바꾼 뒤 '아바타' 보임` }).toBe(true);
  });

// #2366: where the user scrolled the row to stays while its widths stay the same (a height change only).
test("/market?tab=AVATAR 360: 줄을 넘긴 뒤 높이만 바뀌면 넘긴 자리 그대로 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 900 });
  await gotoReady(page, "/market?tab=AVATAR");
  const scroller = row(page).locator(":scope > :first-child");
  await expect.poll(() => scroller.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
  await scroller.evaluate((el) => {
    el.scrollLeft = 0;
  });
  await page.setViewportSize({ width: 360, height: 700 });
  // Two frames for the size watch to read (it reads on the next frame).
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  expect(await scroller.evaluate((el) => el.scrollLeft), "넘긴 자리").toBe(0);
});

// #2381 review: the user's own scroll wins. Scrolled back toward the start by the wheel or the ‹ button, the row
// stays where the user left it when its widths then change (360 → 359 drops the marks; a shrink that clamps the
// scroll must not count as the user's either): only a width change with no user scroll since the choice brings the
// chosen item back (the legs above).
const left = (scroller) => scroller.evaluate((el) => el.scrollLeft);
/** The row has stopped: Chrome glides wheel and smooth scrolls, so scrollLeft must hold for 5 frames (codex #2381 P3). */
const settled = (scroller) =>
  expect
    .poll(() =>
      scroller.evaluate(
        (el) =>
          new Promise((done) => {
            const at = el.scrollLeft;
            let frames = 0;
            const step = () => {
              if (el.scrollLeft !== at) return done(false);
              if (++frames === 5) return done(true);
              requestAnimationFrame(step);
            };
            requestAnimationFrame(step);
          }),
      ),
    )
    .toBe(true);
for (const [how, scrollBack] of [
  [
    "휠",
    async (page, scroller) => {
      const box = await scroller.boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.wheel(-3000, 0);
    },
  ],
  [
    "‹ 단추",
    async (page, scroller) => {
      // Pressed until the row stops moving back (the ‹ hides at the start; a press may stop a little short of 0).
      const prev = row(page).getByRole("button", { name: "이전 항목" });
      for (let i = 0; i < 10 && (await prev.isVisible()); i += 1) {
        const before = await left(scroller);
        await prev.click();
        await expect.poll(() => left(scroller)).toBeLessThan(before);
        await settled(scroller);
      }
    },
  ],
])
  test(`/market?tab=AVATAR 360: ${how}로 처음까지 넘긴 뒤 폭이 바뀌어도 넘긴 자리 그대로 @regression`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 900 });
    await gotoReady(page, "/market?tab=AVATAR");
    const scroller = row(page).locator(":scope > :first-child");
    await expect.poll(() => left(scroller)).toBeGreaterThan(0);
    const revealed = await left(scroller);
    await scrollBack(page, scroller);
    await expect.poll(() => left(scroller)).toBeLessThan(revealed);
    await settled(scroller);
    const kept = await left(scroller);
    const wide = await scroller.evaluate((el) => el.scrollWidth);
    await page.setViewportSize({ width: 359, height: 900 });
    // The items' widths have changed (the marks are gone), then two frames for the size watch to read them.
    await expect.poll(() => scroller.evaluate((el) => el.scrollWidth)).not.toBe(wide);
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    expect(await left(scroller), "넘긴 자리").toBe(kept);
  });

// codex #2381 (2nd review) P2: Tab into the row from outside. The keydown lands on the element before the row, so the
// focus' own scroll (clear of the fades) did not count as the user's, and a width change then revealed the chosen
// '아바타' at the end and hid the link the user had tabbed to. The focused link stays in view, and focused.
test("/market?tab=AVATAR 360: 밖에서 Tab으로 줄에 들어간 뒤 폭이 바뀌어도 초점 링크가 보임 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 900 });
  await gotoReady(page, "/market?tab=AVATAR");
  const scroller = row(page).locator(":scope > :first-child");
  await expect.poll(() => left(scroller)).toBeGreaterThan(0);
  // Focus the last stop before the row (outside it), then Tab: the keyboard's way in.
  await row(page).evaluate((nav) => {
    const stops = [...document.querySelectorAll("a[href], button:not([disabled]), input, select, textarea, [tabindex]")].filter(
      (el) => el.tabIndex >= 0 && el.checkVisibility(),
    );
    stops[stops.findIndex((el) => nav.contains(el)) - 1].focus();
  });
  await page.keyboard.press("Tab");
  const first = row(page).getByRole("link", { name: "재련 재료", exact: true });
  await expect(first).toBeFocused();
  await settled(scroller);
  expect(await inView(page, "재련 재료"), "Tab 뒤 보임").toBe(true);
  const wide = await scroller.evaluate((el) => el.scrollWidth);
  await page.setViewportSize({ width: 359, height: 900 });
  await expect.poll(() => scroller.evaluate((el) => el.scrollWidth)).not.toBe(wide);
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  await settled(scroller);
  await expect(first).toBeFocused();
  expect(await inView(page, "재련 재료"), "폭이 바뀐 뒤에도 초점 링크 보임").toBe(true);
});

// codex #2381 P3-1: in the favourites row the 즐겨찾기만 toggle is pressed too while on. The row revealed the first
// pressed button (the toggle, at the row's start) instead of the shown item's, and with #2366 it did so again on
// every width change. Picked at the row's end with 즐겨찾기만 on, the item stays in view, and after 360 → 359 too.
test("360 즐겨찾기 줄: '즐겨찾기만'을 켠 채 끝 품목을 고르면 그 품목이 보임(폭이 바뀌어도) @regression", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 900 });
  const favorites = Array.from({ length: 8 }, (_, i) => ({
    itemId: 7100001 + i,
    name: `합성 즐겨찾기 품목 ${i + 1}`,
    tab: "LIFE",
    tier: null,
    icon: null,
    grade: "일반",
  }));
  await page.addInitScript((list) => localStorage.setItem("loakraken:market-favorites", JSON.stringify(list)), favorites);
  await gotoReady(page, "/market");
  const list = page.getByRole("list", { name: "즐겨찾기 품목" });
  const scroller = list;
  await list.getByRole("button", { name: "즐겨찾기만" }).click();
  await expect(list.getByRole("button", { name: "즐겨찾기만" })).toHaveAttribute("aria-pressed", "true");
  const last = list.getByRole("button", { name: /합성 즐겨찾기 품목 8/ });
  await last.click();
  await expect(last).toHaveAttribute("aria-pressed", "true");
  // Fully inside the scrolling list's box (not under its start, not cut at its end).
  const inside = () =>
    scroller.evaluate((ul) => {
      const button = ul.querySelector("li:last-child button");
      const a = ul.getBoundingClientRect();
      const b = button.getBoundingClientRect();
      return b.left >= a.left - 1 && b.right <= a.right + 1;
    });
  await expect.poll(inside, { message: "고른 품목이 줄 안에 보임" }).toBe(true);
  await page.setViewportSize({ width: 359, height: 900 });
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  await expect.poll(inside, { message: "359로 바꾼 뒤에도 보임" }).toBe(true);
});
