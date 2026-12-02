// 회귀(Wave C #22, PM 총괄 12-02): 시세판 — '거래량 순' 정렬, 줄마다 '전일 평균 190G · 거래량 1.2만'(모르면 빼고 0이라 쓰지
// 않음, 모든 폭에서 둘째 줄), 품목 정보 '전일 거래량 12,345개'와 그날, '즐겨찾기만'은 즐겨찾기 품목을 묶음 시세 요청 한 번으로
// (그때 값을 못 구한 품목은 '집계 중'). 첫 로드 흔들림 0(320 · 1280).
import { test, expect, gotoReady } from "../support/fixtures.mjs";
import { shiftsSince, watchShifts } from "../support/shifts.mjs";

const board = (page) => page.locator('section[aria-labelledby="board-heading"]');
const rows = (page) => board(page).locator("li button[aria-pressed]");
/** '1.2만' → 12000, '9,876' → 9876 (the row's short form, for ordering). */
const volumeOf = (text) => {
  const m = /거래량 ([\d,.]+)(만|억)?/.exec(text);
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, ""));
  return m[2] === "억" ? n * 1e8 : m[2] === "만" ? n * 1e4 : n;
};
/** Yesterday in KST as the fact shows it ('12월 1일'). */
const yesterdayKst = () => {
  const d = new Date(Date.now() + 9 * 3600_000 - 86_400_000);
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`;
};

/**
 * Each row's name words and sub-line parts that break across lines (PM 총괄 #22: never mid-word, parts whole).
 * A word or a part is broken when its own text covers more than one line box.
 */
const brokenPieces = (page) =>
  rows(page).evaluateAll((buttons) => {
    const lines = (range) => new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top))).size;
    const out = [];
    for (const button of buttons) {
      const name = button.querySelector("strong");
      const text = [...name.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
      if (!text) out.push("이름 글자 없음");
      if (text) {
        let at = 0;
        for (const word of text.textContent.split(" ")) {
          if (word) {
            const range = document.createRange();
            range.setStart(text, at);
            range.setEnd(text, at + word.length);
            if (lines(range) > 1) out.push(`이름 '${word}'`);
          }
          at += word.length + 1;
        }
      }
      for (const part of button.querySelectorAll("small span")) {
        const range = document.createRange();
        range.selectNodeContents(part);
        if (lines(range) > 1) out.push(`부분 '${part.textContent}'`);
      }
    }
    return out;
  });

for (const width of [320, 390, 1280])
  test(`${width}: 줄의 둘째 줄 '전일 평균 · 거래량', 거래량 없으면 빼고, 이름 · 부분이 중간에서 꺾이지 않음, 첫 로드 흔들림 0 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await gotoReady(page, "/market");
    await expect(rows(page).first()).toBeVisible();
    // The text as read (on phones the ' · ' is read, not shown: each part has its own line, below).
    const texts = await rows(page).allTextContents();
    const fusion = texts.find((t) => t.includes("아비도스 융화 재료") && !t.includes("상급"));
    expect(fusion, "융화 재료 줄").toMatch(/전일 평균 [\d,.]+G · 거래량 [\d,.]+(만|억)?/);
    if (width < 421) {
      const fusionRow = rows(page).filter({ hasText: "아비도스 융화 재료" }).filter({ hasNotText: "상급" }).first();
      const [avg, volume] = await Promise.all([
        fusionRow.getByText(/^전일 평균 /).boundingBox(),
        fusionRow.getByText(/^거래량 /).boundingBox(),
      ]);
      expect(volume.y, "거래량은 전일 평균 아래 줄").toBeGreaterThanOrEqual(avg.y + avg.height - 1);
      expect(volume.x, "같은 왼쪽").toBe(avg.x);
    }
    // No volume yet (운명의 돌파석): the line keeps 전일 평균, never '거래량 0'.
    const breakthrough = texts.find((t) => t.includes("운명의 돌파석") && !t.includes("위대한"));
    expect(breakthrough).toMatch(/전일 평균 [\d,.]+G/);
    expect(breakthrough).not.toMatch(/거래량/);
    expect(await brokenPieces(page), "중간에서 꺾인 이름 · 부분").toEqual([]);
    // Phones: the price sits under the name (the name block gets the row's width).
    if (width < 421) {
      const first = rows(page).first();
      const [name, price] = await Promise.all([first.locator('[class*="rowName"]').boundingBox(), first.locator('[class*="rowPrice"]').boundingBox()]);
      expect(price.y, "가격은 이름 아래").toBeGreaterThanOrEqual(name.y + name.height - 1);
      // The name block takes the row past the icon (194px at 320 against the old column's 56px).
      expect(name.width, "이름 칸 폭").toBeGreaterThan(180);
    }
    if (width < 421 && process.env.SHOTS_DIR) await board(page).screenshot({ path: `${process.env.SHOTS_DIR}/market-row-${width}.png` });
    await page.waitForTimeout(600);
    const { all, moved } = await shiftsSince(page);
    expect(all, `첫 로드 흔들림 (${moved})`).toBe(0);
  });

