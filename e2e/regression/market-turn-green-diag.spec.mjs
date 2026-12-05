// 회귀(#2279, PM 총괄 12-02): 860 이하에서 상세는 시세판 위에 있고 시세판의 첫 줄 품목을 보여 준다. 정렬 · 쪽으로 첫 줄
// 품목이 바뀌어 이름 길이가 달라져도 상세 제목은 세 줄 자리를 붙잡고(세 줄을 넘으면 거기서 자름, 전체 이름은 읽히고 title에
// 있음), 아래 시세판은 그 자리 그대로(흔들림 0). 전에는 제목 줄 수가 이름을 따라 바뀌어 시세판이 움직였음(develop 320: 1 → 3줄,
// +48.6px). 살아 있는 시세판의 이름은 320에서 모두 한두 줄(가장 긴 이름 19자).
import { test, expect, gotoReady } from "../support/fixtures.mjs";
import { watchShifts } from "../support/shifts.mjs";

const LONGEST_REAL = "강화 재봉술 : 업화 [19-20]";
const PAST_THREE = "아주 아주 긴 이름을 가진 합성 재련 재료 묶음, 세 줄을 넘게 이어지는 이름, 네 줄째까지 가는 이름";

// Board time: the mock stamps each board 60 s before the request, so a minute could turn between the first load and a
// sort and change the note under the list ('…:40' → '…:41' is 2px narrower, CI 12-05). The tests below check the
// detail and the board's rows, not that note, so every board they get keeps the first one's time.
const board = (page) => page.locator('section[aria-labelledby="board-heading"]');
const detail = (page) => page.locator("section").filter({ has: page.getByRole("heading", { name: "시세 추이" }) }).first();

