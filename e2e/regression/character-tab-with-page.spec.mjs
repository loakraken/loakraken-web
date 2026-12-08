// 회귀(PM 총괄 12-07): 주소로 연 탭(?tab=스펙업 등, 처음 쓸 때 코드를 받는 탭)은 페이지와 함께 그린다 — 서버 HTML에서 탭이
// 따로 떼어 보내는 조각이 아니다. 서버는 앞에 HTML이 12.8KB 넘게 나간 뒤의 다 그린 Suspense 부분(500바이트 넘는)을 따로 보내고,
// 브라우저는 그런 조각을 짧게 붙잡았다가(첫 조각 300ms 뒤) 보이고, 탭은 페이지의 나머지보다 늦게 하이드레이션됐다.
// 페이지와 함께 그리면 탭 하이드레이션이 약 54ms 빠르고 TBT가 약 34ms 줄었다(360 A/B). LCP는 한가할 때 그대로였다.
// - 서버 HTML: 탭 제목 바로 뒤가 기다리는 자리(<template id="B:…">)가 아니라 탭 내용이다. 스펙업은 첫 문장이 그 안에 있다.
// - 요청은 그대로: 브라우저가 묻는 우리 API(종류 · 횟수)가 바뀌지 않고, 다른 곳은 묻지 않는다.
// - 320 · 360 · 390: 탐색 시작부터 흔들림 0.
// - 그 탭 코드가 오지 않으면 페이지 오류가 아니라 그 탭만 안내와 '다시 불러오기', 연결이 돌아오면 그 탭을 그린다.
import { test, expect, characterPath, fixtureIgnoresConsole } from "../support/fixtures.mjs";
import { shiftsSince, watchShifts } from "../support/shifts.mjs";

const NAME = "상세";
const DEALER_LEAD = /바꿨을 때 오르는 전투력과 드는 골드를 함께 보고, 처음에는/;
const failed = (page) => page.getByRole("alert").filter({ hasText: "이 탭을 불러오지 못했어요." });
const tabs = (page) => page.getByRole("navigation", { name: "캐릭터 정보 탭" });
// The 추천 순서 view: a dealer's first view of the tab.
const pathTable = (page) => page.getByRole("region", { name: "추천 순서" }).getByRole("table");
// What the 스펙업 tab asks for when opened by its address (the same before and after drawing it with the page).
const EXPECTED_API = ["/api/flags", "/api/characters/spec-up?sort=DELTA", "/api/characters/spec-up/path?sort=EFFICIENCY"].sort();

/** The server HTML right after the tab's heading: the tab itself, or a placeholder for a piece sent later. */
async function afterHeading(page, baseURL, tab) {
  const response = await page.request.get(new URL(characterPath(NAME, tab), baseURL).toString());
  expect(response.status()).toBe(200);
  const html = await response.text();
  const at = html.indexOf('id="character-tab-heading"');
  expect(at, "탭 제목이 서버 HTML에 있다").toBeGreaterThan(-1);
  const end = html.indexOf("</h2>", at);
  return { html, next: html.slice(end + "</h2>".length, end + "</h2>".length + 120) };
}