test("'거래량 순'은 거래량 많은 순, 거래량 없는 품목은 뒤 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await gotoReady(page, "/market");
  await board(page).getByRole("group", { name: "정렬" }).getByRole("button", { name: "거래량 순" }).click();
  await expect(page).toHaveURL(/sort=volume/);
  await expect(board(page).getByRole("group", { name: "정렬" }).getByRole("button", { name: "거래량 순" })).toHaveAttribute("aria-pressed", "true");
  await expect.poll(async () => (await rows(page).allInnerTexts()).map(volumeOf).every((v) => v != null)).toBe(true);
  const volumes = (await rows(page).allInnerTexts()).map(volumeOf);
  for (let i = 1; i < volumes.length; i++) expect(volumes[i], `거래량 순 ${volumes.join(", ")}`).toBeLessThanOrEqual(volumes[i - 1]);
  // The one without volume is last: the 11th item, on page 2.
  await board(page).getByRole("navigation", { name: "페이지" }).getByRole("button", { name: "2" }).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText("운명의 돌파석");
});

test("품목 정보의 '전일 거래량 N개'와 그날, 없으면 '—' @regression", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await gotoReady(page, "/market");
  const fact = page.locator("dl").filter({ hasText: "전일 거래량" }).locator("div").filter({ hasText: "전일 거래량" }).locator("dd");
  await rows(page).filter({ hasText: "아비도스 융화 재료" }).first().click();
  await expect(fact).toHaveText(new RegExp(`^[\\d,]+개${yesterdayKst()}$`));
  await rows(page).filter({ hasText: "운명의 돌파석" }).filter({ hasNotText: "위대한" }).click();
  await expect(fact).toHaveText("—");
});

test("'즐겨찾기만'은 즐겨찾기 품목만, 묶음 시세 요청 한 번, 못 구한 품목은 '집계 중' @regression", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const favorites = [
    { itemId: 6861012, name: "아비도스 융화 재료", tab: "REFINING", tier: 4, icon: null, grade: "희귀" },
    { itemId: 66102007, name: "운명의 파괴석 결정", tab: "REFINING", tier: 4, icon: null, grade: "영웅" },
    // A stale save: a tier on a tab without tiers (PM-프론트 P3 on #2262) — the api would refuse the whole batch for it.
    { itemId: 7000004, name: "합성 LIFE 품목 1", tab: "LIFE", tier: 4, icon: null, grade: "일반" },
  ];
  await page.addInitScript((list) => localStorage.setItem("loakraken:market-favorites", JSON.stringify(list)), favorites);
  const batches = [];
  page.on("request", (r) => new URL(r.url()).pathname === "/api/markets/items/prices" && batches.push(r.postDataJSON()));
  await gotoReady(page, "/market");
  const toggle = page.getByRole("list", { name: "즐겨찾기 품목" }).getByRole("button", { name: "즐겨찾기만" });
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  expect(batches, "켜기 전에는 묻지 않음").toEqual([]);
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("heading", { name: /즐겨찾기 시세/ })).toBeVisible();
  await expect(rows(page)).toHaveCount(3);
  await expect(rows(page).nth(0)).toContainText("아비도스 융화 재료");
  await expect(rows(page).nth(2)).toContainText("합성 LIFE 품목 1");
  // Not priced this time (PENDING): '집계 중', not a price.
  await expect(rows(page).nth(1)).toContainText("집계 중");
  await expect(board(page).getByRole("group", { name: "정렬" })).toBeHidden();
  await page.waitForTimeout(400);
  expect(batches.length, "묶음 요청").toBe(1);
  expect(batches[0].items.map((i) => i.itemId)).toEqual([6861012, 66102007, 7000004]);
  // The stale tier is not sent: the batch answers, and the good favourites with it.
  expect(batches[0].items[2]).toEqual({ itemId: 7000004, tab: "LIFE" });
  expect(batches[0].items[0]).toEqual({ itemId: 6861012, tab: "REFINING", tier: 4 });
  // Off again: the board as before.
  await toggle.click();
  await expect(page.getByRole("heading", { name: /재련 재료 시세/ })).toBeVisible();
  await expect(rows(page)).toHaveCount(10);
});

