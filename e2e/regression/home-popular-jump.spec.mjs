// 회귀(#2593): 홈 '인기 검색 캐릭터' · '인기 길드' 카드는 화면 가까이 올 때 그린다(home.module.css .deferred). 그리기 전에는
// 4줄로 잰 높이(인기 250px)를 잡아 두었는데, 실제 목록과 불러오는 동안의 회색 줄은 10줄이다. 그래서 스크롤바를 끌거나 한 번에
// 건너뛰어, 아직 그리지 않은 카드가 화면 위쪽에 걸리면 카드가 그려지며 그 아래 내용이 약 370px 밀렸다.
// 이 시험은 카드가 보일 수 있는 모습을 하나씩 만든다: 첫 HTML의 10줄, 늦게 온 4줄, 회색 줄, 집계 중, 실패. 그리고 카드 머리가
// 화면 위에 걸리게 건너뛰거나 끌어 내린 뒤, 카드가 그려지는 동안 카드 높이와 그 아래 내용의 화면 위치가 그대로인지(0px),
// 흔들림(layout-shift)이 0인지 본다. 320 · 360 · 768 · 1280.
// 서버의 조회를 목 실패 장치로 실패시키는 경우가 있어, 이 파일은 isolated 프로젝트(워커 하나)에서 차례로 돌고 끝날 때마다
// 예약을 지운다.
import { test, expect } from "../support/fixtures.mjs";
import { watchShifts, shiftMark, shiftsSince } from "../support/shifts.mjs";
import { rememberFullLists } from "../support/popular-shapes.mjs";

const MOCK = process.env.E2E_MOCK_URL ?? `http://127.0.0.1:${process.env.E2E_MOCK_PORT ?? 3201}`;

const CARDS = [
  { name: "인기 검색 캐릭터", heading: "popular-heading", backend: "/api/v1/characters/popular", browser: "**/api/characters/popular?*" },
  { name: "인기 길드", heading: "popular-guilds-heading", backend: "/api/v1/guilds/popular", browser: "**/api/guilds/popular?*" },
];

// The real answer with its data changed: the shape stays the site's own ({ ok, envelope: { code, message, data } }).
const edited = (change) => async (route) => {
  const response = await route.fetch();
  const json = await response.json();
  change(json.envelope.data);
  await route.fulfill({ response, json });
};

// How the card looks when the reader comes to it. `answer`: the server's ask fails once (its first HTML then has no
// list) and the browser's ask is answered so; none: the first HTML's own list. `shows`: what is on the card then.
// `list`: the card has a list (or grey rows) that waits to be drawn.
const LOOKS = [
  { name: "첫 HTML의 10줄", list: true, shows: (card) => card.getByRole("listitem").nth(9) },
  { name: "늦게 온 4줄", list: true, answer: () => edited((data) => void (data.items = data.items.slice(0, 4))), shows: (card) => card.getByRole("listitem").nth(3) },
  // Never answered: the card stays on its grey rows (a full list's height).
  { name: "회색 줄", list: true, answer: () => () => new Promise(() => {}), shows: (card) => card.locator("ol[aria-hidden='true'] li").nth(9) },
  { name: "집계 중", list: false, answer: () => edited((data) => void (data.sampleStatus = "COLLECTING")), shows: (card) => card.getByText(/아직 순위를 집계하고 있어요/) },
  {
    name: "실패",
    list: false,
    answer: () => (route) => route.fulfill({ status: 502, json: { code: "LOST_ARK_API_ERROR", message: "planned failure" } }),
    shows: (card) => card.getByText(/불러오지 못했어요/),
  },
];

