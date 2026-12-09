// 다른 화면에서 캐릭터 화면으로 옮길 때(머리글 검색 · 홈 검색 · 목록의 이름 링크) 열릴 탭(주소에 탭이 없으면 전투)의 코드를 옮기기
// 시작할 때 함께 받는다. 화면이 뜬 뒤에야 받던 때는 탭 자리에 오브가 약 0.35초(360 · CPU 4배) 남았다(web profiling 12-10).
// 그냥 연 화면(홈 · 목록 · 여러 명 검색)은 그 코드를 받지 않는다.
import { test, expect, gotoReady } from "../support/fixtures.mjs";

const NAME = "상세";
const HOLD_MS = 1_000;
const isChunk = (href) => /\/_next\/static\/chunks\/.+\.js(\?|$)/.test(href);

/**
 * The 전투 tab's own scripts: a character page opened on another tab with Save-Data on (no idle fetch), then the 전투
 * tab hovered, which fetches its code ahead (tabs.tsx): the scripts asked for then.
 */
async function combatChunks(browser) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "connection", {
      value: { saveData: true, effectiveType: "4g" },
    }),
  );
  await gotoReady(page, `/character/${encodeURIComponent(NAME)}?tab=simulator`);
  await page.waitForLoadState("networkidle");
  const urls = new Set();
  page.on(
    "request",
    (r) => isChunk(r.url()) && urls.add(new URL(r.url()).pathname),
  );
  await page
    .getByRole("navigation", { name: "캐릭터 정보 탭" })
    .getByRole("link", { name: "전투", exact: true })
    .hover();
  await expect
    .poll(() => urls.size, {
      message: "전투 탭에 마우스를 올리면 그 코드를 받는다",
    })
    .toBeGreaterThan(0);
  await page.waitForTimeout(500);
  await context.close();
  return [...urls];
}

/** The character page's answer (its document and its RSC payload) held HOLD_MS, so the page cannot be up before then. */
const holdCharacterPage = (page) =>
  page.route(
    (url) => url.pathname.startsWith("/character/"),
    async (route) => {
      await new Promise((resolve) => setTimeout(resolve, HOLD_MS));
      await route.continue();
    },
  );

/** ms from the press (page clock) to the start of each of these scripts' requests, or null when not asked for. */
const startsAfter = (page, t0, paths) =>
  page.evaluate(
    ([t0, paths]) =>
      paths.map((p) => {
        const entry = performance
          .getEntriesByType("resource")
          .find((e) => new URL(e.name).pathname === p);
        return entry ? Math.round(entry.startTime - t0) : null;
      }),
    [t0, paths],
  );

/** Checks the 전투 code was asked for while the page's answer was still held, once each, and the page then opened. */
async function expectFetchedOnMove(page, t0, chunks, asked) {
  await page.waitForURL(/\/character\//, { timeout: 20_000 });
  await expect(page.locator("main h1")).toBeVisible({ timeout: 20_000 });
  const starts = await startsAfter(page, t0, chunks);
  for (const [i, ms] of starts.entries()) {
    expect(
      ms,
      `${chunks[i]}: 옮기기 시작할 때 받는다 (화면의 답은 ${HOLD_MS}ms 붙잡힘)`,
    ).not.toBeNull();
    expect(
      ms,
      `${chunks[i]}: 화면의 답이 오기 전에 받기 시작한다`,
    ).toBeLessThan(HOLD_MS / 2);
  }
  for (const c of chunks)
    expect(asked.filter((p) => p === c).length, `${c}: 한 번만 받는다`).toBe(1);
}

const record = (page) => {
  const asked = [];
  page.on(
    "request",
    (r) => isChunk(r.url()) && asked.push(new URL(r.url()).pathname),
  );
  return asked;
};

test.describe("캐릭터 화면으로 옮길 때 탭 코드", () => {
  test.use({ viewport: { width: 360, height: 780 } });

  test("머리글 검색 → Enter: 화면의 답이 오기 전에 전투 탭 코드를 받는다 @regression", async ({
    page,
    browser,
  }) => {
    test.setTimeout(60_000);
    const chunks = await combatChunks(browser);
    await gotoReady(page, "/rankings");
    const asked = record(page);
    await holdCharacterPage(page);
    await page.getByRole("button", { name: "캐릭터 검색" }).first().click();
    const box = page.getByRole("combobox", { name: "캐릭터 이름" });
    await box.fill(NAME);
    const t0 = await page.evaluate(() => performance.now());
    await box.press("Enter");
    await expectFetchedOnMove(page, t0, chunks, asked);
  });

  test("홈 검색 → Enter: 화면의 답이 오기 전에 전투 탭 코드를 받는다 @regression", async ({
    page,
    browser,
  }) => {
    test.setTimeout(60_000);
    const chunks = await combatChunks(browser);
    await gotoReady(page, "/");
    const asked = record(page);
    await holdCharacterPage(page);
    const box = page.locator("main input").first();
    await box.fill(NAME);
    const t0 = await page.evaluate(() => performance.now());
    await box.press("Enter");
    await expectFetchedOnMove(page, t0, chunks, asked);
  });

  test("목록의 이름 링크: 누르면 화면의 답이 오기 전에 전투 탭 코드를 받는다 @regression", async ({
    page,
    browser,
  }) => {
    test.setTimeout(60_000);
    const chunks = await combatChunks(browser);
    await gotoReady(page, "/rankings");
    const asked = record(page);
    await holdCharacterPage(page);
    const link = page
      .locator('main a[href^="/character/"]:not([href*="tab="])')
      .first();
    await link.scrollIntoViewIfNeeded();
    const t0 = await page.evaluate(() => performance.now());
    await link.click();
    await expectFetchedOnMove(page, t0, chunks, asked);
  });

  for (const path of [
    "/",
    "/rankings",
    "/multi-search?names=%EB%B9%84%EA%B5%901,%EB%B9%84%EA%B5%902",
  ])
    test(`그냥 연 ${path}: 전투 탭 코드를 받지 않는다 @regression`, async ({
      page,
      browser,
    }) => {
      test.setTimeout(60_000);
      const chunks = await combatChunks(browser);
      const asked = record(page);
      await gotoReady(page, path);
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(1_000);
      expect(
        asked.filter((p) => chunks.includes(p)),
        "받은 전투 탭 코드",
      ).toEqual([]);
    });
});
