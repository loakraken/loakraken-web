// 회귀(#2596): 홈 카드 가운데 일정 · 재련 재료 시세 · 최근 검색은 카드 전체를 화면 가까이 올 때 그렸고(home.module.css
// .deferred), 그 전에는 카드마다 정해 둔 높이 하나를 잡았다. 그린 높이는 그보다 컸다: 일정은 휴대폰에서 최대 152px(줄이
// 폭에 따라 접히고 날마다 다르다), 최근 검색은 최대 515px(이 브라우저에 저장된 최대 10줄, 서버는 모른다), 시세는 37px(품목
// 아이콘이 있는 실제 모습으로는 93px). 그래서 아직 그리지 않은 카드가 건너뛰거나 스크롤바를 끌어 화면 위쪽에 걸리면 카드가
// 그려지며 그 아래 내용이 밀렸다. 짧은 화면(568, 가로로 눕힌 360)에서는 첫 그림 전에 그리는 범위 밖이라 실제로 일어난다.
// 이제 일정과 최근 검색은 카드를 바로 그리고, 시세는 카드를 바로 그리고 목록만 제 줄 수만큼의 높이로 미룬다.
// 이 시험은 카드가 보일 수 있는 모습을 만들고(시세: 첫 HTML의 6줄 · 아이콘 있는 6줄 · 3줄, 최근 검색: 10줄), 카드 머리가
// 화면 위에 걸리게 건너뛰거나 끌어 내린 뒤, 카드 높이와 그 아래 내용의 화면 위치, 스크롤 위치가 그대로인지(0px), 흔들림
// (layout-shift)이 0인지 본다. 서버의 시세 조회를 목 실패 장치로 실패시키는 경우가 있어, 이 파일은 isolated 프로젝트(워커
// 하나)에서 차례로 돌고 끝날 때마다 예약을 지운다.
import { test, expect } from "../support/fixtures.mjs";
import { watchShifts, shiftMark, shiftsSince } from "../support/shifts.mjs";

const MOCK = process.env.E2E_MOCK_URL ?? `http://127.0.0.1:${process.env.E2E_MOCK_PORT ?? 3201}`;
const MARKET = { backend: "/api/v1/markets/board", browser: "**/api/markets/board?*" };
// An official CDN icon as the real answer carries (the test's browser gets a 1x1 picture for it: support/fixtures.mjs).
const ICON = "https://cdn-lostark.game.onstove.com/efui_iconatlas/use/use_9_47.png";

// The real answer with its data changed: the shape stays the site's own ({ ok, envelope: { code, message, data } }).
const edited = (change) => async (route) => {
  const response = await route.fetch();
  const json = await response.json();
  change(json.envelope.data);
  await route.fulfill({ response, json });
};

// Saved searches (this browser's own list, lib/character/recent.ts): made-up names, two lines each.
const saved = (n) =>
  Array.from({ length: n }, (_, i) => ({
    name: `시험캐릭터${i + 1}`,
    server: "시험서버",
    className: "시험직업",
    itemLevel: 1700 + i,
    combatPower: 4000 + i * 10,
    at: Date.now() - i * 60e3,
  }));

// `answer`: the server's market ask fails once (its first HTML then has no list) and the browser's is answered so.
// `shows`: what is on the card when it is ready. `rows`: the market list's row count (each row one height).
const CARDS = [
  {
    name: "일정",
    heading: "schedule-heading",
    looks: [{ name: "오늘", tall: true, shows: (card) => card.locator("section[aria-label]").first() }],
  },
  {
    name: "재련 재료 시세",
    heading: "market-heading",
    list: true,
    looks: [
      { name: "첫 HTML의 6줄", tall: true, rows: 6, shows: (card) => card.getByRole("listitem").nth(5) },
      {
        name: "아이콘 있는 6줄",
        tall: true,
        rows: 6,
        answer: () => edited((data) => data.items.forEach((item) => (item.icon = ICON))),
        shows: (card) => card.locator("li img").nth(5),
      },
      {
        name: "아이콘 있는 3줄",
        rows: 3,
        answer: () => edited((data) => void (data.items = data.items.slice(0, 3).map((item) => ({ ...item, icon: ICON })))),
        shows: (card) => card.locator("li img").nth(2),
      },
    ],
  },
  {
    name: "최근 검색",
    heading: "recent-heading",
    looks: [{ name: "저장된 10줄", tall: true, saved: 10, shows: (card) => card.getByRole("listitem").nth(9) }],
  },
];

