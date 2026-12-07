// 회귀(#2456): 요청 한도(429)에 걸린 원정대 카드 기록 · 길드 탭은 고정 대기 문장을 보이고, 남은 시간은 다시 시도
// 버튼에만 나온다(#2448의 순위 패널과 같은 모양). 지금까지는 문장과 버튼 두 곳에서 시간이 함께 줄어들었다.
// 폰에서 카드 패널은 화면 가까이 올 때까지 그리기를 미루고 정해 둔 높이로 자리를 잡는다(#2439). 대기 문장은 좁은 폭에서
// 두 줄이라, 폰에서는 늘 두 줄 자리를 갖고 정해 둔 높이도 그만큼이다(#2451과 같은 규칙). 기록을 불러오지 못한 상태의
// 정해 둔 높이도 함께 본다: 두 상태 모두 기록 칸의 윗줄과 여백을 빠뜨려 좁은 폰에서 36px쯤 모자랐다.
// 조회수(#2458): 웹의 계약 사본에 429가 없어 502로 바뀌던 것이 이제 그대로 와서, 조회수 패널도 같은 대기 문장과 높이를 본다.
import { test, expect, characterPath } from "../support/fixtures.mjs";

const WAIT = "짧은 시간에 검색이 많아 잠깐 쉬어 가요. 잠시 뒤 다시 시도해 주세요.";
const PANELS = ["카드", "조회수"];

/** The site font asked for once before the page under test (as banner-rank-length): the face the reader gets. */
const warmSiteFont = async (page) => {
  await page.goto("/");
  await page.evaluate(() => Promise.all([document.fonts.load("12px kraken"), document.fonts.load("700 12px kraken")]));
};

/**
 * Each panel's given height (what it holds before it is drawn: its contain-intrinsic-block-size plus padding and
 * border, read from its style, so it does not matter whether the browser has drawn it yet) and its drawn height.
 */
async function givenAndDrawn(page) {
  await page.addStyleTag({ content: "section[data-defer] { content-visibility: visible !important; }" });
  return page.evaluate(
    (names) =>
      Object.fromEntries(
        names.map((name) => {
          const panel = document.querySelector(`#character-main section[aria-label="${name}"]`);
          const style = getComputedStyle(panel);
          const intrinsic = style.containIntrinsicBlockSize.match(/(-?[\d.]+)px/);
          const px = (value) => parseFloat(value) || 0;
          const given = intrinsic
            ? px(intrinsic[1]) + px(style.paddingTop) + px(style.paddingBottom) + px(style.borderTopWidth) + px(style.borderBottomWidth)
            : null;
          // The refill note (11px, two lines on phones in the estimate) is the record's longest line: at 320 it only
          // just fits two lines, and with Linux's text drawing it takes a third (CI, #2457). The estimates follow the
          // 360 layout and leave text that wraps at another width to scroll anchoring (lib/character/defer-estimates.ts),
          // so that line is counted here, not budgeted.
          const note = panel.querySelector('[id^="card-refill-note-"]');
          const lineHeight = note ? parseFloat(getComputedStyle(note).lineHeight) : 0;
          const noteLines = note ? Math.round(note.getBoundingClientRect().height / lineHeight) : 2;
          return [
            name,
            {
              deferred: panel.hasAttribute("data-defer"),
              given: given == null ? null : Math.round(given * 10) / 10,
              drawn: Math.round(panel.getBoundingClientRect().height * 10) / 10,
              noteLines,
              noteExtra: Math.max(0, noteLines - 2) * lineHeight,
            },
          ];
        }),
      ),
    PANELS,
  );
}

/** The given and drawn heights agree for each panel (on phones it is drawn late and holds the given one until then). */
async function checkHeights(page) {
  await page.waitForLoadState("load");
  const heights = await givenAndDrawn(page);
  const width = page.viewportSize().width;
  for (const name of PANELS) {
    const { deferred, given, drawn, noteLines, noteExtra } = heights[name];
    // Else this would check nothing.
    expect(deferred, `${name}: 미루는 패널`).toBe(true);
    expect(given, `${name}: 정해 둔 높이`).not.toBeNull();
    // From 360 the note keeps its two lines on every system; below, a third is allowed and counted.
    expect(noteLines, `${name}: 기록 채우기 안내 ${noteLines}줄`).toBeLessThanOrEqual(width < 360 ? 3 : 2);
    expect(
      Math.abs(drawn - noteExtra - given),
      `${name}: 잡아 둔 ${given}px, 그린 ${drawn}px (안내 ${noteLines}줄)`,
    ).toBeLessThanOrEqual(2);
  }
}