for (const tab of ["specup", "simulator", "collectibles", "avatars"])
  test(`서버 HTML: ?tab=${tab}는 탭 내용이 페이지와 함께 온다(따로 보내는 조각 아님) @regression`, async ({ page, baseURL }) => {
    const { next } = await afterHeading(page, baseURL, tab);
    expect(next, `탭 제목 뒤: ${next}`).not.toMatch(/<template id="B:/);
  });

test("서버 HTML: 스펙업 첫 문장은 탭 제목 뒤 탭 내용 안, 기다리는 자리 앞이 아니다 @regression", async ({ page, baseURL }) => {
  const { html } = await afterHeading(page, baseURL, "specup");
  const heading = html.indexOf('id="character-tab-heading"');
  const lead = html.search(DEALER_LEAD);
  expect(lead).toBeGreaterThan(heading);
  expect(html.slice(heading, lead), "제목과 첫 문장 사이에 따로 보낸 조각이 없다").not.toMatch(/<template id="B:|<div hidden id="S:/);
});

test("스펙업으로 열 때 묻는 것은 그대로: 우리 API 종류 · 횟수, 다른 곳 없음 @regression", async ({ page, baseURL }) => {
  const origin = new URL(baseURL).origin;
  const api = [];
  const elsewhere = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.origin !== origin) return void (url.protocol.startsWith("http") && elsewhere.push(url.href));
    if (!url.pathname.startsWith("/api/")) return;
    const query = [...url.searchParams].filter(([k]) => k !== "characterName").sort();
    api.push(`${url.pathname}${query.length ? `?${new URLSearchParams(query)}` : ""}`);
  });
  await page.goto(characterPath(NAME, "specup"));
  await expect(pathTable(page)).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(api.sort()).toEqual(EXPECTED_API);
  expect(elsewhere).toEqual([]);
});