// Short screens, where these cards are past the reach Chrome draws before the first paint (home.module.css), and a
// phone on its side.
const SCREENS = [
  { width: 320, height: 568 },
  { width: 360, height: 568 },
  { width: 768, height: 568 },
  { width: 1280, height: 568 },
  { width: 740, height: 360 },
];

// Scrolls in `steps` equal steps (1: one jump; more: a scrollbar dragged down, a frame drawn between steps) to where the
// card's head is just above the screen's top, so what is left of the card fills the top of the screen. Around each
// step: the card's height and the page position of what comes under it before the scroll (Chrome may draw a card that
// comes near the screen in the very layout that follows the scroll, so after it is too late), then, near the screen,
// frames until it is drawn and two more. `grew`: the card's height change. `moved`: how far what is under the card is
// on screen from where the scroll alone puts it. `corrected`: how far the browser moved the scroll position itself.
const goDown = (page, heading, steps) =>
  page.evaluate(
    async ({ heading, steps }) => {
      const frame = () => new Promise((done) => requestAnimationFrame(() => done()));
      const card = document.querySelector(`section[aria-labelledby='${heading}']`);
      // The last card of a column: the page's footer (it moves only if the cards above it change the page's length).
      const below = card.nextElementSibling ?? document.querySelector("footer");
      const list = card.querySelector("ul[class*='_market']");
      const parts = () => [card.firstElementChild, list?.firstElementChild].filter(Boolean);
      const waiting = () => parts().some((el) => !el.checkVisibility({ contentVisibilityAuto: true }));
      const before = waiting();
      const target = card.getBoundingClientRect().top + scrollY + 20;
      const start = scrollY;
      const moves = [];
      for (let i = 1; i <= steps; i++) {
        const height = card.getBoundingClientRect().height;
        const at = below.getBoundingClientRect().top + scrollY;
        const asked = Math.round(start + ((target - start) * i) / steps);
        window.scrollTo({ top: asked, behavior: "instant" });
        const box = card.getBoundingClientRect();
        const near = box.bottom > -innerHeight && box.top < 2 * innerHeight;
        for (let n = 0; near && waiting() && n < 60; n++) await frame();
        await frame();
        await frame();
        moves.push({
          grew: card.getBoundingClientRect().height - height,
          moved: below.getBoundingClientRect().top - (at - asked),
          corrected: scrollY - asked,
        });
      }
      await frame();
      const round = (n) => Math.round(n * 10) / 10;
      // The market list: each row's height (the first has no line above it) and the list's inside against its held height.
      const rows = list ? [...list.children].map((li, i) => round(li.getBoundingClientRect().height + (i ? 0 : 1))) : [];
      let held = null;
      let inside = null;
      if (list) {
        const style = getComputedStyle(list);
        held = style.contentVisibility === "auto" ? round(parseFloat(style.containIntrinsicBlockSize.split(" ").at(-1))) : null;
        inside = round(list.getBoundingClientRect().height - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom));
      }
      return {
        rows,
        held,
        inside,
        waiting: before,
        drawn: !waiting(),
        grew: round(moves.reduce((sum, m) => sum + Math.abs(m.grew), 0)),
        moved: round(moves.reduce((sum, m) => sum + Math.abs(m.moved), 0)),
        corrected: round(moves.reduce((sum, m) => sum + Math.abs(m.corrected), 0)),
        steps: moves.map((m) => `${round(m.grew)}/${round(m.moved)}/${round(m.corrected)}`).join(" "),
      };
    },
    { heading, steps },
  );

