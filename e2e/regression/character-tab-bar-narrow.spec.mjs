// 회귀(#1324, 풀스택 PM 결정 11-02): 400px 이하 휴대폰에서 캐릭터 탭은 더보기·갱신 아래 한 줄을 다 쓴다. 옆에 두면 320에서
// 탭 줄이 113px밖에 안 돼, 어떤 탭도 양 끝 흐림(40px) 밖에 놓일 수 없었다. 더보기·갱신은 글자 그대로 첫 줄에 있고,
// 탭 바 높이는 고정이라 어느 탭으로 바꿔도 아래가 움직이지 않는다.
import { test, expect, characterPath, gotoReady } from "../support/fixtures.mjs";
import { shiftsDuring, watchShifts } from "../support/shifts.mjs";

/**
 * The tab bar's height; whether the tab row spans the bar (inside its 12px gutters, plus its 8px focus room each
 * side) under the actions; the actions' visible labels, any cut one, and the page's sideways overflow.
 * A cut label is text drawn past its control's content box sideways, or past its border box up and down, measured on
 * the text nodes (not scrollWidth: on phones the hit-44 ::after is 4px wider than the control and counts there with
 * nothing cut, web #2025 CI).
 * `squeeze` (control legs only) restyles the last action: `width` narrows it with a drawn one-line ellipsis, `height`
 * makes it too short, to show a real cut either way is still caught.
 */
const barState = (page, squeeze = null) =>
  page.evaluate((squeeze) => {
    const nav = document.querySelector('nav[aria-label="캐릭터 정보 탭"]');
    // The tabs sit in their scroll box (OverflowRow); the actions follow that box.
    const actions = (nav.closest("[data-overflow-row]") ?? nav).nextElementSibling;
    const tabsTop = Math.min(...[...nav.querySelectorAll("a")].map((a) => a.getBoundingClientRect().top));
    const shown = [...actions.querySelectorAll("button, a")].filter((el) => el.getBoundingClientRect().width > 0);
    if (squeeze?.width) {
      // A block box with inline children, so the browser really draws the ellipsis (a flex box only clips its items).
      const el = shown.at(-1);
      Object.assign(el.style, {
        display: "block",
        width: `${squeeze.width}px`,
        minWidth: "0",
        overflow: "hidden",
        whiteSpace: "nowrap",
        textOverflow: "ellipsis",
      });
      for (const child of el.children) child.style.display = "inline";
    }
    if (squeeze?.height)
      Object.assign(shown.at(-1).style, { height: `${squeeze.height}px`, minHeight: "0", overflow: "hidden" });
    // How far any text is drawn past the control's content box, sideways or up and down.
    const textPast = (el) => {
      const cs = getComputedStyle(el);
      const box = el.getBoundingClientRect();
      const left = box.left + parseFloat(cs.borderLeftWidth) + parseFloat(cs.paddingLeft);
      const right = box.right - parseFloat(cs.borderRightWidth) - parseFloat(cs.paddingRight);
      const top = box.top + parseFloat(cs.borderTopWidth);
      const bottom = box.bottom - parseFloat(cs.borderBottomWidth);
      let over = 0;
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if (!n.textContent.trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        for (const r of range.getClientRects())
          if (r.width > 0) over = Math.max(over, left - r.left, r.right - right, top - r.top, r.bottom - bottom);
      }
      return over;
    };
    const page = document.documentElement.clientWidth;
    return {
      height: nav.closest("[data-sticky-chrome]").offsetHeight,
      fullRow: Math.abs(nav.getBoundingClientRect().width - (page - 24 + 16)) <= 1,
      actionsAbove: actions.getBoundingClientRect().bottom <= tabsTop,
      labelled: shown.filter((el) => el.innerText.trim()).length >= 2,
      cut: shown.filter((el) => textPast(el) > 1).map((el) => el.innerText.trim() || el.getAttribute("aria-label")),
      overflow: document.documentElement.scrollWidth - page,
    };
  }, squeeze);
// 92px row + 1px border.
const expected = { height: 93, fullRow: true, actionsAbove: true, labelled: true, cut: [], overflow: 0 };

for (const width of [320, 360, 390])
  test(`${width}: 탭은 더보기·갱신 아래 한 줄을 다 쓰고, 어느 탭에서도 잘림·넘침·흔들림 0 @regression`, async ({ page }) => {
    test.slow();
    await page.setViewportSize({ width, height: 800 });
    await watchShifts(page);
    await gotoReady(page, characterPath("상세"));
    const nav = page.getByRole("navigation", { name: "캐릭터 정보 탭" });
    await expect(nav).toHaveAttribute("data-pill", "on");
    expect(await barState(page)).toEqual(expected);

    const names = (await nav.getByRole("link").allInnerTexts()).map((n) => n.replace(/\s+/g, " ").trim());
    for (const name of [...names.slice(1), names[0]]) {
      const moved = await shiftsDuring(page, () => nav.getByRole("link", { name, exact: true }).click(), 1500);
      expect(moved.all, `${name} 탭 전환 흔들림 (${moved.moved})`).toBe(0);
      expect(await barState(page), `${name} 탭`).toEqual(expected);
    }
  });

// Control for the cut check (web #2025): the refresh countdown's hit-44 area makes scrollWidth exceed clientWidth
// with nothing cut, so the old check reported '3분 30초'; the text-node check does not, and still reports a label
// whose control is really narrowed. The numbers are printed for the PR body.
test("320: 잘림은 글자로 잰다 — 갱신 단추의 44px 영역은 잘림이 아니고, 정말 좁힌 단추는 잘림 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await gotoReady(page, characterPath("상세"));
  await expect(page.getByRole("navigation", { name: "캐릭터 정보 탭" })).toHaveAttribute("data-pill", "on");
  const measured = await page.evaluate(() => {
    const nav = document.querySelector('nav[aria-label="캐릭터 정보 탭"]');
    const actions = (nav.closest("[data-overflow-row]") ?? nav).nextElementSibling;
    const el = [...actions.querySelectorAll("button, a")].filter((b) => b.getBoundingClientRect().width > 0).at(-1);
    const cs = getComputedStyle(el);
    const range = document.createRange();
    range.selectNodeContents(el);
    return {
      label: el.innerText.trim(),
      width: el.getBoundingClientRect().width,
      clientWidth: el.clientWidth,
      scrollWidth: el.scrollWidth,
      after: getComputedStyle(el, "::after").width,
      content: el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight),
      text: range.getBoundingClientRect().width,
    };
  });
  console.log(`refresh at 320: ${JSON.stringify(measured)}`);
  expect((await barState(page)).cut, "44px 영역만으로는 잘림 아님").toEqual([]);
  expect((await barState(page, { width: 40 })).cut, "40px로 좁혀 말줄임이면 잘림").toHaveLength(1);
});

// The same check up and down: a control too short for its text is a cut too (fresh page, the leg above restyled it).
test("320: 위아래로 잘린 글자도 잘림 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await gotoReady(page, characterPath("상세"));
  await expect(page.getByRole("navigation", { name: "캐릭터 정보 탭" })).toHaveAttribute("data-pill", "on");
  expect((await barState(page)).cut, "그대로면 잘림 아님").toEqual([]);
  expect((await barState(page, { height: 8 })).cut, "8px 높이로 줄이면 잘림").toHaveLength(1);
});