// Scrolls in `steps` equal steps (1: one jump; more: a scrollbar dragged down, a frame drawn between steps) to where the
// card's head is just above the screen's top, so what is left of the card fills the top of the screen. Around each
// step: the card's height and the page position of what comes under it before the scroll (Chrome draws a card that
// comes near the screen in the very layout that follows the scroll, so after it is too late), and two frames after it.
// `waitingAbove`: the cards above it not yet drawn when the jump starts. `grew`: the card's height change. `moved`:
// how far what is under the card is on screen from where the scroll alone puts it. `corrected`: how far the browser
// moved the scroll position itself (anchoring: a card above grew).
const goDown = (page, heading, steps) =>
  page.evaluate(
    async ({ heading, steps }) => {
      const frame = () => new Promise((done) => requestAnimationFrame(() => done()));
      const card = document.querySelector(`section[aria-labelledby='${heading}']`);
      const below = card.nextElementSibling;
      const parts = () => [card.firstElementChild, card.querySelector("ol")?.firstElementChild].filter(Boolean);
      const waiting = () => parts().some((el) => !el.checkVisibility({ contentVisibilityAuto: true }));
      const before = waiting();
      // The cards above this one with something still waiting to be drawn (content-visibility: auto, on the card or on a
      // list inside it, as the market list since #2596): none, with the style below.
      const waitsInside = (s) =>
        [s, ...s.querySelectorAll("ol, ul")].some(
          (el) => getComputedStyle(el).contentVisibility === "auto" && el.firstElementChild && !el.firstElementChild.checkVisibility({ contentVisibilityAuto: true }),
        );
      const above = [...document.querySelectorAll("main section[aria-labelledby]")]
        .filter((s) => s.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING)
        .filter(waitsInside)
        .map((s) => s.getAttribute("aria-labelledby"));
      const target = card.getBoundingClientRect().top + scrollY + 20;
      const start = scrollY;
      const moves = [];
      for (let i = 1; i <= steps; i++) {
        const height = card.getBoundingClientRect().height;
        const at = below.getBoundingClientRect().top + scrollY;
        const asked = Math.round(start + ((target - start) * i) / steps);
        window.scrollTo({ top: asked, behavior: "instant" });
        // After a long jump Chrome draws the card a few frames later (it learns the card came near the screen after a
        // frame): near the screen, wait until it is drawn, then two frames more.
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
      // Each drawn row's height (the first has no line above it): one line of each, whatever the name.
      const rows = [...card.querySelectorAll("ol li")].map((li, i) => round(li.getBoundingClientRect().height + (i ? 0 : 1)));
      return {
        rows,
        waiting: before,
        waitingAbove: above,
        drawn: !waiting(),
        target: Math.round(target),
        scrollY: Math.round(scrollY),
        cardTop: round(card.getBoundingClientRect().top),
        grew: round(moves.reduce((sum, m) => sum + Math.abs(m.grew), 0)),
        moved: round(moves.reduce((sum, m) => sum + Math.abs(m.moved), 0)),
        corrected: round(moves.reduce((sum, m) => sum + Math.abs(m.corrected), 0)),
        steps: moves.map((m) => `${round(m.grew)}/${round(m.moved)}/${round(m.corrected)}`).join(" "),
      };
    },
    { heading, steps },
  );

test.describe("홈 인기 카드: 건너뛰거나 끌어 내려 와도 카드 아래가 밀리지 않는다 @regression", () => {
  test.beforeAll(async ({ playwright }, testInfo) => rememberFullLists(playwright, testInfo.project.use.baseURL, MOCK));
  // 회귀(#2601, #2596): 이 시험이 재는 것은 인기 카드 목록이 잡아 둔 높이뿐이다. 인기 카드 위에서 아직 그리지 않은 것이
  // 건너뛸 때 그려지면, 브라우저가 스크롤을 고쳐도 조금 남은 움직임을 인기 카드 몫으로 센다(#2601: CI에서 최근 검색 카드가
  // 84.7px 커지고 0.7px 움직임). #2596부터 홈 카드는 모두 바로 그리고, 인기 카드 밖에서 기다리는 것은 재련 재료 시세 목록뿐이다
  // (잡아 둔 높이가 정확하다). 그래도 다른 목록 몫이 섞이지 않게 이 시험에서는 재는 카드 밖의 목록(시세 목록, 인기 길드를 잴 때의
  // 인기 검색 캐릭터 목록)을 처음부터 그리고(아래 style), 건너뛸 때 위 카드 안에 기다리는 것이 없는지 먼저 확인한다(waitingAbove).
  const onlyThisWaits = (heading) =>
    `main section[aria-labelledby]:not([aria-labelledby="${heading}"]) :is(ol, ul) { content-visibility: visible !important; }`;
  const drawOthersAtOnce = (page, heading) =>
    page.addInitScript((css) => {
      const style = document.createElement("style");
      style.textContent = css;
      // Before the page's first byte there is no <html> yet: add the style as soon as there is.
      if (document.documentElement) document.documentElement.append(style);
      else
        new MutationObserver((_, watch) => {
          if (!document.documentElement) return;
          watch.disconnect();
          document.documentElement.append(style);
        }).observe(document, { childList: true });
    }, onlyThisWaits(heading));
  test.afterEach(async ({ page, request }) => {
    // The grey rows' ask is never answered: drop the route without waiting on it.
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await request.delete(`${MOCK}/__fail`);
  });

  const MOVES = [
    { name: "건너뛰기", steps: 1, looks: LOOKS },
    // A scrollbar dragged down: the tall looks (a whole list, the grey rows).
    { name: "끌기", steps: 8, looks: LOOKS.filter((l) => l.name === "첫 HTML의 10줄" || l.name === "회색 줄") },
  ];
  for (const width of [320, 360, 768, 1280])
    for (const card of CARDS)
      for (const move of MOVES)
        for (const look of move.looks)
          test(`${width} ${card.name} ${look.name} ${move.name}: 카드가 그려져도 카드 아래 내용이 그대로다`, async ({ page, request }) => {
            if (look.answer) {
              expect((await request.post(`${MOCK}/__fail`, { data: { path: card.backend, status: 502, times: 1 } })).ok()).toBe(true);
              const answer = look.answer(card);
              await page.route(card.browser, (route) => (route.request().method() === "GET" ? answer(route) : route.continue()));
            }
            await drawOthersAtOnce(page, card.heading);
            await watchShifts(page);
            await page.setViewportSize({ width, height: 800 });
            await page.goto("/");
            await page.waitForFunction(() => window.__lkHydrated);
            const section = page.locator(`section[aria-labelledby='${card.heading}']`);
            await expect(look.shows(section)).toBeAttached();
            // The frame that drew this look has given its layout shifts (a load before the jump is not what is measured).
            await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
            const mark = await shiftMark(page);
            const label = `${width} ${card.name} ${look.name} ${move.name}`;
            const got = await goDown(page, card.heading, move.steps);
            const shift = await shiftsSince(page, mark);
            console.log(`[popular-jump] ${label}: ${JSON.stringify(got)} 흔들림 ${shift.all.toFixed(4)}`);
            // A list still to be drawn when the reader comes: what the jump is about. At 1280 both cards are in the second
            // column near the top, within the reach Chrome draws before the first paint (home.module.css): drawn at load.
            if (look.list && width < 1280) expect(got.waiting, `${label}: 건너뛰기 전에는 목록을 아직 그리지 않았다`).toBe(true);
            expect(got.waitingAbove, `${label}: 건너뛸 때 위 카드 안에 기다리는 것이 없다`).toEqual([]);
            expect(got.drawn, `${label}: 건너뛴 뒤 카드가 그려졌다`).toBe(true);
            // Every row the same height (one line of each): what the held height (--rows rows) counts on.
            if (look.name === "첫 HTML의 10줄") {
              expect(Math.max(...got.rows) - Math.min(...got.rows), `${label}: 줄 높이가 모두 같다 (${got.rows.join(", ")})`).toBeLessThan(0.5);
            }
            // In whole pixels: the grey rows' bars round a tenth of a pixel apart from a row's text lines.
            expect(Math.round(got.grew), `${label}: 그려지며 카드 높이가 바뀜 (높이/아래/스크롤: ${got.steps})`).toBe(0);
            expect(Math.round(got.moved), `${label}: 카드 아래 내용이 화면에서 움직임 (높이/아래/스크롤: ${got.steps})`).toBe(0);
            expect(Math.round(got.corrected), `${label}: 브라우저가 스크롤 위치를 고침 (높이/아래/스크롤: ${got.steps})`).toBe(0);
            expect(shift.all, `${label}: 흔들림 (${shift.moved})`).toBe(0);
          });
});

// 회귀(#2597 리뷰): 목록만 그리기를 미루면(content-visibility: auto) 목록 밖으로 나가는 그림이 화면 안에서도 잘린다. 줄 링크는 목록
// 폭 그대로라, 포커스 테두리(3px, 2px 바깥: globals.css)가 목록 가장자리에서 잘렸다. 첫 줄과 끝 줄에 키보드로 포커스를 두고
// 테두리가 목록 안에 다 들어가는지 본다. 320 · 1280.
test.describe("홈 인기 검색 캐릭터: 줄에 포커스가 가도 테두리가 목록에 잘리지 않는다 @regression", () => {
  for (const width of [320, 1280])
    test(`${width} 첫 줄과 끝 줄`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/");
      await page.waitForFunction(() => window.__lkHydrated);
      const list = page.locator("section[aria-labelledby='popular-heading'] ol:not([aria-hidden])");
      const links = list.getByRole("link");
      await expect(links).toHaveCount(10);
      // On screen and drawn first: the containment is what is checked, so the list must still have it (auto).
      expect(
        await list.evaluate(async (ol) => {
          const frame = () => new Promise((done) => requestAnimationFrame(() => done()));
          window.scrollTo({ top: ol.getBoundingClientRect().top + scrollY - 100, behavior: "instant" });
          for (let n = 0; !ol.firstElementChild.checkVisibility({ contentVisibilityAuto: true }) && n < 60; n++) await frame();
          return getComputedStyle(ol).contentVisibility;
        }),
      ).toBe("auto");
      for (const [name, link, back] of [
        ["첫 줄", links.first(), "Shift+Tab"],
        ["끝 줄", links.last(), "Tab"],
      ]) {
        // Focus by keys (a key press is what shows the ring): from the row next to it, one key back.
        await (name === "첫 줄" ? links.nth(1) : links.nth(8)).focus();
        await page.keyboard.press(back);
        await expect(link).toBeFocused();
        const got = await link.evaluate((a) => {
          const style = getComputedStyle(a);
          const ring = parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset);
          const row = a.getBoundingClientRect();
          const box = a.closest("ol").getBoundingClientRect();
          const room = { top: row.top - box.top, bottom: box.bottom - row.bottom, left: row.left - box.left, right: box.right - row.right };
          return { ring, shown: a.matches(":focus-visible") && style.outlineStyle !== "none", room: Object.fromEntries(Object.entries(room).map(([k, v]) => [k, Math.round(v * 10) / 10])) };
        });
        console.log(`[popular-jump] ${width} ${name} 포커스: ${JSON.stringify(got)}`);
        expect(got.shown, `${width} ${name}: 포커스 테두리가 보인다`).toBe(true);
        // The list clips at its own box: the ring needs `ring` px of it around the row on every side.
        for (const side of name === "첫 줄" ? ["top", "left", "right"] : ["bottom", "left", "right"])
          expect(got.room[side], `${width} ${name}: ${side} 쪽 테두리 자리 (${JSON.stringify(got.room)})`).toBeGreaterThanOrEqual(got.ring);
      }
    });
});

