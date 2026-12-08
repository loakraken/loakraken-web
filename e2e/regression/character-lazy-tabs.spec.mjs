// 캐릭터 화면의 시뮬레이터 · 스펙업 · 길드 · 내실 · 아바타 탭 코드는 처음 쓸 때 온다: 첫 방문(전투 탭)이 받는 스크립트가 줄어든다.
// 탭에 마우스를 올리거나 초점이 가면 미리 받고, 첫 화면이 자리 잡은 뒤(불러오기 5초 뒤) 한가할 때 모두 받는다(데이터 절약 모드 · 2G는
// 빼고). 코드가 늦게 와도 탭 패널은 높이를 그대로 두고 오브를 보인다(화면 읽기 프로그램에는 '불러오고 있어요').
// 코드가 오지 않으면(연결 끊김, 배포 뒤 옛 이름) 한 번 더 받아 보고, 그래도 안 되면 그 탭만 한 줄과 '다시 불러오기' · '새로고침'을
// 보이고 나머지 화면은 그대로 쓴다. 코드는 왔는데 그리다 실패하면(탭의 버그) 다른 한 줄과 '새로고침', 그리고 오류를 남긴다.
import { test, expect, gotoReady, fixtureIgnoresConsole } from "../support/fixtures.mjs";
import { shiftsSince, watchShifts } from "../support/shifts.mjs";

const NAME = "전투력계산";
const isChunk = (href) => /\/_next\/static\/chunks\/.+\.js(\?|$)/.test(href);
const chunk = (r) => isChunk(r.url());
const tabs = (page) => page.getByRole("navigation", { name: "캐릭터 정보 탭" });
const simulatorReady = (page) => page.getByRole("combobox", { name: "투구 품질" });
const failed = (page) => page.getByRole("alert").filter({ hasText: "이 탭을 불러오지 못했어요." });
const broken = (page) => page.getByRole("alert").filter({ hasText: "이 탭을 보여 주지 못했어요." });

/** Save-Data on: no idle fetch, so only a hover, focus or the tab itself brings the code. */
const saveData = (page) =>
  page.addInitScript(() => Object.defineProperty(navigator, "connection", { value: { saveData: true, effectiveType: "4g" } }));

/** Opens a tab by its link with no hover or focus first (element.click()), so nothing fetched its code ahead. */
const openPlain = (page, label) =>
  tabs(page)
    .getByRole("link", { name: label, exact: true })
    .evaluate((a) => a.click());

/**
 * From now on every script request fails while `state.block` is true (`state.once`: only each script's first ask;
 * `state.delay`: the failure comes that many ms late).
 */
async function failScripts(page, state) {
  const seen = new Set();
  await page.route(
    (url) => isChunk(url.href),
    async (route) => {
      const url = route.request().url();
      const first = !seen.has(url);
      seen.add(url);
      if (!state.block || (state.once && !first)) return route.continue();
      if (state.delay) await new Promise((resolve) => setTimeout(resolve, state.delay));
      return route.abort("failed");
    },
  );
}

/**
 * The failing legs log on purpose (the failed script, Next's ChunkLoadError, React's report of what its boundary
 * caught, the tab's own log line): those lines only; any other console error still fails the test.
 */
function onlyExpectedErrors(page, allowed = /ChunkLoadError|Failed to load chunk|Failed to load resource|net::ERR_FAILED/) {
  const errors = [];
  page.on("console", (message) => {
    if (message.type() !== "error" || fixtureIgnoresConsole(message)) return;
    if (allowed.test(message.text())) return;
    errors.push(message.text());
  });
  // The probe's own error may also surface outside React (it breaks a browser API for the whole page); any other page
  // error still fails.
  page.on("pageerror", (error) => !allowed.test(String(error)) && errors.push(String(error)));
  return () => expect(errors, "예상한 것 말고 다른 콘솔 오류가 없어야 한다").toEqual([]);
}

