// 캐릭터 화면의 시뮬레이터 · 스펙업 · 길드 · 내실 · 아바타 탭 코드는 처음 쓸 때 온다: 첫 방문(전투
// 탭)이 받는 스크립트가 줄어든다. 탭에 마우스를 올리거나 초점이 가면 미리 받고, 첫 화면이 자리 잡은 뒤(불러오기 5초 뒤) 한가할 때 모두 받는다
// (데이터 절약 모드 · 2G는 빼고). 코드가 늦게 와도 탭 패널은 높이를 그대로 두고 오브를 보인다(화면 읽기 프로그램에는 '불러오고 있어요').
// 코드가 오지 않으면(연결 끊김, 배포 뒤 옛 이름) 한 번 더 받아 보고, 그래도 안 되면 그 탭만 한 줄과 '다시 불러오기' · '새로고침'을
// 보이고 나머지 화면은 그대로 쓴다.
import {
  test,
  expect,
  gotoReady,
  fixtureIgnoresConsole,
} from "../support/fixtures.mjs";
import { shiftsSince, watchShifts } from "../support/shifts.mjs";

const NAME = "전투력계산";
const isChunk = (href) => /\/_next\/static\/chunks\/.+\.js(\?|$)/.test(href);
const chunk = (r) => isChunk(r.url());
const tabs = (page) => page.getByRole("navigation", { name: "캐릭터 정보 탭" });
const simulatorReady = (page) =>
  page.getByRole("combobox", { name: "투구 품질" });
const failed = (page) =>
  page.getByRole("alert").filter({ hasText: "이 탭을 불러오지 못했어요." });

/**
 * The failing legs log the failed script on purpose (the browser's failed load, Next's ChunkLoadError, React's report of
 * the error its boundary caught): those lines only; any other console error still fails the test.
 */
function onlyChunkErrors(page) {
  const errors = [];
  page.on("console", (message) => {
    if (message.type() !== "error" || fixtureIgnoresConsole(message)) return;
    const text = message.text();
    if (
      /ChunkLoadError|Failed to load chunk|Failed to load resource|net::ERR_FAILED/.test(
        text,
      )
    )
      return;
    errors.push(text);
  });
  page.on("pageerror", (error) => errors.push(String(error)));
  return () =>
    expect(errors, "탭 코드 실패 말고 다른 콘솔 오류가 없어야 한다").toEqual(
      [],
    );
}
/** Save-Data on: no idle fetch, so only a hover, focus or the tab itself brings the code. */
const saveData = (page) =>
  page.addInitScript(() =>
    Object.defineProperty(navigator, "connection", {
      value: { saveData: true, effectiveType: "4g" },
    }),
  );

/** Opens a tab by its link with no hover or focus first (element.click()), so nothing fetched its code ahead. */
const openPlain = (page, label) =>
  tabs(page)
    .getByRole("link", { name: label, exact: true })
    .evaluate((a) => a.click());

/** From now on every script request fails while `state.block` is true (`state.once`: only each script's first ask). */
async function failScripts(page, state) {
  const seen = new Set();
  await page.route(
    (url) => isChunk(url.href),
    (route) => {
      const url = route.request().url();
      const first = !seen.has(url);
      seen.add(url);
      if (state.block && (!state.once || first)) return route.abort("failed");
      return route.continue();
    },
  );
}

test("첫 방문은 시뮬레이터 탭 코드를 받지 않고, 탭에 마우스를 올리면 받는다 @regression", async ({
  page,
}) => {
  await saveData(page);
  await gotoReady(page, `/character/${encodeURIComponent(NAME)}`);
  await page.waitForLoadState("networkidle");
  const ahead = page.waitForRequest(chunk, { timeout: 5_000 });
  await tabs(page)
    .getByRole("link", { name: "시뮬레이터", exact: true })
    .hover();
  await ahead;
  await tabs(page)
    .getByRole("link", { name: "시뮬레이터", exact: true })
    .click();
  await expect(simulatorReady(page)).toBeVisible();
});

