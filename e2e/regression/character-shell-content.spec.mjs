// 회귀(#2437): 캐릭터 첫 로드. 백엔드가 150ms 안에 답하면 첫 HTML에 내용이 바로 오고(조회 중 화면 없음),
// 늦으면 조회 중 화면을 먼저 보낸 뒤 같은 요청의 답으로 내용을 채운다. 어느 길이든 캐릭터 조회는 한 번이다.
import { test, expect, characterPath, gotoReady } from "../support/fixtures.mjs";

const MOCK = `http://127.0.0.1:${process.env.E2E_MOCK_PORT ?? 3201}`;
const searches = async (request, name) => ((await (await request.get(`${MOCK}/__counts`)).json())[name] ?? 0);
const LOADING = "캐릭터 정보를 조회하고 있어요";
// A name no other spec reads, so the count is this test's alone. '느린답…' answers 1.8 s late (tests/mock).
const fresh = (prefix) => `${prefix}셸${test.info().workerIndex}${Date.now().toString(36)}`;

/**
 * Reads the page's HTML as it streams, up to the content's first heading: when it came (ms from the request) and the
 * HTML so far. A part handed to its panel keeps the response open until it answers (up to the server's 1s cap), so
 * the whole body's time is not when the content came.
 */
async function contentAt(path) {
  const started = Date.now();
  const response = await fetch(new URL(path, test.info().project.use.baseURL));
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let html = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return { at: Number.POSITIVE_INFINITY, html };
    html += decoder.decode(value, { stream: true });
    if (html.includes("<h1")) {
      const at = Date.now() - started;
      await reader.cancel();
      return { at, html };
    }
  }
}

/** Counts the browser's own requests to one api path (the panel asking again). */
const counting = (page, path) => {
  const count = { asked: 0 };
  page.on("request", (request) => {
    if (request.url().includes(`${path}?`)) count.asked++;
  });
  return count;
};

