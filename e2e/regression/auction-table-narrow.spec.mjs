// 회귀(web #1176): 경매 입찰가 계산의 입찰가 표가 휴대폰 폭에서 화면을 넘지 않고, 칸의 글이 칸 밖으로 나가지 않는다.
// 전략 칸(이름 · 추천 · 도움말)이 한 줄로만 놓여 표의 가장 좁은 폭이 295px이었고, 320에서는 표가 결과 칸 전체를
// 화면 밖(문서 폭 347)으로 밀었다. 지금은 좁을 때 그 줄이 다음 줄로 내려간다. 7자리 입찰가(#2346)는 359px 이하에서
// 입찰가 단추의 복사 표시를 숨겨 맞춘다: 단추 이름은 그대로 '… 복사', 누름 자리 44px, 표 위 안내 줄도 그대로.
import { test, expect, gotoReady } from "../support/fixtures.mjs";
import { shiftsSince, watchShifts } from "../support/shifts.mjs";

const PRICE = "아이템 가격 (거래소 최저가)";

/** The table's cells: how far any visible text or mark goes past its own cell (px), and the card's room. */
const measure = (page) =>
  page.locator("main table").first().evaluate((table) => {
    const hidden = (el, stop) => {
      for (let e = el; e && e !== stop; e = e.parentElement) {
        const st = getComputedStyle(e);
        if (st.display === "none" || st.visibility === "hidden" || st.opacity === "0" || st.clipPath.startsWith("inset(50%")) return true;
      }
      return false;
    };
    const cells = [...table.querySelectorAll("th, td")].map((cell) => {
      const box = cell.getBoundingClientRect();
      let over = 0;
      const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.textContent.trim() || hidden(node.parentElement, cell.parentElement)) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        for (const r of range.getClientRects()) over = Math.max(over, r.right - box.right, box.left - r.left);
      }
      for (const el of cell.querySelectorAll("svg, button, span")) {
        if (hidden(el, cell.parentElement)) continue;
        const r = el.getBoundingClientRect();
        if (r.width) over = Math.max(over, r.right - box.right, box.left - r.left);
      }
      return { text: cell.textContent.trim().slice(0, 20), over: Math.round(over * 10) / 10 };
    });
    const card = table.closest("section");
    const style = getComputedStyle(card);
    const room = card.getBoundingClientRect().right - parseFloat(style.paddingRight);
    // For the failure message: the narrowest the table can be, its columns and the face that drew them (CI fonts
    // can be wider than a local run's).
    const cols = [...table.querySelectorAll("tbody tr:first-child > *")].map((c) => Math.round(c.getBoundingClientRect().width));
    table.style.width = "min-content";
    const narrowest = Math.round(table.getBoundingClientRect().width);
    table.style.width = "";
    const faces = [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family);
    return {
      why: `표 가장 좁은 폭 ${narrowest}, 칸 ${cols.join("/")}, 글꼴 ${[...new Set(faces)].join(", ") || "없음"}`,
      cut: cells.filter((c) => c.over > 0.5),
      tableRight: Math.round(table.getBoundingClientRect().right * 10) / 10,
      room: Math.round(room * 10) / 10,
      docW: document.documentElement.scrollWidth,
    };
  });

const CASES = [
  ...["light", "dark"].flatMap((theme) => [320, 360, 390, 1280].map((width) => ({ theme, width, price: "100000" }))),
  // A 7-digit bid ('8,364,779G') widens the bid column (#2346).
  ...[320, 360, 390].map((width) => ({ theme: "light", width, price: "10000000" })),
  // An 8-digit bid (item price 99,999,999 → about 83,600,000G) passed the screen at 320 (#2358).
  ...["light", "dark"].flatMap((theme) => [320, 360, 390].map((width) => ({ theme, width, price: "99999999" }))),
];

for (const { theme, width, price } of CASES)
  test(`경매 입찰가 표: 화면 안, 칸 밖으로 나가는 글 없음 ${theme} ${price} @${width} @regression`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem("loakraken-theme", t), theme);
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await gotoReady(page, "/tools/auction");
    const shift = await shiftsSince(page);
    expect(shift.quiet, `첫 로드 흔들림: ${shift.moved}`).toBe(0);
    await page.getByRole("textbox", { name: PRICE }).fill(price);
    await expect(page.locator("tbody tr[data-pick]")).toHaveCount(1);
    const m = await measure(page);
    if (width === 320 && process.env.SHOTS_DIR)
      await page.locator("main table").first().locator("xpath=ancestor::section[1]").screenshot({ path: `${process.env.SHOTS_DIR}/auction-table-${theme}-${price}-320.png` });
    expect(m.docW, `문서 폭 (${m.why})`).toBeLessThanOrEqual(width);
    expect(m.tableRight, `표는 카드 안 (${m.why})`).toBeLessThanOrEqual(m.room + 0.5);
    expect(m.cut, "칸 밖으로 나간 글").toEqual([]);
    // The bid buttons still say they copy, and are 44px to touch on phones; the line above the table stays.
    const bids = page.locator("main table tbody").getByRole("button", { name: /입찰가 [\d,]+G 복사$/ });
    await expect(bids).toHaveCount(6);
    await expect(page.getByText("입찰가를 누르면 복사돼요")).toBeVisible();
    if (width < 700) {
      const taps = await bids.evaluateAll((all) => all.map((b) => parseFloat(getComputedStyle(b, "::after").height)));
      for (const h of taps) expect(h, "누름 자리 높이").toBeGreaterThanOrEqual(44);
    }
    await expect(bids.first().locator("svg")).toHaveCount(1);
    expect(await bids.first().locator("svg").isVisible(), "복사 표시").toBe(width > 359);
  });