// 회귀(#2597 리뷰): 줄 높이를 줄 수로 잡으려면(--rows) 어떤 이름이 와도 줄이 한 줄이어야 한다. 이름 아래 줄(서버 · 직업, 길드의
// 서버)도 넘치면 말줄임으로 자른다. 게임에 있는 가장 긴 이름은 320에서도 들어가서 이 시험은 이 파일 안에서만 40자 이름과 40자
// 아래 줄을 한 줄에 넣는다(공용 목 데이터는 그대로). 그 줄의 높이가 다른 줄과 같고, 목록 높이가 잡아 둔 높이(--rows 줄)와 같은지 본다.
// Korean words are never broken inside (globals.css keep-all), so a line can only wrap at a space: the lines under a name
// get spaces (a 40-char line with none would only run past the edge, wrapped or not).
const LONG = "가나다라마바사아자차카타파하".repeat(3).slice(0, 40);
const WORDS = "가나다라마 ".repeat(7).slice(0, 40);
const LONG_ROWS = [
  { ...CARDS[0], long: (row) => ({ ...row, characterName: LONG, serverName: WORDS.slice(0, 20), className: WORDS.slice(0, 17) }) },
  { ...CARDS[1], long: (row) => ({ ...row, guildName: LONG, serverName: WORDS }) },
];
test.describe("홈 인기 카드: 아주 긴 이름도 한 줄이라 목록 높이가 잡아 둔 높이와 같다 @regression", () => {
  test.afterEach(async ({ page, request }) => {
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await request.delete(`${MOCK}/__fail`);
  });
  for (const card of LONG_ROWS)
    test(`320 ${card.name}: 40자 이름 줄`, async ({ page, request }) => {
      // The server's ask fails once (its first HTML has no list); the browser's ask gets the list with the 5th row long.
      expect((await request.post(`${MOCK}/__fail`, { data: { path: card.backend, status: 502, times: 1 } })).ok()).toBe(true);
      const answer = edited((data) => void (data.items[4] = card.long(data.items[4])));
      await page.route(card.browser, (route) => (route.request().method() === "GET" ? answer(route) : route.continue()));
      await page.setViewportSize({ width: 320, height: 800 });
      await page.goto("/");
      await page.waitForFunction(() => window.__lkHydrated);
      const list = page.locator(`section[aria-labelledby='${card.heading}'] ol:not([aria-hidden])`);
      await expect(list.getByRole("listitem")).toHaveCount(10);
      await expect(list.getByText(LONG).first()).toBeAttached();
      const got = await list.evaluate(async (ol) => {
        const frame = () => new Promise((done) => requestAnimationFrame(() => done()));
        window.scrollTo({ top: ol.getBoundingClientRect().top + scrollY - 100, behavior: "instant" });
        for (let n = 0; !ol.firstElementChild.checkVisibility({ contentVisibilityAuto: true }) && n < 60; n++) await frame();
        await frame();
        const round = (n) => Math.round(n * 10) / 10;
        const style = getComputedStyle(ol);
        // The held height: the last length of contain-intrinsic-block-size ("auto <px>").
        const held = parseFloat(style.containIntrinsicBlockSize.split(" ").at(-1));
        const inside = ol.getBoundingClientRect().height - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
        const rows = [...ol.children].map((li, i) => round(li.getBoundingClientRect().height + (i ? 0 : 1)));
        return { held: round(held), inside: round(inside), rows, long: rows[4] };
      });
      console.log(`[popular-jump] 320 ${card.name} 40자: ${JSON.stringify(got)}`);
      expect(Math.round(got.long), `320 ${card.name}: 40자 줄이 다른 줄과 높이가 같다 (${got.rows.join(", ")})`).toBe(Math.round(got.rows[3]));
      expect(Math.round(got.inside), `320 ${card.name}: 목록 높이 = 잡아 둔 높이 (${JSON.stringify(got)})`).toBe(Math.round(got.held));
    });
});