for (const width of [320, 390])
  test(`${width}: 정렬 · 쪽으로 첫 줄 이름이 짧은 이름 → 가장 긴 실제 이름 → 세 줄 넘는 이름이 돼도 상세 제목 세 줄, 시세판 자리 그대로 (분 바뀜 강제 · 고친 검사) @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    let shown = null;
    let observedAt = null; // board time, see the top of the file
    await page.route("**/api/markets/board?*", async (route) => {
      // A request the board cancelled (the next press replaced it) has nothing to answer; any other error fails.
      let response;
      let body;
      try {
        response = await route.fetch();
        body = await response.json();
        // 분 바뀜 강제(진단): 첫 화면은 실제 시각(서버에서 그림), 정렬 · 쪽 바꿈 뒤는 06:11(1이 좁아 줄이 짧아짐).
        if (body.ok) body.envelope.data.observedAt = shown ? "2026-12-05T21:11:30Z" : "2026-12-05T21:10:30Z";
      } catch (error) {
        if (/disposed|aborted|cancell?ed/i.test(String(error?.message))) return;
        throw error;
      }
      // The new sort or page answers with the very rows on screen (the answer's own sort and page kept), only the
      // first row's name changed: the detail then differs by its title alone (bundle, values and facts the same).
      if (body.ok) body.envelope.data.observedAt = observedAt ??= body.envelope.data.observedAt;
      if (body.ok && shown) {
        body.envelope.data.items = structuredClone(shown);
        body.envelope.data.items[0].name = route.request().url().includes("page=2") ? PAST_THREE : LONGEST_REAL;
      }
      await route.fulfill({ response, json: body });
    });
    await gotoReady(page, "/market");
    const title = detail(page).locator("header strong");
    await expect(title).toBeVisible();
    // The rows the server drew (the default board: 재련 재료, T4, page 1), read once through the same route.
    shown = await page.evaluate(async () => {
      const answer = await (await fetch("/api/markets/board?tab=REFINING&tier=4&page=1&sort=default")).json();
      return answer.envelope.data.items;
    });
    const shortName = (await title.textContent()).trim();
    const read = () =>
      page.evaluate(() => {
        const det = [...document.querySelectorAll("section")].find((s) => s.querySelector("h3") && /시세 추이/.test(s.textContent));
        const strong = det.querySelector("header strong");
        const boardBox = document.querySelector('section[aria-labelledby="board-heading"]').getBoundingClientRect();
        return {
          boardFromDetail: boardBox.top - det.getBoundingClientRect().top,
          title: strong.getBoundingClientRect().height,
          lines: Math.round((strong.getBoundingClientRect().height / parseFloat(getComputedStyle(strong).lineHeight)) * 100) / 100,
        };
      });
    const before = await read();
    expect(before.lines, "제목은 세 줄 자리").toBe(3);
    const logged = await page.evaluate(() => window.__shiftLog.length);
    for (const [act, name] of [
      [() => board(page).getByRole("group", { name: "정렬" }).getByRole("button", { name: "고가" }).click(), LONGEST_REAL],
      [() => board(page).getByRole("navigation", { name: "페이지" }).getByRole("button", { name: "2" }).click(), PAST_THREE],
    ]) {
      await act();
      await expect(title).toHaveText(name);
      await page.waitForTimeout(500);
      expect(await read()).toEqual(before);
      await expect(title).toHaveAttribute("title", name);
    }
    expect(shortName.length).toBeLessThan(LONGEST_REAL.length);
    expect(await page.evaluate((from) => window.__shiftLog.slice(from), logged), "흔들림").toEqual([]);
  });

// #2280 review: a sort or a page that swaps the first row between an item sold one by one (no 개당 line, no volume yet)
// and a bundle (개당 line, volume's day) keeps the detail's height and the board's place at 320, 390 and 860: those
// small lines are held for every item at 860 and under.
for (const width of [320, 390, 860])
  test(`${width}: 정렬 · 쪽으로 첫 줄이 낱개 ↔ 묶음으로 바뀌어도 상세 높이 · 시세판 자리 그대로 (분 바뀜 강제 · 고친 검사) @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    let shown = null;
    let observedAt = null; // board time, see the top of the file
    await page.route("**/api/markets/board?*", async (route) => {
      let response;
      let body;
      try {
        response = await route.fetch();
        body = await response.json();
        // 분 바뀜 강제(진단): 첫 화면은 실제 시각(서버에서 그림), 정렬 · 쪽 바꿈 뒤는 06:11(1이 좁아 줄이 짧아짐).
        if (body.ok) body.envelope.data.observedAt = shown ? "2026-12-05T21:11:30Z" : "2026-12-05T21:10:30Z";
      } catch (error) {
        if (/disposed|aborted|cancell?ed/i.test(String(error?.message))) return;
        throw error;
      }
      if (body.ok) body.envelope.data.observedAt = observedAt ??= body.envelope.data.observedAt;
      if (body.ok && shown) {
        body.envelope.data.items = structuredClone(shown);
        const first = body.envelope.data.items[0];
        // The sort: a bundle with its volume; page 2: one sold by itself with no volume yet.
        if (route.request().url().includes("page=2")) Object.assign(first, { bundleCount: 1, tradesYesterday: null, trades7d: null, volumeDate: null });
        else Object.assign(first, { bundleCount: 100 });
      }
      await route.fulfill({ response, json: body });
    });
    await gotoReady(page, "/market");
    const facts = detail(page).locator("dl").first();
    await expect(facts).toBeVisible();
    shown = await page.evaluate(async () => {
      const answer = await (await fetch("/api/markets/board?tab=REFINING&tier=4&page=1&sort=default")).json();
      return answer.envelope.data.items;
    });
    const read = () =>
      page.evaluate(() => {
        const det = [...document.querySelectorAll("section")].find((s) => s.querySelector("h3") && /시세 추이/.test(s.textContent));
        const boardBox = document.querySelector('section[aria-labelledby="board-heading"]').getBoundingClientRect();
        const box = det.getBoundingClientRect();
        return { boardFromDetail: boardBox.top - box.top, detail: box.height };
      });
    const before = await read();
    const logged = await page.evaluate(() => window.__shiftLog.length);
    for (const [act, check] of [
      [() => board(page).getByRole("group", { name: "정렬" }).getByRole("button", { name: "고가" }).click(), /개당/],
      [() => board(page).getByRole("navigation", { name: "페이지" }).getByRole("button", { name: "2" }).click(), /전일 거래량—/],
    ]) {
      await act();
      await expect(facts).toContainText(check);
      await page.waitForTimeout(500);
      expect(await read()).toEqual(before);
    }
    expect(await page.evaluate((from) => window.__shiftLog.slice(from), logged), "흔들림").toEqual([]);
  });