// PM-프론트 P3 on #2262: after a failure other than a rate limit the minute refresh stops (each read may rescan tabs);
// '다시 시도' still asks.
test("'즐겨찾기만'은 실패하면 1분 새로 고침을 멈춤 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.clock.install();
  await page.addInitScript(
    (list) => localStorage.setItem("loakraken:market-favorites", JSON.stringify(list)),
    [{ itemId: 6861012, name: "아비도스 융화 재료", tab: "REFINING", tier: 4, icon: null, grade: "희귀" }],
  );
  let asked = 0;
  await page.route(
    (url) => url.pathname === "/api/markets/items/prices",
    (route) => {
      asked++;
      return route.fulfill({ status: 502, contentType: "application/json", body: JSON.stringify({ ok: false, error: { code: "LOST_ARK_API_ERROR", status: 502 } }) });
    },
  );
  await page.goto("/market");
  await page.getByRole("list", { name: "즐겨찾기 품목" }).getByRole("button", { name: "즐겨찾기만" }).click();
  await expect.poll(() => asked).toBe(1);
  await page.clock.runFor(190_000);
  await page.waitForTimeout(300);
  expect(asked, "실패 뒤 저절로 다시 묻지 않음").toBe(1);
});
// #2262 CI (mobile-390 smoke): on phones the price and the day change sit left-aligned on one line; a refresh's ▲ in
// the flow widened the price (the change slid 15px right) and became the price cell's baseline (0.9px down). And a
// wider price (20G → 1,000G, two more digits) widened the content-sized price cell (the change slid 1px, CI 2nd run).
for (const width of [320, 390])
  test(`${width}: 1분 갱신의 ▲가 나오고 가격 자릿수가 늘어도(20G → 1,000G) 가격 칸 · 등락 자리는 그대로 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.clock.install();
    await page.route("**/api/markets/board?*", async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      // The first page comes from the server: every browser request is a minute refresh.
      if (new URL(route.request().url()).searchParams.get("tab") === "ENGRAVING_BOOK" && body.ok) {
        const first = body.envelope.data.items[0];
        first.currentMinPrice = 1_000;
        first.changeDay = (first.changeDay ?? 0) + 5;
      }
      await route.fulfill({ response, json: body });
    });
    await page.goto("/market?tab=ENGRAVING_BOOK");
    await page.waitForLoadState("load");
    const cells = rows(page).first().locator('[data-slot="change-mark"]');
    await expect(cells).toHaveCount(2);
    await expect(cells.first().locator("b")).toHaveText("20G");
    // The price cell's whole box; the day change's place (its width is its own text).
    const boxes = () =>
      cells.evaluateAll((list) => {
        const [price, change] = list.map((c) => c.getBoundingClientRect());
        return { price: price.toJSON(), change: { x: change.x, y: change.y } };
      });
    const before = await boxes();
    await page.clock.fastForward(61_000);
    await expect(cells.first()).toHaveAttribute("data-tone", "up");
    await expect(cells.first().locator("b")).toHaveText("1,000G");
    await expect(cells.first().getByText("▲")).toBeAttached();
    expect(await boxes()).toEqual(before);
  });

// PM-프론트 P2 on #2262: a refresh from short values to 7-digit ones — the price, yesterday's average (so the change is
// ▲123,456G) and the last trade — keeps every box of the row at 320 / 390: its height, the price cell, the change's
// place and each sub-line part's place and height (on phones each part has its own line: a 7-digit 전일 평균 wrapped
// the shared line and grew the row 17px). A non-first row: the first is also the detail above the board (≤860).
for (const width of [320, 390])
  test(`${width}: 1분 갱신으로 가격 · 전일 평균 · 최근 거래가 7자리가 돼도 줄의 모든 상자는 그대로 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.clock.install();
    await page.route("**/api/markets/board?*", async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      if (new URL(route.request().url()).searchParams.get("tab") === "ENGRAVING_BOOK" && body.ok) {
        const second = body.envelope.data.items[1];
        second.currentMinPrice = 9_999_999;
        second.yesterdayAvgPrice = 9_876_543;
        second.recentPrice = 9_999_000;
        second.changeDay = 1.25;
      }
      await route.fulfill({ response, json: body });
    });
    await page.goto("/market?tab=ENGRAVING_BOOK");
    await page.waitForLoadState("load");
    const row = rows(page).nth(1);
    const cells = row.locator('[data-slot="change-mark"]');
    await expect(cells).toHaveCount(2);
    await expect(cells.first().locator("b")).toHaveText(/^\d{1,3}G$/);
    const boxes = () =>
      row.evaluate((button) => {
        const [price, change] = [...button.querySelectorAll('[data-slot="change-mark"]')].map((c) => c.getBoundingClientRect());
        const parts = [...button.querySelectorAll("small > span:not([class*='sep'])")].map((p) => {
          const r = p.getBoundingClientRect();
          return { x: r.x, y: r.y, h: r.height };
        });
        return { row: button.getBoundingClientRect().height, price: price.toJSON(), change: { x: change.x, y: change.y }, parts };
      });
    const before = await boxes();
    await page.clock.fastForward(61_000);
    await expect(cells.first().locator("b")).toHaveText("9,999,999G");
    await expect(cells.nth(1)).toContainText("▲123,456G");
    await expect(row).toContainText("전일 평균 9,876,543G");
    expect(await boxes()).toEqual(before);
    // Each number and each part on one line (never broken in the middle).
    const lines = await row.evaluate((button) =>
      [...button.querySelectorAll('[data-slot="change-mark"] b, small > span:not([class*="sep"])')].map((el) => {
        // The drawn text only: a screen reader's twin (.sr-only, '상승 …', a11y audit P3-9) is a 1px box, not a line.
        const tops = [];
        for (const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); walk.nextNode(); ) {
          if (walk.currentNode.parentElement.closest(".sr-only")) continue;
          const range = document.createRange();
          range.selectNodeContents(walk.currentNode);
          for (const r of range.getClientRects()) if (r.width > 0) tops.push(Math.round(r.top));
        }
        return new Set(tops).size;
      }),
    );
    expect(lines.every((n) => n === 1), `줄 수 ${lines.join(",")}`).toBe(true);
    // The after-screen PM 총괄 asked for (#2262 A, 320 with 7-digit values).
    if (width === 320 && process.env.SHOTS_DIR)
      await row.screenshot({ path: `${process.env.SHOTS_DIR}/market-row-7digit-320.png` });
  });
