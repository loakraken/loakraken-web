// 회귀(#2451): 폰에서 순위 패널은 화면 가까이 올 때까지 그리기를 미루고, 그동안 정해 둔 높이로 자리를 잡는다(#2439).
// 요청 한도(429) 대기 문장은 좁은 폭에서 두 줄인데 한 줄 높이만 잡았고, 넓은 폰에서는 한 줄인데 순위의 다시 시도
// 버튼(32px로 잡았지만 실제 18.5px) 때문에 오히려 컸다. 그리는 순간 그 아래 화면이 움직였다.
// 이제 대기 문장은 폰에서 늘 두 줄 자리를 갖고, 정해 둔 높이도 그만큼이다. 실패 한 줄도 그린 높이와 같다.
import { test, expect, gotoReady, characterPath } from "../support/fixtures.mjs";

const WAIT = "짧은 시간에 검색이 많아 잠깐 쉬어 가요. 잠시 뒤 다시 시도해 주세요.";
const FAILED = "순위를 불러오지 못했어요.";

/** The site font asked for once before the page under test (as banner-rank-length): the face the reader gets. */
const warmSiteFont = async (page) => {
  await gotoReady(page, "/");
  await page.evaluate(() => Promise.all([document.fonts.load("12px kraken"), document.fonts.load("700 12px kraken")]));
};

/** The rank panel's height before it is drawn (the given one) and once drawn. */
async function givenAndDrawn(page) {
  const rank = () =>
    page.evaluate(() => {
      const panel = document.querySelector('#character-main section[aria-label="순위"]');
      return {
        drawn: panel.querySelector("h2").checkVisibility({ contentVisibilityAuto: true }),
        height: Math.round(panel.getBoundingClientRect().height * 10) / 10,
      };
    });
  const before = await rank();
  // Below the first screen and not drawn yet: its height is the given one (else this would check nothing).
  expect(before.drawn, "그리기 전").toBe(false);
  await page.addStyleTag({ content: "section[data-defer] { content-visibility: visible !important; }" });
  const after = await rank();
  expect(after.drawn).toBe(true);
  return { given: before.height, drawn: after.height };
}

/** 순위한도 at this width: the given and drawn heights agree, the sentence keeps to two lines, the retry waits. */
async function checkLimited(page) {
  // 순위한도: the server's own ask and the browser's both get the 429 (the app does not retry a rate limit).
  await page.goto(characterPath("순위한도"));
  const panel = page.getByRole("region", { name: "순위", exact: true });
  await panel.getByText(WAIT).waitFor({ state: "attached" });
  await page.waitForLoadState("load");
  const { given, drawn } = await givenAndDrawn(page);
  expect(Math.abs(drawn - given), `잡아 둔 ${given}px, 그린 ${drawn}px`).toBeLessThanOrEqual(2);
  // Never more than the two lines kept for it (a third line would outgrow the given height).
  const sentence = await panel.getByText(WAIT).evaluate((p) => Math.round(p.getBoundingClientRect().height * 10) / 10);
  expect(sentence, "대기 문장은 두 줄 자리 안").toBeLessThanOrEqual(2 * 18.6 + 1);
  await expect(panel.getByRole("button", { name: /뒤 다시 시도$/ })).toBeDisabled();
}

test.describe("순위 패널: 그리기 전 높이와 그린 높이 @regression", () => {
  for (const width of [320, 360, 414, 600]) {
    test(`${width} (사이트 글꼴): 요청 한도 대기 문장`, async ({ page }, testInfo) => {
      test.skip(testInfo.project.name !== "desktop-1440", "폭은 각 시험이 정한다");
      await page.setViewportSize({ width, height: 800 });
      await warmSiteFont(page);
      await checkLimited(page);
    });
  }

  test("360: 순위 실패 한 줄", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-1440", "폭은 각 시험이 정한다");
    await page.setViewportSize({ width: 360, height: 800 });
    await warmSiteFont(page);
    // 순위늦음: the server gives up after 1s (no answer in the page), so the browser asks; both of its asks (the app
    // retries a failure once) get a 503.
    await page.route(/\/api\/characters\/rank\?/, (route) =>
      route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ code: "STATS_UNAVAILABLE", message: "" }) }),
    );
    await page.goto(characterPath("순위늦음"));
    const panel = page.getByRole("region", { name: "순위", exact: true });
    await panel.getByText(FAILED).waitFor({ state: "attached", timeout: 15_000 });
    await page.waitForLoadState("load");
    const { given, drawn } = await givenAndDrawn(page);
    expect(Math.abs(drawn - given), `잡아 둔 ${given}px, 그린 ${drawn}px`).toBeLessThanOrEqual(2);
  });
});

test.describe("순위 패널: 대체 글꼴 @regression", () => {
  // The aborted font files log failed requests; that is the point of the test. The app's own API asks must still load
  // (link prefetches the browser cancels on its own, `_rsc=`, are not this test's business).
  test.use({ allowConsoleErrors: true });

  test("320 (대체 글꼴): 요청 한도 대기 문장", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-1440", "폭은 각 시험이 정한다");
    await page.setViewportSize({ width: 320, height: 800 });
    const failed = [];
    page.on("requestfailed", (request) => failed.push(request.url()));
    await page.route(/\.woff2(\?|$)/, (route) => route.abort());
    await checkLimited(page);
    expect(failed.filter((url) => new URL(url).pathname.startsWith("/api/")), "실패한 API 요청").toEqual([]);
  });
});