/** 기록한도 at this width: one count on screen per panel, the given and drawn heights agree, two lines at most. */
async function checkLimited(page) {
  // 기록한도: the card record and the views get a 429 (the app does not retry a rate limit).
  await page.goto(characterPath("기록한도"));
  const main = page.locator("#character-main");
  await expect(main.getByText(WAIT, { exact: true })).toHaveCount(PANELS.length);
  await checkHeights(page);
  for (const name of PANELS) {
    const panel = page.getByRole("region", { name, exact: true });
    const sentence = await panel.getByText(WAIT, { exact: true }).evaluate((p) => Math.round(p.getBoundingClientRect().height * 10) / 10);
    expect(sentence, `${name}: 대기 문장은 두 줄 자리 안`).toBeLessThanOrEqual(2 * 20 + 1);
    // The seconds left are on the retry button only.
    await expect(panel.getByRole("button", { name: /^\d+초 뒤 다시 시도$/ })).toBeDisabled();
    await expect(panel.getByText(/초 뒤 다시 시도해 주세요/)).toHaveCount(0);
  }
}

// Phone widths: the estimates follow the phone layout, where the record's head takes two lines. At 600 px it
// takes one, which the estimates do not follow (lib/character/defer-estimates.ts).
const WIDTHS = [320, 360, 414];

test.describe("요청 한도 대기 문장: 원정대 카드 기록 @regression", () => {
  for (const width of WIDTHS) {
    test(`${width} (사이트 글꼴): 시간은 버튼에만, 그리기 전 높이와 그린 높이`, async ({ page }, testInfo) => {
      test.skip(testInfo.project.name !== "desktop-1440", "폭은 각 시험이 정한다");
      await page.setViewportSize({ width, height: 800 });
      await warmSiteFont(page);
      await checkLimited(page);
    });
  }
});

test.describe("원정대 카드 기록을 불러오지 못하면: 그리기 전 높이와 그린 높이 @regression", () => {
  for (const width of WIDTHS) {
    test(`${width}`, async ({ page }, testInfo) => {
      test.skip(testInfo.project.name !== "desktop-1440", "폭은 각 시험이 정한다");
      await page.setViewportSize({ width, height: 800 });
      await warmSiteFont(page);
      // The browser's card record ask fails (the server does not send the record with the page when it has none).
      await page.route(/\/api\/characters\/card-collection\?/, (route) =>
        route.fulfill({
          status: 502,
          contentType: "application/json",
          body: JSON.stringify({ ok: false, error: { code: "LOST_ARK_API_ERROR", status: 502 } }),
        }),
      );
      await page.goto(characterPath("기록한도"));
      await expect(page.locator("#character-main").getByText("카드 기록을 불러오지 못했어요.", { exact: true })).toHaveCount(1);
      await checkHeights(page);
    });
  }
});

test.describe("요청 한도 대기 문장: 대체 글꼴 @regression", () => {
  // The aborted font files log failed requests; that is the point of the test. The app's own API asks must still load
  // (link prefetches the browser cancels on its own, `_rsc=`, are not this test's business).
  test.use({ allowConsoleErrors: true });

  test("320 (대체 글꼴): 시간은 버튼에만, 그리기 전 높이와 그린 높이", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-1440", "폭은 각 시험이 정한다");
    await page.setViewportSize({ width: 320, height: 800 });
    const failed = [];
    page.on("requestfailed", (request) => failed.push(request.url()));
    await page.route(/\.woff2(\?|$)/, (route) => route.abort());
    await checkLimited(page);
    expect(failed.filter((url) => new URL(url).pathname.startsWith("/api/")), "실패한 API 요청").toEqual([]);
  });
});

test("길드 탭: 요청 한도면 대기 문장, 시간은 버튼에만 @regression", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-1440", "한 폭이면 된다");
  // The browser's guild ask answered as the web route now answers the contract's 429 (tests/guild-detail.test.ts: the
  // route passes it on with its wait); the mock's guild is shared by every character, so it is answered here.
  await page.route(/\/api\/guilds\//, (route) =>
    route.fulfill({
      status: 429,
      headers: { "Retry-After": "30" },
      contentType: "application/json",
      body: JSON.stringify({ ok: false, error: { code: "CLIENT_RATE_LIMITED", status: 429, retryAt: Date.now() + 30_000, limit: "client" } }),
    }),
  );
  await page.goto(`${characterPath("상세")}?tab=guild`);
  const main = page.locator("#character-main");
  await expect(main.getByText(WAIT, { exact: true })).toBeVisible();
  await expect(main.getByRole("button", { name: /^\d+초 뒤 다시 시도$/ })).toBeDisabled();
  await expect(main.getByText(/초 뒤 다시 시도해 주세요/)).toHaveCount(0);
});
