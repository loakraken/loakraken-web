// 회귀(#2581): 서버가 첫 HTML을 보내기 전에 인기 검색 캐릭터 · 인기 길드 목록을 받지 못하면(시간 초과 · 실패), 두 카드는
// 불러오는 상태로 나가고 브라우저가 다시 묻는다. 그 답이 늦게 오면, 그 사이 카드까지 내려와 보고 있던 사람 앞에서 카드가
// 목록만큼 커지며 아래 내용이 밀렸다. 이 시험은 그 상태를 만들고(서버의 조회는 목 실패 장치로 한 번 실패, 브라우저의 조회는
// 잡아 둠) 두 카드를 화면에 둔 채 답을 풀어 잰다.
// - 평소 줄 수(10줄): 화면 안의 흔들림(layout-shift)이 0.
// - 줄이 적을 때(4줄) · 빈 목록(0줄, 집계 중 줄): 카드 안에 큰 빈 공간이 남지 않음(목록 자리가 목록 높이 그대로). 이때의
//   흔들림은 재어 출력만 한다(자리 표시 10줄이 줄어드는 만큼: PR 본문의 표).
// - 기억한 모양(#2593): 서버가 그 전에 받은 목록이 4줄 · 0줄이었으면, 카드는 그 모양(회색 4줄, 회색 한 줄)으로 기다린다.
//   같은 모양의 목록이 오면 흔들림 0, 빈 공간 0. 끝나면 평소 목록(10줄)으로 한 번 열어 기억을 되돌린다.
// 실패 예약은 목 전체가 공유하므로 이 파일은 isolated 프로젝트(워커 하나)에서 차례로 돌고, 끝날 때마다 예약을 지운다.
import { test, expect } from "../support/fixtures.mjs";
import { rememberFullLists } from "../support/popular-shapes.mjs";

const MOCK = process.env.E2E_MOCK_URL ?? `http://127.0.0.1:${process.env.E2E_MOCK_PORT ?? 3201}`;

// `name`: the key a row's item is told apart by (the list's own React key uses it with the server).
const CARDS = [
  { name: "인기 검색 캐릭터", heading: "popular-heading", backend: "/api/v1/characters/popular", browser: "**/api/characters/popular?*", key: "characterName" },
  { name: "인기 길드", heading: "popular-guilds-heading", backend: "/api/v1/guilds/popular", browser: "**/api/guilds/popular?*", key: "guildName" },
];

// The answer's rows made `rows` long: cut, or the mock's own rows repeated under new names and ranks.
const sized = (items, rows, key) =>
  Array.from({ length: rows }, (_, i) => {
    const base = items[i % items.length];
    return i < items.length ? base : { ...base, rank: i + 1, [key]: `${base[key]}${i + 1}` };
  });

const CASES = [
  { name: "평소 줄 수", rows: 10 },
  { name: "줄이 적을 때", rows: 4 },
  // No row with enough views of its own: the card shows its still-counting line (the skeleton's worst case).
  { name: "빈 목록", rows: 0 },
  // The server's render had this shape before (#2593): the card waits holding it.
  { name: "기억한 4줄", rows: 4, taught: true },
  { name: "기억한 빈 목록", rows: 0, taught: true },
];

// The home's server render gets `rows` rows for both lists once (the mock's planned size), so it remembers that shape
// (lib/home/popular-shape-memory.ts); the first HTML then has the lists, drawn so.
const teach = async (page, request, rows) => {
  for (const card of CARDS)
    expect((await request.post(`${MOCK}/__rows`, { data: { path: card.backend, rows, times: 1 } })).ok()).toBe(true);
  await page.goto("/");
  await page.waitForFunction(() => window.__lkHydrated);
  for (const card of CARDS) {
    const section = page.locator(`section[aria-labelledby='${card.heading}']`);
    if (rows) await expect(section.getByRole("listitem"), `${card.name}: 서버가 ${rows}줄을 받음`).toHaveCount(rows);
    else await expect(section.getByText(/아직 순위를 집계하고 있어요/), `${card.name}: 서버가 집계 중을 받음`).toBeAttached();
  }
};
let taught = false;

