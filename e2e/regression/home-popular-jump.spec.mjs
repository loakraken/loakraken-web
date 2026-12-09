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
// `grew`: the card's height change. `moved`: how far what is under the card is on screen from where the scroll alone
// puts it. `corrected`: how far the browser moved the scroll position itself (anchoring: a card above grew).
const goDown = (page, heading, steps) =>
  page.evaluate(
    async ({ heading, steps }) => {
      const frame = () => new Promise((done) => requestAnimationFrame(() => done()));
      const card = document.querySelector(`section[aria-labelledby='${heading}']`);
      const below = card.nextElementSibling;
      const parts = () => [card.firstElementChild, card.querySelector("ol")?.firstElementChild].filter(Boolean);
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
      // The longest line under a name (the 10th row): its own width and the room it has, so the log says how near it is.
      const small = card.querySelectorAll("ol li")[9]?.querySelector("small");
      return {
        rows,
        label: small && `${small.scrollWidth}/${small.clientWidth}`,
        waiting: before,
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
            expect(got.drawn, `${label}: 건너뛴 뒤 카드가 그려졌다`).toBe(true);
            // The mock's 10th row has the longest name and label the game allows: it stays one line like the rest.
            if (look.name === "첫 HTML의 10줄") {
              await expect(section.getByText("가나다라마바사아자차카타")).toBeAttached();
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