test("한가할 때 받아 두어, 탭을 열 때 기다림(오브) 없이 바로 그린다 @regression", async ({
  page,
}) => {
  await gotoReady(page, `/character/${encodeURIComponent(NAME)}`);
  await page.waitForLoadState("networkidle");
  // The idle fetch: the first script asked for after the first screen settled (5 s past load, then an idle moment).
  await page.waitForRequest(chunk, { timeout: 15_000 });
  await page.waitForLoadState("networkidle");
  // Any waiting panel drawn from now on is counted (a tab's own data loading has its own look).
  await page.evaluate(() => {
    window.__waited = 0;
    new MutationObserver((records) => {
      for (const r of records)
        for (const node of r.addedNodes)
          if (
            node instanceof Element &&
            (node.matches('[class*="tabCodeLoading"]') ||
              node.querySelector('[class*="tabCodeLoading"]'))
          )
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

test("코드가 늦게 와도 탭 패널은 화면 높이를 지키고 오브를 보인 뒤 탭을 그린다(바쁨 표시 · 상태 글) @regression", async ({
  page,
}) => {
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
  await tabs(page)
    .getByRole("link", { name: "시뮬레이터", exact: true })
    .click();
  const waiting = page.locator('[class*="tabCodeLoading"]');
  await expect(waiting).toBeVisible();
  await expect(
    page.getByRole("status").filter({ hasText: "탭을 불러오고 있어요." }),
  ).toBeAttached();
  const panel = page.locator('[class*="tabPanel"]');
  await expect(panel).toHaveAttribute("aria-busy", "true");
  expect(
    await waiting.evaluate(
      (el) => el.closest('[class*="tabPanel"]').getBoundingClientRect().height,
    ),
  ).toBeGreaterThanOrEqual(799.5);
  await expect(simulatorReady(page)).toBeVisible({ timeout: 15_000 });
  await expect(waiting).toHaveCount(0);
  await expect(panel).not.toHaveAttribute("aria-busy", /.*/);
});

test.describe("탭 코드가 오지 않을 때", () => {
  // The fixture's blanket console check is off here; onlyChunkErrors keeps every other error failing.
  test.use({ allowConsoleErrors: true });

  test("코드를 처음 받지 못해도 한 번 더 받아 그대로 그린다(안내 없음) @regression", async ({
    page,
  }) => {
    await saveData(page);
    await gotoReady(page, `/character/${encodeURIComponent(NAME)}`);
    await page.waitForLoadState("networkidle");
    const check = onlyChunkErrors(page);
    await failScripts(page, { block: true, once: true });
    await openPlain(page, "시뮬레이터");
    await expect(simulatorReady(page)).toBeVisible({ timeout: 15_000 });
    await expect(failed(page)).toHaveCount(0);
    check();
  });

  test("다시 받아도 안 되면 그 탭만 안내와 버튼, 화면 · 다른 탭은 그대로, 연결이 돌아오면 '다시 불러오기'로 흔들림 없이 그린다 @regression", async ({
    page,
  }) => {
    await saveData(page);
    await watchShifts(page);
    await gotoReady(page, `/character/${encodeURIComponent(NAME)}`);
    await page.waitForLoadState("networkidle");
    const check = onlyChunkErrors(page);
    const state = { block: true, once: false };
    await failScripts(page, state);
    // Opened from the keyboard: the page puts the focus on the new tab's heading (screen readers hear the tab), and the
    // failure must leave it there (no button pulls it).
    const link = tabs(page).getByRole("link", {
      name: "시뮬레이터",
      exact: true,
    });
    await link.focus();
    await page.keyboard.press("Enter");
    await expect(failed(page)).toBeVisible({ timeout: 15_000 });
    await expect(page.locator("#character-tab-heading")).toBeFocused();
    const retry = page.getByRole("button", { name: "다시 불러오기" });
    // The two buttons in that order.
    await expect(failed(page).getByRole("button")).toHaveText([
      "다시 불러오기",
      "새로고침",
    ]);
    // The page stands: the tab bar is there and another tab opens.
    await expect(tabs(page)).toBeVisible();
    await tabs(page).getByRole("link", { name: "전투", exact: true }).click();
    await expect(failed(page)).toHaveCount(0);
    await openPlain(page, "시뮬레이터");
    await expect(failed(page)).toBeVisible({ timeout: 15_000 });
    // Back online: a fresh try draws the tab, and nothing moves on screen.
    state.block = false;
    const mark = await page.evaluate(() => performance.now());
    await retry.click();
    await expect(simulatorReady(page)).toBeVisible({ timeout: 15_000 });
    await expect(failed(page)).toHaveCount(0);
    await page.waitForTimeout(400);
    const { all, moved } = await shiftsSince(page, mark);
    expect(all, `흔들림 (${moved})`).toBe(0);
    check();
  });

  test("배포 뒤처럼 코드가 계속 없으면 '다시 불러오기'도 안내로 돌아오고, '새로고침'은 화면을 다시 불러온다 @regression", async ({
    page,
  }) => {
    await saveData(page);
    await gotoReady(page, `/character/${encodeURIComponent(NAME)}`);
    await page.waitForLoadState("networkidle");
    const check = onlyChunkErrors(page);
    await failScripts(page, { block: true, once: false });
    await openPlain(page, "시뮬레이터");
    await expect(failed(page)).toBeVisible({ timeout: 15_000 });
    // Tried again from the keyboard: the failed try comes back to the same line, and the focus stays on the page (the
    // old button went with the failed try; nothing pulls the focus into the new one).
    await page.getByRole("button", { name: "다시 불러오기" }).focus();
    await page.keyboard.press("Enter");
    await expect(failed(page)).toBeVisible({ timeout: 15_000 });
    await expect(
      page.getByRole("button", { name: "다시 불러오기" }),
    ).not.toBeFocused();
    await page.unrouteAll({ behavior: "ignoreErrors" });
    const reload = page.waitForEvent("load");
    await page.getByRole("button", { name: "새로고침" }).click();
    await reload;
    await expect(simulatorReady(page)).toBeVisible({ timeout: 15_000 });
    check();
  });
});
