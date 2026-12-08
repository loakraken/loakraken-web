// 회귀(web #1176): 경매 입찰가 계산의 입찰가 표가 휴대폰 폭에서 화면을 넘지 않고, 칸의 글이 칸 밖으로 나가지 않는다.
// 전략 칸(이름 · 추천 · 도움말)이 한 줄로만 놓여 표의 가장 좁은 폭이 295px이었고, 320에서는 표가 결과 칸 전체를
// 화면 밖(문서 폭 347)으로 밀었다. 지금은 좁을 때 그 줄이 다음 줄로 내려간다. 7자리 입찰가(#2346)는 359px 이하에서
// 입찰가 단추의 복사 표시를 숨겨 맞춘다: 단추 이름은 그대로 '… 복사', 누름 자리 44px, 표 위 안내 줄도 그대로. 8자리 입찰가(#2358)는 389px 이하에서
// 입찰가 · 손익 숫자를 한 단계 작게, 단추 · 칸 여백을 좁게, 320에서는 카드 옆 여백도 4px씩 줄여 맞춘다. 모든 숫자는 잘리거나 줄바꿈 없이 다 보인다.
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
    // Every number shows whole (#2358): no element in a number cell that clips (overflow not visible) holding more than
    // its box (scrollWidth past clientWidth) or ending in an ellipsis, and no number broken over two lines. Only
    // clipping boxes are asked: on phones a bid button's scrollWidth counts its unseen 44px touch area (hit-44's
    // ::after), 1-2px past the box on develop too, while nothing drawn goes past (text past its cell is 'cut' above).
    const whole = [];
    for (const td of table.querySelectorAll("tbody td")) {
      for (const el of [td, ...td.querySelectorAll("*")]) {
        if (hidden(el, table)) continue;
        const st = getComputedStyle(el);
        if (st.textOverflow === "ellipsis" && el.scrollWidth > el.clientWidth) whole.push(`줄임표 ${el.textContent.trim()}`);
        if (st.overflowX !== "visible" && el.clientWidth && el.scrollWidth > el.clientWidth)
          whole.push(`잘림 ${el.textContent.trim()} ${el.scrollWidth}>${el.clientWidth}`);
      }
      const walker = document.createTreeWalker(td, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!/\d/.test(node.textContent) || hidden(node.parentElement, table)) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        const lines = new Set([...range.getClientRects()].map((r) => Math.round(r.top)));
        if (lines.size > 1) whole.push(`줄바꿈 ${node.textContent.trim()}`);
      }
    }
    // The size the numbers are drawn at (for the record): a bid, its 1인 line and a profit.
    const px = (el) => (el ? parseFloat(getComputedStyle(el).fontSize) : 0);
    const row = table.querySelector("tbody tr");
    const sizes = {
      bid: px(row.querySelector("button span[data-figure]")),
      share: px(row.querySelector("td span[class*='share']:not([data-hidden])")),
      profit: px(row.querySelector("td[data-sign]")),
    };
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
      whole,
      sizes,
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
    expect(m.whole, "숫자가 잘리거나 줄임표 · 줄바꿈").toEqual([]);
    // Never under the smallest type the site draws (--text-caption, 12px; the 1인 line already uses it).
    console.log(`[auction-sizes] ${theme} ${price} @${width}: 입찰가 ${m.sizes.bid}px, 1인 ${m.sizes.share}px, 손익 ${m.sizes.profit}px`);
    for (const [name, size] of Object.entries(m.sizes)) expect(size, `${name} 글자 크기`).toBeGreaterThanOrEqual(12);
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

// #2572 review: the four cards (input, pick, summary, bid table) take the same side padding at every width, 16px from
// 359px down, so their contents line up. The pick card's own rule came later in the file and kept it at 20px at 320.
for (const width of [320, 359, 360, 1280])
  test(`경매 입찰가: 네 카드의 좌우 여백이 같음 @${width} @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await gotoReady(page, "/tools/auction");
    const cards = [
      page.locator("main form").filter({ has: page.getByRole("textbox", { name: PRICE }) }),
      page.getByRole("region", { name: "이 값까지 입찰하세요" }),
      page.getByRole("region", { name: "요약", exact: true }),
      page.getByRole("region", { name: "입찰가", exact: true }),
    ];
    const edges = [];
    for (const card of cards) {
      await expect(card).toHaveCount(1);
      edges.push(
        await card.evaluate((el) => {
          const r = el.getBoundingClientRect();
          const s = getComputedStyle(el);
          const [left, right] = [parseFloat(s.paddingLeft), parseFloat(s.paddingRight)];
          return { left, right, from: Math.round(r.left), to: Math.round(r.right) };
        }),
      );
    }
    const pad = width < 360 ? 16 : null;
    for (const [i, e] of edges.entries()) {
      expect(e.left, `카드 ${i + 1} 왼쪽 여백`).toBe(pad ?? edges[0].left);
      expect(e.right, `카드 ${i + 1} 오른쪽 여백`).toBe(pad ?? edges[0].right);
    }
    // On a phone the cards are one column, edge to edge, so the same padding puts their contents at the same x (the
    // pick card's 1.5px frame aside).
    if (width < 700) {
      expect(edges.map((e) => e.from), "카드 왼쪽 끝").toEqual(edges.map(() => edges[0].from));
      expect(edges.map((e) => e.to), "카드 오른쪽 끝").toEqual(edges.map(() => edges[0].to));
    }
  });