// PM-프론트 P2 on #2262: the board keeps the last rows while the next answer comes, so a sort or a page swaps one set
// of rows for another. At 320 a set of short (one-line) names, sold one by one, swaps for long (two-line) names with a
// 4-digit bundle and 7-digit values: the list and the pager stay where they were, the bundle line stays one line.
test("320: 정렬 · 쪽을 바꿔 한 줄 이름 · 낱개 줄이 두 줄 이름 · 1,000개 묶음 · 7자리 줄로 바뀌어도 목록 높이 · 쪽 자리 그대로 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await page.route("**/api/markets/board?*", async (route) => {
    // A request the board cancelled (the next press replaced it) has nothing to answer: its response is already
    // disposed (a run threw 'Response has been disposed' here). Only that case is let go; any other fetch or JSON
    // error fails the test (a real api or shape problem must not pass).
    let response;
    let body;
    try {
      response = await route.fetch();
      body = await response.json();
    } catch (error) {
      if (/disposed|aborted|cancell?ed/i.test(String(error?.message))) return;
      throw error;
    }
    // The first page comes from the server: a browser request here is the new sort or page. A full page each time
    // (page 2 of this tab has one item: padded to ten, so the swap is ten rows for ten).
    if (body.ok) {
      const items = body.envelope.data.items;
      while (items.length && items.length < 10) items.push({ ...items[0], itemId: items[0].itemId * 100 + items.length });
    }
    if (body.ok)
      for (const [i, item] of body.envelope.data.items.entries()) {
        // Two lines at 320; the first one past three (cut at two, the full name still read).
        item.name =
          i === 0
            ? "아주 아주 긴 이름을 가진 합성 재련 재료 묶음, 세 줄을 넘게 이어지는 이름 1"
            : `아주 긴 이름의 합성 재련 재료 묶음 ${i + 1}`;
        item.bundleCount = 1_000;
        item.currentMinPrice = 9_999_999_900;
        item.recentPrice = 9_999_999_900;
        item.yesterdayAvgPrice = 9_876_543;
      }
    await route.fulfill({ response, json: body });
  });
  await gotoReady(page, "/market");
  const list = board(page).locator("ul").first();
  const pager = board(page).getByRole("navigation", { name: "페이지" });
  await expect(rows(page).first()).toBeVisible();
  // The pager in the page (a page button scrolls the page, so not on screen): since #2279 / #2280 the detail above the
  // board at 860 and under holds its title's three lines and its facts' small lines, so the new first row moves
  // nothing above the list either.
  const read = async () => ({
    list: (await list.boundingBox()).height,
    pager: await pager.evaluate((nav) => nav.getBoundingClientRect().top + window.scrollY),
  });
  const before = await read();
  for (const act of [
    () => board(page).getByRole("group", { name: "정렬" }).getByRole("button", { name: "고가" }).click(),
    () => pager.getByRole("button", { name: "2" }).click(),
  ]) {
    await act();
    await expect(rows(page).nth(1)).toContainText("아주 긴 이름의 합성 재련 재료 묶음");
    expect(await read()).toEqual(before);
  }
  // Every name box two lines tall (the longest cut at two), and each bundle line one line.
  const lines = await rows(page).evaluateAll((buttons) =>
    buttons.map((button) => {
      const count = (node) => {
        const range = document.createRange();
        range.selectNodeContents(node);
        return new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top))).size;
      };
      const bundle = [...button.querySelectorAll("small > span")].find((s) => s.textContent.includes("개당"));
      const name = button.querySelector("strong");
      const nameLines = name.getBoundingClientRect().height / parseFloat(getComputedStyle(name).lineHeight);
      return { name: Math.round(nameLines * 100) / 100, bundle: bundle ? count(bundle) : 0 };
    }),
  );
  expect(lines.every((l) => l.name === 2 && l.bundle === 1), JSON.stringify(lines)).toBe(true);
  // The cut name is whole for a screen reader.
  await expect(rows(page).first()).toContainText("세 줄을 넘게 이어지는 이름 1");
});
// PM-프론트 P2 on #2262: a skeleton row is a real phone row's height, bundles or not — 즐겨찾기만's loading rows → its
// rows (a bundle item among items sold one by one) keep the list's height at 320.
test("320: '즐겨찾기만'의 빈 줄 → 줄(묶음 · 낱개 섞임)에도 목록 높이 그대로 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  const favorites = [
    { itemId: 6861012, name: "아비도스 융화 재료", tab: "REFINING", tier: 4, icon: null, grade: "희귀" },
    { itemId: 66102007, name: "운명의 파괴석 결정", tab: "REFINING", tier: 4, icon: null, grade: "영웅" },
  ];
  await page.addInitScript((list) => localStorage.setItem("loakraken:market-favorites", JSON.stringify(list)), favorites);
  let release;
  const held = new Promise((resolve) => (release = resolve));
  await page.route(
    (url) => url.pathname === "/api/markets/items/prices",
    async (route) => {
      await held;
      // One of the two sold in bundles (the mock's answer has none): '100개 · 개당 …' on that row only.
      const response = await route.fetch();
      const body = await response.json();
      const priced = (function find(node) {
        if (Array.isArray(node) && node.some((x) => x && typeof x === "object" && "itemId" in x)) return node;
        if (node && typeof node === "object") for (const v of Object.values(node)) { const f = find(v); if (f) return f; }
        return null;
      })(body);
      const fusion = priced?.find((x) => x.itemId === 6861012);
      if (fusion) fusion.bundleCount = 100;
      await route.fulfill({ response, json: body });
    },
  );
  await gotoReady(page, "/market");
  await page.getByRole("list", { name: "즐겨찾기 품목" }).getByRole("button", { name: "즐겨찾기만" }).click();
  const list = board(page).locator("ul").first();
  await expect(list).toHaveAttribute("aria-busy", "true");
  const skeleton = (await list.boundingBox()).height;
  release();
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).filter({ hasText: "개당" })).toHaveCount(1);
  expect((await list.boundingBox()).height).toBe(skeleton);
});
// #2281 (PM-프론트 P3 on #2262): on phones the tier badge has its own slot at the name's first line: in the flow after
// the name, a name that filled the two held lines pushed 'T4' into the cut third line. At 320 / 390 rows whose names
// run past two lines (a tier tab) show every badge whole, and the rows keep their height.
for (const width of [320, 390])
  test(`${width}: 두 줄을 넘는 이름에도 티어 배지가 보이고 줄 높이 그대로 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.route("**/api/markets/board?*", async (route) => {
      let response;
      let body;
      try {
        response = await route.fetch();
        body = await response.json();
      } catch (error) {
        if (/disposed|aborted|cancell?ed/i.test(String(error?.message))) return;
        throw error;
      }
      // The first page comes from the server: a browser request here is the new sort.
      if (body.ok)
        for (const [i, item] of body.envelope.data.items.entries())
          item.name = `아주 아주 긴 이름을 가진 합성 재련 재료 묶음, 두 줄을 넘게 이어지는 이름 ${i + 1}`;
      await route.fulfill({ response, json: body });
    });
    await gotoReady(page, "/market");
    const rowHeight = async () => (await rows(page).first().boundingBox()).height;
    const before = await rowHeight();
    await board(page).getByRole("group", { name: "정렬" }).getByRole("button", { name: "고가" }).click();
    await expect(rows(page).first()).toContainText("두 줄을 넘게 이어지는 이름 1");
    const badges = await rows(page).evaluateAll((buttons) =>
      buttons.map((button) => {
        const strong = button.querySelector("strong");
        const badge = strong.querySelector(":scope > i");
        if (!badge) return "배지 없음";
        // On screen first (elementFromPoint sees only the viewport) — the ROW, not the badge: the name box clips
        // (overflow hidden) and so scrolls itself, and scrolling the badge into view brought a cut one back.
        button.scrollIntoView({ block: "center" });
        strong.scrollTop = 0;
        const s = strong.getBoundingClientRect();
        const b = badge.getBoundingClientRect();
        const inside = b.top >= s.top - 0.5 && b.bottom <= s.bottom + 0.5 && b.left >= s.left - 0.5 && b.right <= s.right + 0.5;
        const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
        return inside && badge.contains(hit) ? "ok" : `잘림 ${JSON.stringify({ s: [s.top, s.bottom, s.right], b: [b.top, b.bottom, b.right] })}`;
      }),
    );
    expect(badges.filter((x) => x !== "ok"), "티어 배지").toEqual([]);
    expect(await rowHeight()).toBe(before);
  });
// #2282 review (PM-프론트 P3): the badge slot comes from the name's start tag, not from the badge, which arrives after
// the name text: a first HTML cut between them drew the name wider and it rewrapped when the badge came. At 320 on a
// tier tab, names that wrap one way with the slot and another without it: each row as such a cut leaves it (the badge
// not there yet) wraps its name exactly as the finished row. (A rewrap keeps the text's start, so the layout-shift
// probe of cutEverywhere does not see it: the line boxes are compared instead.)
test("320: 티어 탭 이름이 배지보다 먼저 와도(첫 HTML이 그 사이에서 끊겨도) 이름의 줄바꿈이 그대로 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  const WORDS = ["합성", "재련", "재료", "묶음", "상자", "선택", "결정", "강화", "업화", "전율"];
  await page.route("**/api/markets/board?*", async (route) => {
    let response;
    let body;
    try {
      response = await route.fetch();
      body = await response.json();
    } catch (error) {
      if (/disposed|aborted|cancell?ed/i.test(String(error?.message))) return;
      throw error;
    }
    // 3 to 8 short words: around the width where the badge slot makes a name wrap (about 173px without, 143 with).
    if (body.ok) for (const [i, item] of body.envelope.data.items.entries()) item.name = WORDS.slice(0, 3 + (i % 6)).join(" ");
    await route.fulfill({ response, json: body });
  });
  await gotoReady(page, "/market");
  await board(page).getByRole("group", { name: "정렬" }).getByRole("button", { name: "고가" }).click();
  await expect(rows(page).first()).toContainText("합성 재련 재료");
  await page.evaluate(() => document.fonts.ready);
  const rewrapped = await rows(page).evaluateAll((buttons) => {
    const lines = (strong) => {
      const text = [...strong.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
      const range = document.createRange();
      range.selectNodeContents(text);
      return [...range.getClientRects()].filter((r) => r.width > 0).map((r) => `${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)}`).join(" ");
    };
    const out = [];
    for (const button of buttons) {
      const strong = button.querySelector("strong");
      const badge = strong.querySelector(":scope > i");
      if (!badge) {
        out.push("배지 없음");
        continue;
      }
      const whole = lines(strong);
      // The cut: the name came, its badge not yet.
      const next = badge.nextSibling;
      badge.remove();
      const cut = lines(strong);
      strong.insertBefore(badge, next);
      if (cut !== whole) out.push(`${strong.textContent.trim().slice(0, 20)}: ${cut} → ${whole}`);
    }
    return out;
  });
  expect(rewrapped, "배지가 오기 전과 뒤의 이름 줄").toEqual([]);
});