test.describe("캐릭터 첫 로드 셸 @regression", () => {
  test.beforeEach(() => test.skip(test.info().project.name !== "desktop-1440", "한 번이면 된다(서버 동작)"));

  test("빠른 답: 첫 HTML에 내용이 있고 조회 중 화면이 없다, 조회는 한 번", async ({ page, request }) => {
    const name = fresh("빠른");
    const html = await (await request.get(characterPath(name))).text();
    // Soft: on develop's code (the red run) this fails, and the counts below still run and say what develop does.
    expect.soft(html, "조회 중 화면").not.toContain("aria-busy=\"true\"");
    expect(html).toContain("<h1");
    expect(await searches(request, name), "서버 렌더 한 번 = 조회 한 번").toBe(1);
    await page.goto(characterPath(name));
    await expect(page.locator("main h1")).toBeVisible();
    await page.waitForLoadState("networkidle");
    // The browser load is one more server render (the 2nd count); hydration reuses its answer, no client refetch.
    expect(await searches(request, name), "브라우저로 한 번 열기 = 서버 렌더의 조회 한 번만").toBe(2);
  });

  test("느린 답: 조회 중 화면을 먼저 보내고, 같은 요청의 답으로 내용을 채운다, 조회는 한 번", async ({ page, request }) => {
    const name = fresh("느린답");
    const html = await (await request.get(characterPath(name))).text();
    expect(html, "조회 중 화면이 먼저").toContain("aria-busy=\"true\"");
    expect(html.indexOf("aria-busy=\"true\""), "내용은 조회 중 화면 뒤에").toBeLessThan(html.lastIndexOf("<h1"));
    expect(await searches(request, name), "서버 렌더 한 번 = 조회 한 번(대기 뒤 다시 부르지 않는다)").toBe(1);
    await page.goto(characterPath(name), { waitUntil: "commit" });
    await expect(page.getByRole("status").filter({ hasText: LOADING })).toBeVisible();
    await expect(page.locator("main h1")).toBeVisible({ timeout: 10_000 });
    await expect(page.locator("main[aria-busy]")).toHaveCount(0);
    await page.waitForLoadState("networkidle");
    expect(await searches(request, name), "브라우저로 한 번 열기 = 서버 렌더의 조회 한 번만").toBe(2);
  });

  // PM 총괄 12-07: 조회 중 화면으로 갈지는 캐릭터와 순위 답이 정한다(순위가 넓은 화면의 첫 화면 높이를 정함). 원정대 카드
  // 기록이 늦어도(목 '카드늦음': 1.5초) 둘이 빠르면 조회 중 화면 없이 첫 HTML에 내용이 오고, 카드 기록은 패널이 나중에 채운다.
  test("빠른 캐릭터 · 늦은 카드 기록: 조회 중 화면 없이 첫 HTML에 내용, 카드 기록은 나중에", async ({ page }) => {
    const { at, html } = await contentAt(characterPath("카드늦음"));
    expect(html, "조회 중 화면").not.toContain("aria-busy=\"true\"");
    // The content did not wait for the card record (1.5 s late; the server's own wait for it is 1 s).
    expect(at, "첫 HTML의 내용까지").toBeLessThan(900);
    // Past the server's 1s cap its answer never comes, so the panel asks on its own: once.
    const cards = counting(page, "/api/characters/card-collection");
    await page.goto(characterPath("카드늦음"));
    await expect(page.locator("main h1")).toBeVisible();
    const loadingRecord = page.getByRole("status").filter({ hasText: "카드 기록을 불러오고 있어요" });
    await expect(loadingRecord).toHaveCount(0, { timeout: 10_000 });
    await expect(page.getByRole("region", { name: "원정대 카드 기록" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(cards.asked, "서버의 1초 제한을 넘긴 카드 기록은 패널이 한 번 묻는다").toBe(1);
  });

  // #2455 리뷰 P3(PM 총괄 12-07): 대기(150ms) 뒤 · 서버의 1초 제한 안에 온 부분(목 '카드조금늦음' · '원정대조금늦음')은
  // 서버가 이미 보낸 요청의 답을 패널이 이어받는다. 브라우저가 다시 묻지 않아, 한 로드에 부분마다 요청 하나다.
  // 목은 그 부분의 답을 이 시험이 놓아줄 때까지(최대 0.9초) 쥐고 있다: 화면이 그 부분 없이 나간 것을 본 뒤에 놓아주어,
  // 답이 늘 대기 뒤에 온다(#2472 리뷰 P3). 이름은 시험마다 새로 지어 다른 시험의 놓아주기와 섞이지 않는다.
  const letGo = (request, key) => request.post(`${MOCK}/__release?key=${encodeURIComponent(key)}`);

  test("늦은 카드 기록: 첫 HTML에는 없고, 패널이 서버의 답을 이어받아 브라우저는 묻지 않는다", async ({ page, request }) => {
    const first = fresh("카드조금늦음");
    const html = await (await request.get(characterPath(first))).text();
    expect(html, "조회 중 화면").not.toContain("aria-busy=\"true\"");
    expect(html, "카드 기록은 첫 HTML에서 불러오는 중").toContain("카드 기록을 불러오고 있어요");
    const name = fresh("카드조금늦음");
    const cards = counting(page, "/api/characters/card-collection");
    await page.goto(characterPath(name), { waitUntil: "commit" });
    const record = page.getByRole("region", { name: "원정대 카드 기록" });
    const loading = page.getByRole("status").filter({ hasText: "카드 기록을 불러오고 있어요" });
    await expect(loading, "화면은 카드 기록 없이 나감").toBeVisible();
    await letGo(request, `cards:${name}`);
    await expect(loading).toHaveCount(0, { timeout: 10_000 });
    await expect(record).toBeVisible();
    await expect(record.getByRole("button", { name: /다시 시도/ })).toHaveCount(0);
    await page.waitForLoadState("networkidle");
    expect(cards.asked, "브라우저의 카드 기록 요청").toBe(0);
  });

  test("늦은 원정대: 원정대 탭이 서버의 답을 이어받아 브라우저는 묻지 않는다", async ({ page, request }) => {
    const name = fresh("원정대조금늦음");
    const siblings = counting(page, "/api/characters/siblings");
    await page.goto(characterPath(name, "siblings"), { waitUntil: "commit" });
    await expect(page.getByRole("status").filter({ hasText: "원정대를 불러오고 있어요" }), "화면은 원정대 없이 나감").toBeVisible();
    await letGo(request, `siblings:${name}`);
    await expect(page.getByRole("region", { name: "아만", exact: true }).locator("li").first()).toBeVisible({ timeout: 10_000 });
    await page.waitForLoadState("networkidle");
    expect(siblings.asked, "브라우저의 원정대 요청").toBe(0);
  });

  // 순위가 대기(150ms)를 넘기면(목 '순위조금늦음': 0.4초) develop처럼 조회 중 화면을 먼저 보내고, 내용은 순위까지 넣어 보낸다.
  test("빠른 캐릭터 · 늦은 순위: 조회 중 화면을 거쳐, 내용에는 순위가 들어 있다", async ({ page, request }) => {
    const html = await (await request.get(characterPath("순위조금늦음"))).text();
    expect(html, "조회 중 화면이 먼저").toContain("aria-busy=\"true\"");
    expect(html.indexOf("aria-busy=\"true\""), "내용은 조회 중 화면 뒤에").toBeLessThan(html.lastIndexOf("<h1"));
    let asked = 0;
    page.on("request", (r) => {
      if (r.url().includes("/api/characters/rank?")) asked++;
    });
    await page.goto(characterPath("순위조금늦음"));
    const rank = page.getByRole("region", { name: "순위", exact: true });
    await expect(rank.getByText(/\d위$/).first()).toBeVisible({ timeout: 10_000 });
    await page.waitForLoadState("networkidle");
    expect(asked, "순위는 서버가 넘겨 브라우저가 묻지 않는다").toBe(0);
  });

  // PM 총괄 12-07: 다른 화면에서 넘어올 때 답이 늦으면, 누른 뒤 100ms 안에 위쪽 진행 막대가 뜨고 그동안 이전 화면이 남으며,
  // 답이 오면 캐릭터 화면으로 바뀐다.
  test("느린 답으로 넘어오기: 진행 막대가 100ms 안에 뜨고, 답이 오면 화면이 바뀐다", async ({ page }) => {
    const name = fresh("느린답");
    await gotoReady(page, "/rankings");
    await page.evaluate(() => {
      window.__pressAt = null;
      window.__barAt = null;
      document.addEventListener("keydown", (event) => {
        if (event.key === "Enter" && window.__pressAt === null) window.__pressAt = performance.now();
      }, true);
      window.__seen = null;
      const bar = document.querySelector("[data-nav-pending]");
      new MutationObserver(() => {
        if (!bar.hasAttribute("data-pending") || window.__seen) return;
        // Where the page was when the bar went on (the move has not landed: no race with the answer).
        window.__seen = { path: location.pathname };
        // Drawn: the frame that paints the change runs this callback first, then its style, layout and paint. Its time
        // is when that frame starts (the DOM change alone can come earlier, while the main thread is still busy).
        requestAnimationFrame(() => {
          window.__barAt = performance.now();
          window.__seen.opacity = getComputedStyle(bar).opacity;
        });
      }).observe(bar, { attributes: true });
    });
    await page.getByRole("button", { name: "캐릭터 검색" }).first().click();
    const box = page.getByRole("combobox", { name: "캐릭터 이름" });
    // The search's liquid surface is drawn at idle after the dialog opens. Its first draw in a browser with no shader
    // cache (every test browser) can hold the GPU process for ~100-190 ms, so the next frames come late (#2474). A
    // person types for longer than that; let it be drawn before typing so the bar is timed against Enter alone.
    await expect(page.locator(".cmd-field[data-liquid]"), "검색창의 액체 표면").toHaveCount(1);
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    await box.fill(name);
    await box.press("Enter");
    await expect.poll(() => page.evaluate(() => window.__barAt), { message: "진행 막대" }).not.toBeNull();
    const { pressAt, barAt, seen } = await page.evaluate(() => ({ pressAt: window.__pressAt, barAt: window.__barAt, seen: window.__seen }));
    expect(seen.opacity, "진행 막대가 보임").toBe("1");
    expect(barAt - pressAt, "누른 뒤 진행 막대를 그리는 프레임까지(ms)").toBeLessThan(100);
    // The old page was still there when the bar went on (the answer is 1.8 s late).
    expect(seen.path, "진행 막대가 뜬 때의 주소").toMatch(/^\/rankings/);
    await page.waitForURL(/\/character\//, { timeout: 20_000 });
    await expect(page.locator("main h1")).toBeVisible({ timeout: 20_000 });
    await expect(page.locator("main[aria-busy]")).toHaveCount(0);
  });

  // 없는 캐릭터: 빠르든 늦든 오늘과 같은 안내(늦으면 조회 중 화면을 거쳐서).
  for (const [label, name, slow] of [["빠른", "미존재", false], ["느린", "느린답미존재", true]])
    test(`${label} 없는 캐릭터 답도 같은 안내를 보인다`, async ({ page }) => {
      await page.goto(characterPath(name), { waitUntil: "commit" });
      if (slow) await expect(page.getByRole("status").filter({ hasText: LOADING })).toBeVisible();
      await expect(page.getByText("이름을 한 번 더 확인하고 다시 검색해 볼까요?")).toBeVisible({ timeout: 10_000 });
      await expect(page.locator("main[aria-busy]")).toHaveCount(0);
    });
});