test.describe("홈 일정 · 시세 · 최근 검색: 건너뛰거나 끌어 내려 와도 카드 아래가 밀리지 않는다 @regression", () => {
  test.afterEach(async ({ page, request }) => {
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await request.delete(`${MOCK}/__fail`);
  });

  const MOVES = [
    { name: "건너뛰기", steps: 1, looks: () => true },
    // A scrollbar dragged down: the tall looks.
    { name: "끌기", steps: 8, looks: (look) => look.tall },
  ];
  for (const { width, height } of SCREENS)
    for (const card of CARDS)
      for (const move of MOVES)
        for (const look of card.looks.filter(move.looks))
          test(`${width}x${height} ${card.name} ${look.name} ${move.name}: 카드가 그려져도 카드 아래 내용이 그대로다`, async ({ page, request }) => {
            if (look.answer) {
              expect((await request.post(`${MOCK}/__fail`, { data: { path: MARKET.backend, status: 502, times: 1 } })).ok()).toBe(true);
              const answer = look.answer();
              await page.route(MARKET.browser, (route) => (route.request().method() === "GET" ? answer(route) : route.continue()));
            }
            if (look.saved)
              await page.addInitScript((list) => localStorage.setItem("loakraken:recent", JSON.stringify(list)), saved(look.saved));
            await watchShifts(page);
            await page.setViewportSize({ width, height });
            await page.goto("/");
            await page.waitForFunction(() => window.__lkHydrated);
            const section = page.locator(`section[aria-labelledby='${card.heading}']`);
            await expect(look.shows(section)).toBeAttached();
            // The frame that drew this look has given its layout shifts (a load before the jump is not what is measured).
            await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
            const mark = await shiftMark(page);
            const label = `${width}x${height} ${card.name} ${look.name} ${move.name}`;
            const got = await goDown(page, card.heading, move.steps);
            const shift = await shiftsSince(page, mark);
            console.log(`[deferred-jump] ${label}: ${JSON.stringify(got)} 흔들림 ${shift.all.toFixed(4)}`);
            // The market list still waits when the reader comes on these screens: what the jump is about.
            if (card.list) expect(got.waiting, `${label}: 건너뛰기 전에는 목록을 아직 그리지 않았다`).toBe(true);
            expect(got.drawn, `${label}: 건너뛴 뒤 카드가 그려졌다`).toBe(true);
            if (look.rows) {
              expect(got.rows.length, `${label}: 줄 수`).toBe(look.rows);
              // One height per row, icon or not (each row is one line, as tall as the icon): what --rows counts on.
              expect(Math.max(...got.rows) - Math.min(...got.rows), `${label}: 줄 높이가 모두 같다 (${got.rows.join(", ")})`).toBeLessThan(0.5);
              expect(Math.round(got.inside), `${label}: 목록 높이 = 잡아 둔 높이 (${JSON.stringify(got)})`).toBe(Math.round(got.held));
            }
            expect(Math.round(got.grew), `${label}: 그려지며 카드 높이가 바뀜 (높이/아래/스크롤: ${got.steps})`).toBe(0);
            expect(Math.round(got.moved), `${label}: 카드 아래 내용이 화면에서 움직임 (높이/아래/스크롤: ${got.steps})`).toBe(0);
            expect(Math.round(got.corrected), `${label}: 브라우저가 스크롤 위치를 고침 (높이/아래/스크롤: ${got.steps})`).toBe(0);
            expect(shift.all, `${label}: 흔들림 (${shift.moved})`).toBe(0);
          });
});

