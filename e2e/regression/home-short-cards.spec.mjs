// 회귀(#2493 2): 홈 아래 카드(인기 길드 · 인기 검색 캐릭터 · 재련 재료 시세)는 화면 가까이 올 때 그리고, 그 전에는 미리 잡은
// 높이를 쓴다(home.module.css, contain-intrinsic-block-size). 그 높이는 카드의 실제 높이보다 조금 작아야 한다: 크면 카드를
// 그릴 때 페이지가 줄어 스크롤 위치가 당겨진다. 목록이 있을 때의 높이(길드 550, 인기 250, 시세 200)는 맞지만, 목록 대신
// 한 줄만 보이는 짧은 상태(불러오는 중 · 실패 · 아직 집계 중 · 빈 목록)에서는 실제가 그보다 훨씬 작았다. 그 상태들을 만들고,
// 카드를 그리기 전의 미리 잡은 높이와 그린 뒤의 실제 높이를 견준다.
// #2593부터 인기 길드 · 인기 검색 캐릭터는 카드를 바로 그리고 목록만 미룬다(목록은 제 줄 수만큼의 높이를 잡는다:
// home-popular-jump.spec.mjs). 목록이 없는 짧은 상태에서는 미리 잡는 높이가 없이 보이는 그대로 그려져 있는지 본다.
// 서버의 첫 조회는 목 실패 장치(POST /__fail)로 실패시킨다: 그래야 브라우저가 다시 묻고, 그 답을 이 시험이 정한다. 실패
// 예약은 목 전체가 공유하므로 이 파일은 isolated 프로젝트(워커 하나)에서 차례로 돌고, 끝날 때마다 예약을 지운다.
import { test, expect } from "../support/fixtures.mjs";
import { rememberFullLists } from "../support/popular-shapes.mjs";

const MOCK = process.env.E2E_MOCK_URL ?? `http://127.0.0.1:${process.env.E2E_MOCK_PORT ?? 3201}`;

// `counts`: the card has a still-counting state (sampleStatus COLLECTING). `drawn`: the card is drawn at once and only its
// list waits (#2593), so in a short state (no list) nothing of it waits. `empty`: its line for an answer with no rows
// (the market card's is the market page's own, not its failure line: #2539).
const CARDS = [
  { name: "인기 길드", heading: "popular-guilds-heading", backend: "/api/v1/guilds/popular", browser: "**/api/guilds/popular?*", counts: true, drawn: true, empty: /아직 순위를 집계하고 있어요/ },
  { name: "인기 검색 캐릭터", heading: "popular-heading", backend: "/api/v1/characters/popular", browser: "**/api/characters/popular?*", counts: true, drawn: true, empty: /아직 순위를 집계하고 있어요/ },
  { name: "재련 재료 시세", heading: "market-heading", backend: "/api/v1/markets/board", browser: "**/api/markets/board?*", counts: false, empty: /아직 수집된 시세가 없어요/ },
];

// The real answer, with its data changed: the shape stays the site's own ({ ok, envelope: { code, message, data } }).
const edited = (change) => async (route) => {
  const response = await route.fetch();
  const json = await response.json();
  change(json.envelope.data);
  await route.fulfill({ response, json });
};

// How the browser's ask is answered, and the line the card then shows.
const STATES = [
  { name: "실패", line: () => /불러오지 못했어요/, answer: (route) => route.fulfill({ status: 502, json: { code: "LOST_ARK_API_ERROR", message: "planned failure" } }) },
  // Never answered: the card stays on its loading line.
  { name: "불러오는 중", line: () => /불러오고 있어요/, answer: () => new Promise(() => {}) },
  // Still counting, its rows kept: the card shows its counting line instead of them.
  { name: "집계 중", only: (card) => card.counts, line: () => /아직 순위를 집계하고 있어요/, answer: edited((data) => void (data.sampleStatus = "COLLECTING")) },
  { name: "빈 목록", line: (card) => card.empty, answer: edited((data) => void (data.items = [])) },
];

test.describe("홈 아래 카드의 짧은 상태 @regression", () => {
  test.beforeAll(async ({ playwright }, testInfo) => rememberFullLists(playwright, testInfo.project.use.baseURL, MOCK));
  // One after another (the isolated project: one worker, not parallel), and a failure does not stop the rest: each
  // case is measured.
  test.afterEach(async ({ page, request }) => {
    // The loading state's ask is never answered: drop the route without waiting on it.
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await request.delete(`${MOCK}/__fail`);
  });

  for (const width of [360, 1440])
    for (const card of CARDS)
      for (const state of STATES.filter((s) => !s.only || s.only(card)))
        test(`${width} ${card.name} ${state.name}: 미리 잡은 높이가 그린 안쪽 높이보다 크지 않다`, async ({ page, request }) => {
          // The server's own ask fails once (its first HTML then has no list); the browser's ask is this state's.
          expect((await request.post(`${MOCK}/__fail`, { data: { path: card.backend, status: 502, times: 1 } })).ok()).toBe(true);
          await page.route(card.browser, (route) => (route.request().method() === "GET" ? state.answer(route) : route.continue()));
          await page.setViewportSize({ width, height: 900 });
          await page.goto("/");
          await page.waitForFunction(() => window.__lkHydrated);
          const section = page.locator(`section[aria-labelledby='${card.heading}']`);
          await expect(section.getByText(state.line(card)).first()).toBeAttached();
          // Before it is drawn: the height the page holds for it while it is far below the screen.
          const held = await section.evaluate((el) => {
            const value = getComputedStyle(el).containIntrinsicBlockSize;
            const px = /(\d+(?:\.\d+)?)px/.exec(value);
            return { value, px: px ? Number(px[1]) : null, visibility: getComputedStyle(el).contentVisibility };
          });
          // Drawn: brought to the screen, then its own height.
          await section.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
          await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
          // The held height stands for the inside of the card (its padding and border are drawn around it either way), so
          // it is compared with the inside height.
          const drawn = await section.evaluate((el) => {
            const s = getComputedStyle(el);
            const edges = ["paddingTop", "paddingBottom", "borderTopWidth", "borderBottomWidth"].reduce((sum, k) => sum + parseFloat(s[k]), 0);
            return Math.floor(el.getBoundingClientRect().height - edges);
          });
          const label = `${width} ${card.name} ${state.name}`;
          console.log(`${label}: 미리 잡은 높이 ${held.value} (${held.visibility}) / 그린 안쪽 높이 ${drawn}`);
          // Drawn at once: nothing of the card is held, it is as tall as it shows. No list in these states (while loading
          // the grey rows, which hold a full list's height: home-popular-jump.spec.mjs).
          if (card.drawn) {
            expect(held.visibility, `${label}: 카드를 바로 그린다`).toBe("visible");
            expect(await section.locator("ol:not([aria-hidden])").count(), `${label}: 짧은 상태에는 목록이 없다`).toBe(0);
            return;
          }
          // A first load of the home waits to draw every one of these cards (content-visibility auto, whatever its place),
          // so a card drawn at once means the deferral itself is gone, not a case to skip.
          expect(held.visibility, `${label}: 카드를 화면 가까이 올 때 그린다`).toBe("auto");
          expect(held.px, `${label}: 미리 잡은 높이`).not.toBeNull();
          expect(held.px, `${label}: 미리 잡은 높이가 그린 안쪽 높이(${drawn})보다 큼`).toBeLessThanOrEqual(drawn);
        });
});