test("첫 방문은 시뮬레이터 탭 코드를 받지 않고, 탭에 마우스를 올리면 받는다 @regression", async ({ page }) => {
  await saveData(page);
  await gotoReady(page, `/character/${encodeURIComponent(NAME)}`);
  await page.waitForLoadState("networkidle");
  const ahead = page.waitForRequest(chunk, { timeout: 5_000 });
  await tabs(page).getByRole("link", { name: "시뮬레이터", exact: true }).hover();
  await ahead;
  await tabs(page).getByRole("link", { name: "시뮬레이터", exact: true }).click();
  await expect(simulatorReady(page)).toBeVisible();
});

test("한가할 때 받아 두어, 탭을 열 때 기다림(오브) 없이 바로 그린다 @regression", async ({ page }) => {
  // Scripts on their way. A second waitForLoadState("networkidle") returns at once (the page reached that state
  // before), so the tabs were opened mid-fetch: a script the idle fetch asks for only after its first ones arrive was
  // then asked for by the tab itself, behind the orb (#2473).
  const inFlight = new Set();
  let lastChange = Date.now();
  page.on("request", (r) => chunk(r) && (inFlight.add(r), (lastChange = Date.now())));
  const settle = (r) => inFlight.delete(r) && (lastChange = Date.now());
  page.on("requestfinished", settle);
  page.on("requestfailed", settle);
  await gotoReady(page, `/character/${encodeURIComponent(NAME)}`);
  await page.waitForLoadState("networkidle");
  // The idle fetch: the first script asked for after the first screen settled (5 s past load, then an idle moment).
  await page.waitForRequest(chunk, { timeout: 15_000 });
  // Done: no script on its way, and none asked for in 500 ms (the next wave starts as the first scripts are run).
  await expect
    .poll(() => inFlight.size === 0 && Date.now() - lastChange > 500, { message: "한가할 때 받기가 끝남", intervals: [100] })
    .toBe(true);
  // Any waiting panel drawn from now on is counted (a tab's own data loading has its own look).
  await page.evaluate(() => {
    window.__waited = 0;
    new MutationObserver((records) => {
      for (const r of records)
        for (const node of r.addedNodes)
          if (node instanceof Element && (node.matches('[class*="tabCodeLoading"]') || node.querySelector('[class*="tabCodeLoading"]')))
            window.__waited++;
    }).observe(document.body, { childList: true, subtree: true });
  });
  await openPlain(page, "시뮬레이터");
  await expect(simulatorReady(page)).toBeVisible();
  await openPlain(page, "내실");
  await expect(page.getByRole("heading", { name: "내실 탭" })).toBeAttached();
  await openPlain(page, "스펙업");
  await expect(page.getByRole("heading", { name: "스펙업 탭" })).toBeAttached();
  expect(await page.evaluate(() => window.__waited)).toBe(0);
});

test("코드가 늦게 와도 탭 패널은 화면 높이를 지키고 오브를 보인 뒤 탭을 그린다(바쁨 표시 · 상태 글) @regression", async ({ page }) => {
  await saveData(page);
  await page.setViewportSize({ width: 360, height: 800 });
  await gotoReady(page, `/character/${encodeURIComponent(NAME)}`);
  await page.waitForLoadState("networkidle");
  // Every script asked for from now on comes 1.5 s late.
  await page.route(
    (url) => isChunk(url.href),
    async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1_500));
      await route.continue();
    },
  );
  await tabs(page).getByRole("link", { name: "시뮬레이터", exact: true }).click();
  const waiting = page.locator('[class*="tabCodeLoading"]');
  await expect(waiting).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "탭을 불러오고 있어요." })).toBeAttached();
  const panel = page.locator('[class*="tabPanel"]');
  await expect(panel).toHaveAttribute("aria-busy", "true");
  expect(await waiting.evaluate((el) => el.closest('[class*="tabPanel"]').getBoundingClientRect().height)).toBeGreaterThanOrEqual(799.5);
  await expect(simulatorReady(page)).toBeVisible({ timeout: 15_000 });
  await expect(waiting).toHaveCount(0);
  await expect(panel).not.toHaveAttribute("aria-busy", /.*/);
});