// 회귀(#2601의 원인, #2596): 느린 CI에서 '인기 검색 캐릭터'로 건너뛰면, 그 위의 아직 그리지 않은 최근 검색 카드가 그 순간
// 그려지며 커졌다(84.7px). 브라우저가 스크롤 위치를 84px 고쳐 주어도 0.7px이 남아 인기 카드 건너뛰기 시험이 가끔 실패했다
// (320, CPU 6배 느리게에서 18번 중 7번). 같은 조건(320 × 800, CPU 6배 느리게)에서 인기 카드로 건너뛴 뒤, 그 위의 카드들이
// 높이를 그대로 지키는지(그려져도 0px), 인기 카드 아래 내용이 움직이지 않는지 본다. 저장된 최근 검색이 없을 때와 10줄일 때.
test.describe("홈 320, CPU 6배 느리게: 인기 카드로 건너뛰어도 그 위 카드가 커지지 않는다 @regression", () => {
  for (const n of [0, 10])
    test(`최근 검색 ${n}줄: 위 카드 높이와 인기 카드 아래가 그대로다`, async ({ page }) => {
      if (n) await page.addInitScript((list) => localStorage.setItem("loakraken:recent", JSON.stringify(list)), saved(n));
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 6 });
      await watchShifts(page);
      await page.setViewportSize({ width: 320, height: 800 });
      await page.goto("/");
      await page.waitForFunction(() => window.__lkHydrated);
      const popular = page.locator("section[aria-labelledby='popular-heading']");
      await expect(popular.getByRole("listitem").nth(9)).toBeAttached();
      if (n) await expect(page.locator("section[aria-labelledby='recent-heading']").getByRole("listitem").nth(n - 1)).toBeAttached();
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
      const mark = await shiftMark(page);
      const got = await page.evaluate(async () => {
        const frame = () => new Promise((done) => requestAnimationFrame(() => done()));
        const card = document.querySelector("section[aria-labelledby='popular-heading']");
        const below = card.nextElementSibling;
        // Every home card above the popular one (one column at 320), and what in them may wait to be drawn.
        const all = [...document.querySelectorAll("[class*='deferred'] > [class*='column'] > *")];
        const above = all.filter((el) => el.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING);
        const parts = (el) => [el.firstElementChild, el.querySelector("ol[class*='_popular'], ul[class*='_market']")?.firstElementChild].filter(Boolean);
        const skipped = (els) => els.flatMap(parts).filter((el) => !el.checkVisibility({ contentVisibilityAuto: true })).length;
        const heights = () => above.map((el) => el.getBoundingClientRect().height);
        const before = heights();
        const waitingAbove = skipped(above);
        // The recent-search card right before the jump: whether it may wait to be drawn, and whether it still does.
        const recent = document.querySelector("section[aria-labelledby='recent-heading']");
        const recentMayWait = getComputedStyle(recent).contentVisibility === "auto";
        const recentWaiting = !recent.firstElementChild.checkVisibility({ contentVisibilityAuto: true });
        const at = below.getBoundingClientRect().top + scrollY;
        const asked = Math.round(card.getBoundingClientRect().top + scrollY + 20);
        window.scrollTo({ top: asked, behavior: "instant" });
        for (let i = 0; (skipped(above) || skipped([card])) && i < 60; i++) await frame();
        await frame();
        await frame();
        const after = heights();
        const round = (v) => Math.round(v * 10) / 10;
        return {
          waitingAbove,
          recentMayWait,
          recentWaiting,
          drawn: !skipped(above) && !skipped([card]),
          grew: above.map((el, i) => `${el.getAttribute("aria-labelledby") ?? el.tagName}:${round(after[i] - before[i])}`),
          most: round(Math.max(...after.map((h, i) => Math.abs(h - before[i])))),
          moved: round(below.getBoundingClientRect().top - (at - asked)),
          corrected: round(scrollY - asked),
        };
      });
      const shift = await shiftsSince(page, mark);
      const label = `320 CPU 6배, 최근 검색 ${n}줄`;
      console.log(`[deferred-jump] ${label}: ${JSON.stringify(got)} 흔들림 ${shift.all.toFixed(4)}`);
      // Precondition: a recent-search card that may wait to be drawn must still be waiting when the jump starts, or
      // this run tests nothing (a fast machine may have drawn it already). Drawn at once (#2596) there is nothing to wait.
      if (got.recentMayWait) expect(got.recentWaiting, `${label}: 전제 조건 — 건너뛰기 직전에 최근 검색 카드를 아직 그리지 않았어야 한다`).toBe(true);
      expect(got.drawn, `${label}: 건너뛴 뒤 다 그려졌다`).toBe(true);
      expect(got.most, `${label}: 인기 카드 위의 카드가 그려지며 높이가 바뀜 (${got.grew.join(", ")})`).toBeLessThan(0.5);
      expect(Math.round(got.moved), `${label}: 인기 카드 아래 내용이 화면에서 움직임 (${JSON.stringify(got)})`).toBe(0);
      expect(Math.round(got.corrected), `${label}: 브라우저가 스크롤 위치를 고침 (${JSON.stringify(got)})`).toBe(0);
      expect(shift.all, `${label}: 흔들림 (${shift.moved})`).toBe(0);
    });
});