for (const width of [320, 360, 390])
  test(`${width}: 스펙업으로 열 때 탐색 시작부터 흔들림 0 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await page.goto(characterPath(NAME, "specup"));
    await expect(page.getByText(DEALER_LEAD)).toHaveCount(1);
    await expect(pathTable(page)).toBeVisible();
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(500);
    const { all, moved } = await shiftsSince(page, 0);
    expect(all, `흔들림 (${moved})`).toBe(0);
  });

const CHUNK = /\/_next\/static\/chunks\/[^?]+\.js(\?|$)/;
// How a chunk names another chunk it may load (the chunk lists in the bundler's loaders).
const CHUNK_REF = /static\/chunks\/[\w~.-]+\.js/g;

// Text only the 스펙업 tab's own module carries, and text only its guide's module (spec-up-guide, a chunk of its own the
// tab loads on the client once the page has woken) carries.
const SPEC_UP_TAB_TEXT = "스펙업 가이드를 준비하고 있어요";
const GUIDE_TEXT = "이 단계에서 크라켄 점수가 보는 빌드가 바뀌어";

// Text only the 시뮬레이터 tab's own module carries, text only its simulator's module (combat-power, a chunk of its own
// the tab loads on the client once the page has woken) carries, and the simulator drawn.
// (Not its loading line: the simulator's module has the same line for its own wait.)
const SIMULATOR_TAB_TEXT = "값을 바꾸면 전투력이 얼마나 바뀌는지 항목별로 바로 계산해요.";
const SIMULATOR_TEXT = "아래에서 값을 바꾸면 바로 다시 계산해요.";
const simulatorDrawn = (page) => page.locator("#cp-cores");

/**
 * Every chunk a page opened by the tab's address can load, with its body. A tab's module is in more than one chunk (the
 * one named in the server HTML, and others asked for only when a try fails or when the tab is opened later), so waiting
 * for what a page asks for misses some on a busy runner. Instead: the chunks a page opened by the tab's address asks
 * for, then every chunk they name, and so on; each one read once with the context's own requests, outside any route.
 */
async function chunkBodies(page, tab = "specup", drawn = pathTable) {
  const scout = await page.context().newPage();
  const asked = new Set();
  scout.on("request", (request) => CHUNK.test(request.url()) && asked.add(new URL(request.url()).pathname));
  await scout.goto(characterPath(NAME, tab));
  await expect(drawn(scout)).toBeVisible();
  await scout.close();
  const queue = [...asked];
  const bodies = new Map();
  const seen = new Set(queue);
  while (queue.length) {
    const path = queue.shift();
    const body = await (await page.request.get(path)).text();
    bodies.set(path, body);
    for (const [ref] of body.matchAll(CHUNK_REF)) {
      const next = `/_next/${ref}`;
      if (seen.has(next)) continue;
      seen.add(next);
      queue.push(next);
    }
  }
  return bodies;
}

/** The paths of the chunks that carry `text`, at least `atLeast` of them. */
function withText(bodies, text, atLeast) {
  const found = new Set([...bodies].filter(([, body]) => body.includes(text)).map(([path]) => path));
  expect(found.size, `'${text}'가 든 청크 (살펴본 청크 ${bodies.size}개 중)`).toBeGreaterThanOrEqual(atLeast);
  return found;
}

/**
 * The chunks of code a tab loads inside itself once the page has woken (`inner`), apart from the tab's own (`own`). If
 * a bundler change ever put them together, blocking the inner code would block the tab's own as well, and a test meant
 * for the code inside the tab would quietly become a test of the tab's own code (#2537 review).
 */
function innerOnly(bodies, inner, own) {
  const blocked = withText(bodies, inner, 1);
  const tab = withText(bodies, own, 1);
  expect([...blocked].filter((path) => tab.has(path)), "안쪽 코드의 청크는 탭 자신의 청크와 따로다").toEqual([]);
  return blocked;
}

// The tab's own chunks: at least the one named in the server HTML and the one the tab's own import asks for.
const specUpChunks = async (page) => withText(await chunkBodies(page), SPEC_UP_TAB_TEXT, 2);

// Console errors other than the blocked chunks' own (logged on purpose).
function unexpectedErrors(page) {
  const errors = [];
  const expected = /ChunkLoadError|Failed to load chunk|Failed to load resource|net::ERR_FAILED/;
  page.on("console", (m) => m.type() === "error" && !fixtureIgnoresConsole(m) && !expected.test(m.text()) && errors.push(m.text()));
  page.on("pageerror", (e) => !expected.test(String(e)) && errors.push(String(e)));
  return errors;
}

/**
 * Runs `open` with the 스펙업 tab's chunks failing, checks the tab's own line, then lets them come and retries. Only those
 * chunks are routed: found first on pages of their own (specUpChunks), so the route holds no other request and reads no
 * body (#2530: reading every chunk in the route, one still being read as the test ended threw 'Response has been
 * disposed', and a busy runner waited on all of them).
 */
async function failThenRetry(page, open) {
  const blocked = await specUpChunks(page);
  const errors = unexpectedErrors(page);
  const state = { block: true };
  await page.route(
    (url) => blocked.has(url.pathname),
    (route) => (state.block ? route.abort("failed") : route.continue()),
  );
  await open();
  await expect(failed(page)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("Application error")).toHaveCount(0);
  await expect(tabs(page)).toBeVisible();
  await expect(failed(page).getByRole("button")).toHaveText(["다시 불러오기", "새로고침"]);
  state.block = false;
  await page.getByRole("button", { name: "다시 불러오기" }).click();
  await expect(page.getByText(DEALER_LEAD)).toHaveCount(1, { timeout: 15_000 });
  await expect(failed(page)).toHaveCount(0);
  expect(errors, "예상한 것 말고 다른 콘솔 오류가 없어야 한다").toEqual([]);
  // A chunk asked for as the page closes is not this test's business.
  await page.unrouteAll({ behavior: "ignoreErrors" });
}

test.describe("탭 코드가 오지 않을 때", () => {
  // The blocked chunks log on purpose; every other console error still fails (failThenRetry).
  test.use({ allowConsoleErrors: true });

  // A tab opened after the page is up (its own click, once the page has woken): the tab's code is asked for then, and
  // its failure always reaches the tab.
  test("나중에 연 탭: 페이지 오류가 아니라 그 탭만 안내와 '다시 불러오기', 연결이 돌아오면 그 탭을 그린다 @regression", async ({ page }) => {
    await failThenRetry(page, async () => {
      await page.goto(characterPath(NAME));
      await page.waitForFunction(() => window.__lkHydrated);
      await tabs(page).getByRole("link", { name: "스펙업" }).click();
    });
  });

  // The tab drawn with the page (opened by its address): its code is named in the server HTML, and here it fails at once,
  // before the page has woken (as offline or a 404 right after a deploy). Every chunk with the tab's code has to be
  // blocked: with one let through, the retry draws the whole tab and no line ever shows.
  test("주소로 연 탭: 코드가 곧바로 실패해도 그 탭만 안내와 '다시 불러오기', 연결이 돌아오면 그 탭을 그린다 @regression", async ({ page }) => {
    await failThenRetry(page, () => page.goto(characterPath(NAME, "specup")));
  });

  // The tab drawn with the page, once the page has woken: a chunk of the tab's own loaded only then (its guide) fails.
  // The boundary around the tab drawn with the page keeps that to the tab: its line and buttons, the tab list and the rest
  // of the page stay (#2535; without that boundary the whole character view went).
  test("주소로 연 탭: 깨어난 뒤 그 탭 안의 코드(가이드)가 오지 않아도 그 탭만 안내, 탭 목록과 페이지는 그대로 @regression", async ({ page }) => {
    const blocked = innerOnly(await chunkBodies(page), GUIDE_TEXT, SPEC_UP_TAB_TEXT);
    const errors = unexpectedErrors(page);
    await page.route(
      (url) => blocked.has(url.pathname),
      (route) => route.abort("failed"),
    );
    await page.goto(characterPath(NAME, "specup"));
    await expect(failed(page)).toBeVisible({ timeout: 15_000 });
    await expect(tabs(page)).toBeVisible();
    await expect(tabs(page).getByRole("link", { name: "스펙업" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByText("Application error")).toHaveCount(0);
    await expect(failed(page).getByRole("button")).toHaveText(["다시 불러오기", "새로고침"]);
    expect(errors, "예상한 것 말고 다른 콘솔 오류가 없어야 한다").toEqual([]);
    await page.unrouteAll({ behavior: "ignoreErrors" });
  });

  // The code a tab loads inside itself once the page has woken (the 스펙업 guide, the simulator) fails, then comes: the
  // tab's '다시 불러오기' asks for that code again and draws the tab (#2536: the failed load was kept, so the line came
  // back on every retry until a reload). Nothing is left unhandled on the way (the guide's early request, #2536).
  const INNER = [
    { name: "스펙업 가이드", tab: "specup", label: "스펙업", inner: GUIDE_TEXT, own: SPEC_UP_TAB_TEXT, drawn: pathTable },
    { name: "시뮬레이터", tab: "simulator", label: "시뮬레이터", inner: SIMULATOR_TEXT, own: SIMULATOR_TAB_TEXT, drawn: simulatorDrawn },
  ];
  for (const { name, tab, label, inner, own, drawn } of INNER)
    for (const how of ["주소로 연", "나중에 연"])
      test(`${how} 탭: 그 탭 안의 코드(${name})가 오지 않았다가 오면 '다시 불러오기'로 그 탭을 그린다 @regression`, async ({ page }) => {
        const blocked = innerOnly(await chunkBodies(page, tab, drawn), inner, own);
        const errors = unexpectedErrors(page);
        const uncaught = [];
        page.on("pageerror", (e) => uncaught.push(String(e)));
        const state = { block: true };
        await page.route(
          (url) => blocked.has(url.pathname),
          (route) => (state.block ? route.abort("failed") : route.continue()),
        );
        if (how === "주소로 연") await page.goto(characterPath(NAME, tab));
        else {
          await page.goto(characterPath(NAME));
          await page.waitForFunction(() => window.__lkHydrated);
          await tabs(page).getByRole("link", { name: label }).click();
        }
        await expect(failed(page)).toBeVisible({ timeout: 15_000 });
        await expect(tabs(page)).toBeVisible();
        await expect(failed(page).getByRole("button")).toHaveText(["다시 불러오기", "새로고침"]);
        state.block = false;
        await failed(page).getByRole("button", { name: "다시 불러오기" }).click();
        await expect(drawn(page)).toBeVisible({ timeout: 15_000 });
        await expect(failed(page)).toHaveCount(0);
        expect(uncaught, "처리되지 않은 오류가 없어야 한다").toEqual([]);
        expect(errors, "예상한 것 말고 다른 콘솔 오류가 없어야 한다").toEqual([]);
        await page.unrouteAll({ behavior: "ignoreErrors" });
      });
});