test.describe("홈 인기 카드: 늦게 온 목록 @regression", () => {
  test.beforeAll(async ({ playwright }, testInfo) => rememberFullLists(playwright, testInfo.project.use.baseURL, MOCK));
  test.afterEach(async ({ page, request }) => {
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await request.delete(`${MOCK}/__fail`);
    await request.delete(`${MOCK}/__rows`);
    // The server remembers what it last had: a full list again, for whatever runs next.
    if (taught) await teach(page, request, 10);
    taught = false;
  });

  for (const width of [320, 360, 1280])
    for (const c of CASES)
      test(`${width} ${c.name}: 화면에 둔 두 카드에 목록이 늦게 와도 ${c.taught ? "화면 안은 움직이지 않고 빈 공간도 남지 않는다" : c.rows === 10 ? "화면 안은 움직이지 않는다" : "빈 공간이 남지 않는다"}`, async ({ page, request }) => {
        // Every layout shift from the start, with the boxes that moved (no input in this test, so all count).
        await page.addInitScript(() => {
          window.__lkShifts = [];
          new PerformanceObserver((list) => {
            for (const e of list.getEntries())
              window.__lkShifts.push({
                value: e.value,
                at: Math.round(e.startTime),
                moved: e.sources.map((s) => {
                  const n = s.node && (s.node.nodeType === 1 ? s.node : s.node.parentElement);
                  const card = n?.closest?.("section[aria-labelledby]")?.getAttribute("aria-labelledby") ?? "";
                  return `${n?.tagName ?? "?"}${card ? ` in ${card}` : ""} ${Math.round(s.previousRect.y)}->${Math.round(s.currentRect.y)}`;
                }),
              });
          }).observe({ type: "layout-shift", buffered: true });
        });
        if (c.taught) {
          taught = true;
          await teach(page, request, c.rows);
        }
        // The server's own asks fail once (its first HTML then has no list); the browser's asks wait here, then get the
        // real answer with this case's row count.
        let open;
        const gate = new Promise((resolve) => (open = resolve));
        const asked = [];
        for (const card of CARDS) {
          expect((await request.post(`${MOCK}/__fail`, { data: { path: card.backend, status: 502, times: 1 } })).ok()).toBe(true);
          await page.route(card.browser, async (route) => {
            if (route.request().method() !== "GET") return route.continue();
            asked.push(card.name);
            await gate;
            const response = await route.fetch();
            const json = await response.json();
            json.envelope.data.items = sized(json.envelope.data.items, c.rows, card.key);
            await route.fulfill({ response, json });
          });
        }
        await page.setViewportSize({ width, height: 800 });
        await page.goto("/");
        await page.waitForFunction(() => window.__lkHydrated);
        const sections = CARDS.map((card) => page.locator(`section[aria-labelledby='${card.heading}']`));
        for (const section of sections) await expect(section.getByText(/순위를 불러오고 있어요/)).toBeAttached();
        // What the cards hold while they wait: the remembered shape, else a full list's grey rows.
        for (const section of sections)
          if (c.taught && !c.rows) await expect(section.locator("p[aria-hidden='true'] [data-slot='skeleton-value']")).toHaveCount(1);
          else await expect(section.locator("ol[aria-hidden='true'] li")).toHaveCount(c.taught ? c.rows : 10);
        await expect.poll(() => asked.length, { message: "브라우저가 두 목록을 다시 물음" }).toBe(CARDS.length);
        // The reader comes down to the cards: where one card ends and the other starts, in the middle of the screen, so a
        // good part of both is on screen (#2592: with the popular card's head at the top, the guild card had only 44px on
        // CI's screen at 360). The cards are drawn only when they come near the screen (content-visibility, until then a
        // placeholder height): the first jump is measured on placeholders, and drawing the card at the top of the screen
        // pushes the rest down. So jump, let the cards draw, and jump again from the drawn page until nothing moves.
        const frames = () => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => done())))));
        const middle = () =>
          sections[1].evaluate((el) => {
            const off = el.getBoundingClientRect().top - window.innerHeight / 2;
            if (Math.abs(off) > 1) window.scrollTo({ top: window.scrollY + off, behavior: "instant" });
            return Math.round(off);
          });
        const jumps = [];
        for (let i = 0; i < 5; i++) {
          jumps.push(await middle());
          await frames();
          if (Math.abs(jumps.at(-1)) <= 1) break;
        }
        // Where things are, for a failure message: the scroll, the page's room to scroll, both cards, and the fonts.
        const where = await page.evaluate((jumps) => {
          const box = (sel) => {
            const r = document.querySelector(sel)?.getBoundingClientRect();
            return r ? `${Math.round(r.top)}..${Math.round(r.bottom)}` : null;
          };
          return {
            scrollY: Math.round(window.scrollY),
            maxScroll: document.documentElement.scrollHeight - window.innerHeight,
            popular: box("section[aria-labelledby='popular-heading']"),
            guilds: box("section[aria-labelledby='popular-guilds-heading']"),
            fonts: document.fonts?.status,
            jumps,
          };
        }, jumps);
        for (const section of sections) await expect(section, `카드가 화면 안 ${JSON.stringify(where)}`).toBeInViewport();
        const from = await page.evaluate(() => window.__lkShifts.length);
        open();
        for (const section of sections)
          if (c.rows) await expect(section.getByRole("listitem")).toHaveCount(c.rows);
          else await expect(section.getByText(/아직 순위를 집계하고 있어요/)).toBeVisible();
        await frames();
        const shifts = await page.evaluate((n) => window.__lkShifts.slice(n), from);
        const total = shifts.reduce((sum, s) => sum + s.value, 0);
        // The list's room (the element around the list) against the list itself: more means empty space under the rows.
        const rooms = await Promise.all(
          sections.map((s) =>
            s.evaluate((el) => {
              const list = el.querySelector("ol") ?? [...el.querySelectorAll("p")].find((p) => /집계하고/.test(p.textContent));
              // The room the list takes in its parent (its margin box): the list has 5px of ring room around its rows as
              // padding, given back as margin (#2597), so its own box is 10px taller than what it takes.
              const style = getComputedStyle(list);
              const takes = list.getBoundingClientRect().height + parseFloat(style.marginTop) + parseFloat(style.marginBottom);
              return Math.round(list.parentElement.getBoundingClientRect().height - takes);
            }),
          ),
        );
        console.log(`[late-lists] ${width} ${c.name}: 흔들림 ${total.toFixed(4)}, 빈 공간 ${rooms.join("/")}px ${JSON.stringify(shifts)}`);
        for (const [i, room] of rooms.entries()) expect(room, `${width} ${c.name}: ${CARDS[i].name} 목록 아래 빈 공간`).toBeLessThanOrEqual(1);
        if (c.rows === 10 || c.taught)
          expect(total, `${width}: 목록이 온 뒤 화면 안의 흔들림 (${shifts.flatMap((s) => s.moved).join(", ")})`).toBe(0);
      });
});
