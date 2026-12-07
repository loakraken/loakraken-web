// 회귀(PM 총괄 12-07): 순위 집계에 아직 없는 캐릭터(순위 응답 404 STATS_CHARACTER_NOT_OBSERVED)의 순위 패널이
// 순위 칸 자리(~818px)를 잡았다가 404가 온 뒤 ~100px로 줄어, 그 아래 화면이 ~716px 올라갔다.
// 서버가 페이지를 그리며 이미 받은 404를 넘겨, 패널은 첫 그림부터 안내 한 줄이다. 브라우저는 전처럼 한 번 묻고,
// 같은 404면 그대로, 그사이 순위가 생겼으면 순위를 보여 준다. 순위가 있는 캐릭터는 그대로다.
// 브라우저의 순위 요청은 1.5초 늦춰, 답이 오기 전과 후를 모두 잰다.
import { test, expect, characterPath, gotoReady } from "../support/fixtures.mjs";
import { heldHtmlProxy } from "../support/held-html.mjs";

const NOTE = "아직 순위 집계에 들어가지 않은 캐릭터예요.";

/** Every frame from the first paint: the rank panel's height, so a change below the fold (which layout-shift
 *  entries do not report) is still seen. Only this panel: other panels may still fill in below it.
 *  The first text is the first frame where the panel says anything (#2499): the page's HTML can pause anywhere on a
 *  loaded machine, and a frame drawn then has the panel's box open with nothing in it yet. Those frames are kept apart
 *  (their heights), and whether the browser had asked for the rank by the first text is noted. */