test.describe("탭이 오지 않거나 그려지지 않을 때", () => {
  // The fixture's blanket console check is off here; onlyExpectedErrors keeps every other error failing.
  test.use({ allowConsoleErrors: true });

  test("코드를 처음 받지 못해도 한 번 더 받아 그대로 그린다(안내 없음) @regression", async ({ page }) => {
    await saveData(page);
    await gotoReady(page, `/character/${encodeURIComponent(NAME)}`);
    await page.waitForLoadState("networkidle");
    const check = onlyExpectedErrors(page);
    await failScripts(page, { block: true, once: true });
    await openPlain(page, "시뮬레이터");
    await expect(simulatorReady(page)).toBeVisible({ timeout: 15_000 });
    await expect(failed(page)).toHaveCount(0);
    check();
  });

  test("다시 받아도 안 되면 그 탭만 안내와 버튼, 초점은 그대로, 다른 탭은 열림, 연결이 돌아오면 '다시 불러오기'로 흔들림 없이 그린다 @regression", async ({
    page,
  }) => {
    await saveData(page);
    await watchShifts(page);
    await gotoReady(page, `/character/${encodeURIComponent(NAME)}`);
    await page.waitForLoadState("networkidle");
    const check = onlyExpectedErrors(page);
    const state = { block: true, once: false };
    await failScripts(page, state);
    // Opened from the keyboard: the page puts the focus on the new tab's heading (screen readers hear the tab), and the
    // failure leaves it there (no button pulls it).
    await tabs(page).getByRole("link", { name: "시뮬레이터", exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect(failed(page)).toBeVisible({ timeout: 15_000 });
    await expect(page.locator("#character-tab-heading")).toBeFocused();
    await expect(failed(page).getByRole("button")).toHaveText(["다시 불러오기", "새로고침"]);
    // The page stands: the tab bar is there and another tab opens.
    await tabs(page).getByRole("link", { name: "전투", exact: true }).click();
    await expect(failed(page)).toHaveCount(0);
    await openPlain(page, "시뮬레이터");
    await expect(failed(page)).toBeVisible({ timeout: 15_000 });
    // Back online: a fresh try draws the tab, and nothing moves on screen.
    state.block = false;
    const mark = await page.evaluate(() => performance.now());
    await page.getByRole("button", { name: "다시 불러오기" }).click();
    await expect(simulatorReady(page)).toBeVisible({ timeout: 15_000 });
    await expect(failed(page)).toHaveCount(0);
    await page.waitForTimeout(400);
    const { all, moved } = await shiftsSince(page, mark);
    expect(all, `흔들림 (${moved})`).toBe(0);
    check();
  });

  test("'다시 불러오기'가 또 실패하면 초점은 새 '다시 불러오기'로 돌아오고, 그 사이 다른 곳으로 옮겼으면 그대로 둔다 @regression", async ({
    page,
  }) => {
    await saveData(page);
    await gotoReady(page, `/character/${encodeURIComponent(NAME)}`);
    await page.waitForLoadState("networkidle");
    const check = onlyExpectedErrors(page);
    const state = { block: true, once: false, delay: 0 };
    await failScripts(page, state);
    await openPlain(page, "시뮬레이터");
    await expect(failed(page)).toBeVisible({ timeout: 15_000 });
    const retry = page.getByRole("button", { name: "다시 불러오기" });
    // From the keyboard on the button: it goes with the failed try, and the new one takes the focus back.
    await retry.focus();
    await page.keyboard.press("Enter");
    await expect(failed(page)).toBeVisible({ timeout: 15_000 });
    await expect(retry).toBeFocused();
    // Pressed, then the user moves on to the tab bar before the try fails (1.5 s late): the focus stays there.
    state.delay = 1_500;
    await page.keyboard.press("Enter");
    const link = tabs(page).getByRole("link", { name: "스펙업", exact: true });
    await link.focus();
    await expect(failed(page)).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('[class*="tabCodeLoading"]')).toHaveCount(0);
    await expect(link).toBeFocused();
    check();
  });

  test("배포 뒤처럼 코드가 계속 없으면 '다시 불러오기'도 안내로 돌아오고, '새로고침'은 화면을 다시 불러온다 @regression", async ({
    page,
  }) => {
    await saveData(page);
    await gotoReady(page, `/character/${encodeURIComponent(NAME)}`);
    await page.waitForLoadState("networkidle");
    const check = onlyExpectedErrors(page);
    await failScripts(page, { block: true, once: false });
    await openPlain(page, "시뮬레이터");
    await expect(failed(page)).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: "다시 불러오기" }).click();
    await expect(failed(page)).toBeVisible({ timeout: 15_000 });
    await page.unrouteAll({ behavior: "ignoreErrors" });
    const reload = page.waitForEvent("load");
    await page.getByRole("button", { name: "새로고침" }).click();
    await reload;
    await expect(simulatorReady(page)).toBeVisible({ timeout: 15_000 });
    check();
  });

  test("탭의 스타일(CSS) 조각이 오지 않아도 연결 실패: 연결 안내와 버튼 둘, 그리기 오류로 남기지 않음 @regression", async ({ page }) => {
    await saveData(page);
    await gotoReady(page, `/character/${encodeURIComponent(NAME)}`);
    await page.waitForLoadState("networkidle");
    const logged = [];
    page.on("console", (message) => message.type() === "error" && logged.push(message.text()));
    const check = onlyExpectedErrors(page, /CSS|ChunkLoadError|Failed to load chunk|Failed to load resource|net::ERR_FAILED/);
    // From now on every stylesheet fails (the scripts come).
    await page.route(
      (url) => /\/_next\/static\/(chunks|css)\/.+\.css(\?|$)/.test(url.href),
      (route) => route.abort("failed"),
    );
    await openPlain(page, "시뮬레이터");
    await expect(failed(page)).toBeVisible({ timeout: 15_000 });
    await expect(failed(page).getByRole("button")).toHaveText(["다시 불러오기", "새로고침"]);
    await expect(broken(page)).toHaveCount(0);
    expect(logged.filter((line) => line.includes("[캐릭터 탭] 탭을 그리지 못했어요"))).toEqual([]);
    check();
  });

  test("코드는 왔는데 그리다 실패하면(탭의 버그) 연결 안내가 아닌 다른 한 줄과 '새로고침', 오류는 남기고 다른 탭은 열림 @regression", async ({
    page,
  }) => {
    await gotoReady(page, `/character/${encodeURIComponent(NAME)}`);
    await page.waitForLoadState("networkidle");
    const logged = [];
    page.on("console", (message) => message.type() === "error" && logged.push(message.text()));
    const check = onlyExpectedErrors(page, /e2e: 그리기 오류|\[캐릭터 탭\] 탭을 그리지 못했어요/);
    // From now on a new ResizeObserver throws: the 내실 tab makes one as it is drawn (its list keeps its tallest height).
    await page.evaluate(() => {
      window.__realResizeObserver = window.ResizeObserver;
      window.ResizeObserver = class {
        constructor() {
          throw new Error("e2e: 그리기 오류");
        }
      };
    });
    await openPlain(page, "내실");
    await expect(broken(page)).toBeVisible({ timeout: 15_000 });
    await expect(broken(page).getByRole("button")).toHaveText(["새로고침"]);
    await expect(failed(page)).toHaveCount(0);
    expect(logged.some((line) => line.includes("[캐릭터 탭] 탭을 그리지 못했어요"))).toBe(true);
    // The bug was the 내실 tab's alone: put the browser back, so the next tab is drawn as usual (every tab body is its
    // own chunk behind the same boundary, and 전투 makes a ResizeObserver too).
    await page.evaluate(() => {
      window.ResizeObserver = window.__realResizeObserver;
    });
    await tabs(page).getByRole("link", { name: "전투", exact: true }).click();
    await expect(page.locator("#character-tab-heading")).toHaveText("전투 탭");
    await expect(broken(page)).toHaveCount(0);
    check();
  });
});