async function sampleRankPanel(page) {
  await page.addInitScript(() => {
    window.__rankFrames = [];
    window.__rankFirstText = null;
    window.__rankEmptyFrames = [];
    window.__rankFirstTextHeight = null;
    window.__rankAskedByFirstText = null;
    // A rank ask counts from the moment it is sent (a resource timing entry only comes once it is answered).
    window.__rankAsked = false;
    const send = window.fetch;
    window.fetch = function (input, init) {
      if (String(input instanceof Request ? input.url : input).includes("/api/characters/rank?")) window.__rankAsked = true;
      return send.call(this, input, init);
    };
    const sample = () => {
      const panel = document.querySelector('section[aria-label="순위"]');
      if (panel) {
        const r = panel.getBoundingClientRect();
        if (r.height > 0) {
          window.__rankFrames.push(r.height);
          const text = panel.textContent ?? "";
          if (window.__rankFirstText === null && !text.trim()) {
            window.__rankEmptyFrames.push(r.height);
            // Told at once to a test that waits for it (a page.evaluate can wait on a page still loading).
            if (window.__rankEmptyFrames.length === 1) window.rankEmptyDrawn?.(r.height);
          }
          else if (window.__rankFirstText === null) {
            // What the first frame with text said, before any browser answer could land.
            window.__rankFirstText = text;
            window.__rankFirstTextHeight = r.height;
            window.__rankAskedByFirstText = window.__rankAsked;
          }
        }
      }
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
}

const RANK_ASK = /\/api\/characters\/rank\?/;

/** Holds the browser's rank asks 1.5s; `answer` may swap what comes back. Counts asks, and answers the page
 *  has fully received (route.continue() resolves before the response arrives, so it is not counted there). */
async function holdRankAsks(page, answer = (route) => route.continue()) {
  const asks = { count: 0, answered: 0 };
  const done = (request) => {
    if (RANK_ASK.test(request.url())) asks.answered++;
  };
  page.on("requestfinished", done);
  page.on("requestfailed", done);
  await page.route(RANK_ASK, async (route) => {
    asks.count++;
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    await answer(route);
  });
  return asks;
}

/** Waits until the page has received `n` held answers, then two frames so the last one has been drawn. */
async function settle(page, asks, n) {
  await expect.poll(() => asks.answered, { timeout: 15_000 }).toBe(n);
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

async function expectSteadyHeight(page) {
  const frames = await page.evaluate(() => window.__rankFrames);
  expect(frames.length, "패널이 그려진 프레임을 읽었다").toBeGreaterThan(0);
  expect(Math.max(...frames) - Math.min(...frames), `순위 패널 높이 ${Math.min(...frames)}~${Math.max(...frames)}px`).toBeLessThan(1);
}

for (const width of [320, 360, 1440]) {
  test(`${width}px: 순위 집계에 없는 캐릭터의 순위 패널은 첫 그림부터 높이가 같다 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await sampleRankPanel(page);
    const asks = await holdRankAsks(page);

    await gotoReady(page, characterPath("미관측"));
    const panel = page.getByRole("region", { name: "순위", exact: true });
    await expect(panel.getByText(NOTE)).toBeVisible({ timeout: 10_000 });
    // The browser asks as before (the panel and the banner share one ask) and the app retries a failed ask
    // once: both held 404s have gone back and been drawn before the frames are judged.
    await settle(page, asks, 2);
    expect(asks.count, "브라우저는 전처럼 묻는다(실패한 요청은 한 번 더)").toBe(2);

    await expectSteadyHeight(page);
    // The first frame was already the line, in the one-line height (not the ranked boxes' ~800px room).
    expect(await page.evaluate(() => window.__rankFirstText)).toContain(NOTE);
    expect(Math.max(...(await page.evaluate(() => window.__rankFrames))), "한 줄 높이").toBeLessThan(200);
    await expect(panel.getByText(NOTE)).toBeVisible();
    await expect(panel.getByRole("button", { name: /다시/ })).toHaveCount(0);
  });
}

// web #2455 review: the character answers at once but the 404 comes 0.5s later (after the page's 150ms wait, inside
// its 1s rank wait). On wide screens the panel tops the summary column, so a placeholder that shrinks to the line
// would move everything under it in the first screen.
for (const width of [1280, 1440])
test(`${width}px: 캐릭터는 빠르고 집계 없음 답이 늦어도 순위 패널은 첫 그림부터 높이가 같다 @regression`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await sampleRankPanel(page);
  await holdRankAsks(page);
  await gotoReady(page, characterPath("미관측늦음"));
  const panel = page.getByRole("region", { name: "순위", exact: true });
  await expect(panel.getByText(NOTE)).toBeVisible({ timeout: 10_000 });
  // Long enough for a held browser ask (1.5s) to come back and be drawn.
  await page.waitForTimeout(2_000);
  await expectSteadyHeight(page);
  // Never the ranked boxes' placeholder (~818px) swapped for the line: the first frame is already the line.
  expect(await page.evaluate(() => window.__rankFirstText)).not.toContain("순위를 불러오고 있어요");
  expect(await page.evaluate(() => window.__rankFirstText)).toContain(NOTE);
  expect(Math.max(...(await page.evaluate(() => window.__rankFrames))), "한 줄 높이").toBeLessThan(200);
});

for (const width of [320, 360]) {
  test(`${width}px: 순위가 있는 캐릭터는 첫 그림부터 순위 칸이고 높이가 같다 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await sampleRankPanel(page);
    const asks = await holdRankAsks(page);

    await gotoReady(page, characterPath("상세"));
    const panel = page.getByRole("region", { name: "순위", exact: true });
    await expect(panel.getByText(/\d위$/).first()).toBeVisible({ timeout: 10_000 });
    // Nothing to await here: the browser has no reason to ask. Long enough for a held ask (1.5s) to show.
    await page.waitForTimeout(2_000);

    await expectSteadyHeight(page);
    // The first frame already had the ranks (the server's answer is in the page); the browser does not ask.
    expect(await page.evaluate(() => window.__rankFirstText)).toMatch(/\d위/);
    expect(await page.evaluate(() => window.__rankAskedByFirstText)).toBe(false);
    expect(asks.count).toBe(0);
    await expect(panel.getByText(NOTE)).toHaveCount(0);
  });
}

// #2499: a loaded machine can pause the page's HTML anywhere, and the browser draws what it has. Held here right after
// the rank panel's opening tag until a frame has shown the panel's box with nothing in it yet (a fixed hold, 300 ms or
// 1 s, did not always see one drawn on a busy machine: the style sheets had not come in). The asks are counted over
// every load of the page here: none of them asks for the rank.
test("320px: 페이지 HTML이 순위 패널 안에서 잠깐 멈춰도 순위 패널은 첫 그림부터 순위 칸이고 높이가 같다 @regression", async ({ page }) => {
  const proxy = await heldHtmlProxy(test.info().project.use.baseURL, {
    holdAfter: 'aria-label="순위"',
    ms: 15_000,
    heldPaths: (path) => path.startsWith("/character/"),
  });
  test.setTimeout(60_000);
  try {
    await page.setViewportSize({ width: 320, height: 800 });
    await sampleRankPanel(page);
    const asks = await holdRankAsks(page);

    // The hold has drawn the panel's box before its contents (else this test proves nothing); then the rest comes.
    // A server past its 150ms wait sends the loading screen and streams the page after it, in a box hidden until it is
    // all there: no frame can show that panel half-made, so that load is let through and the page is opened again.
    let drawn;
    await page.exposeFunction("rankEmptyDrawn", (height) => drawn?.(height));
    const within = (promise) => Promise.race([promise, new Promise((late) => setTimeout(() => late(null), 15_000))]);
    const tries = [];
    let first = null;
    for (let attempt = 1; attempt <= 4 && first === null; attempt++) {
      const emptyDrawn = new Promise((done) => (drawn = done));
      const hold = proxy.nextHold();
      const going = gotoReady(page, `${proxy.origin}${characterPath("상세")}`);
      const held = await within(hold);
      if (held?.streamed) {
        tries.push("로딩 화면 경로");
        proxy.release();
        await going;
        continue;
      }
      first = held && (await within(emptyDrawn));
      proxy.release();
      await going;
      if (first === null) {
        const state = await page.evaluate(() => ({ frames: window.__rankFrames.length, firstText: (window.__rankFirstText ?? "").slice(0, 20) }));
        tries.push(held ? `빈 프레임 없음 ${JSON.stringify(state)}` : "HTML 멈춤 없음");
        break;
      }
    }
    if (tries.length) console.log(`순위 패널(HTML 멈춤) 다시 연 이유: ${tries.join(", ")}`);
    expect(first, `HTML이 멈춘 사이 빈 패널 프레임이 그려짐 (${tries.join(", ")})`).not.toBeNull();
    const panel = page.getByRole("region", { name: "순위", exact: true });
    await expect(panel.getByText(/\d위$/).first()).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(2_000);

    const seen = await page.evaluate(() => ({
      empty: window.__rankEmptyFrames,
      first: window.__rankFirstText,
      firstHeight: window.__rankFirstTextHeight,
      asked: window.__rankAskedByFirstText,
    }));
    console.log(`순위 패널(HTML 멈춤): 빈 프레임 ${seen.empty.length}개 ${JSON.stringify([...new Set(seen.empty.map(Math.round))])}px, 글자 첫 프레임 ${Math.round(seen.firstHeight)}px`);
    // The hold did draw the panel's box before its contents (else this test proves nothing).
    expect(seen.empty.length, "HTML이 멈춘 사이 그려진 빈 패널 프레임").toBeGreaterThan(0);
    // (b) The first frame that says anything already has the ranks: from the server's HTML, not a placeholder.
    expect(seen.first).toMatch(/\d위/);
    // (a) And the browser had not asked for the rank by then (nor after: the server's answer stands).
    expect(seen.asked, "글자 첫 프레임 전에 브라우저가 순위를 물음").toBe(false);
    expect(asks.count).toBe(0);
    // (c) The box held mid-parse is the size of the full panel: nothing under it moves when the rest arrives.
    for (const height of seen.empty) expect(Math.abs(height - seen.firstHeight), `빈 패널 ${height}px, 다 그린 패널 ${seen.firstHeight}px`).toBeLessThan(1);
    await expectSteadyHeight(page);
  } finally {
    await proxy.close();
  }
});

test("서버는 집계에 없다고 했지만 브라우저가 물었을 때 순위가 있으면 순위를 보여 준다 @regression", async ({ page }) => {
  // The fallback: the rank came in between the page's ask and the browser's (or the page's answer was wrong).
  await sampleRankPanel(page);
  const asks = await holdRankAsks(page, async (route) => {
    const ranked = route.request().url().replace(encodeURIComponent("미관측"), encodeURIComponent("상세"));
    await route.fulfill({ response: await route.fetch({ url: ranked }) });
  });
  await gotoReady(page, characterPath("미관측"));
  const panel = page.getByRole("region", { name: "순위", exact: true });
  await expect(panel.getByText(/\d위$/).first()).toBeVisible({ timeout: 10_000 });
  await settle(page, asks, 1);
  await expect(panel.getByText(NOTE)).toHaveCount(0);
  // First the server's answer (the line, no placeholder), then the rank the browser got.
  expect(await page.evaluate(() => window.__rankFirstText)).toContain(NOTE);
  expect(asks.count).toBe(1);
});

test("순위가 늦는 캐릭터는 그대로 순위 칸 자리를 잡고 브라우저가 묻는다 @regression", async ({ page }) => {
  // The server gave up after 1s (no answer to pass on): the panel keeps the ranked boxes' room and fetches, as before.
  await sampleRankPanel(page);
  let asked = 0;
  page.on("request", (request) => {
    if (request.url().includes("/api/characters/rank?")) asked++;
  });
  await gotoReady(page, characterPath("순위늦음"));
  const panel = page.getByRole("region", { name: "순위", exact: true });
  await expect(panel.getByText(/\d위$/).first()).toBeVisible({ timeout: 10_000 });
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  expect(asked).toBe(1);
  // The placeholder held the boxes' height: first frame the placeholder, then the boxes, no height change.
  expect(await page.evaluate(() => window.__rankFirstText)).toContain("순위를 불러오고 있어요");
  await expectSteadyHeight(page);
});

test("순위 요청 한도에 걸리면 순위 패널이 대기 문장을 보이고 다시 시도 버튼을 잠근다 (#2446) @regression", async ({ page }) => {
  // The server's own ask got the 429 too (no answer to pass on), so the browser asks; the web route must pass the
  // 429 and its wait on (it used to turn it into a 502: "불러오지 못했어요" and a retry that hits the limit again).
  let asked = 0;
  page.on("request", (request) => {
    if (request.url().includes("/api/characters/rank?")) asked++;
  });
  await gotoReady(page, characterPath("순위한도"));
  const panel = page.getByRole("region", { name: "순위", exact: true });
  await expect(panel.getByText("짧은 시간에 검색이 많아 잠깐 쉬어 가요. 잠시 뒤 다시 시도해 주세요.")).toBeVisible({ timeout: 10_000 });
  const retry = panel.getByRole("button", { name: /뒤 다시 시도$/ });
  await expect(retry).toBeDisabled();
  await expect(panel.getByText("순위를 불러오지 못했어요.")).toHaveCount(0);
  // A rate limit is not retried by the app (one ask, shared by the panel and the banner).
  expect(asked).toBe(1);
});
