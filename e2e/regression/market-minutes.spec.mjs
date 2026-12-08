// 회귀(K35 분 단위 차트): 시세 추이 '1시간' — 최근 1시간 판매 최저가를 시간 축 그대로(확인하지 않은
// 분은 비움), 얼마마다 확인하는지 한 줄로. 7일·14일과 오가도 흔들림 0, 분 단위로 확인하지 않는 품목은 안내.
import { test, expect, gotoReady, expectNoHorizontalOverflow } from "../support/fixtures.mjs";
import { shiftsDuring, watchShifts } from "../support/shifts.mjs";

// 320 (QA v0.3.8): on 1시간 the long caption widened the detail past the screen (345px), the page scrolled sideways.
for (const width of [1280, 360, 320])
  test(`@K35 ${width} 1시간 그래프와 확인 주기, 기간 전환 흔들림 0 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await gotoReady(page, "/market");
    const detail = page.getByRole("region", { name: "아비도스 융화 재료 시세" });
    await expect(detail).toBeVisible();
    await expect(detail.getByText("하루 평균 거래가와 거래량")).toBeVisible();
    const range = detail.getByRole("group", { name: "기간" });
    const hour = await shiftsDuring(page, () => range.getByRole("button", { name: "1시간" }).click(), 1500);
    await expect(detail.getByRole("img", { name: /^최근 1시간 판매 최저가/ })).toBeVisible();
    await expect(detail.getByText("판매 최저가 · 약 30초마다 확인 · 확인하지 않은 분은 비어 있어요")).toBeVisible();
    expect(hour.all, `1시간 전환 흔들림 (${hour.moved})`).toBe(0);
    // On 1시간 itself (the long caption): nothing past the screen, and the caption is whole, not cut.
    await expectNoHorizontalOverflow(page);
    const caption = detail.getByText("판매 최저가 · 약 30초마다 확인 · 확인하지 않은 분은 비어 있어요");
    expect(await caption.evaluate((el) => el.scrollWidth - el.clientWidth), "1시간 설명 잘림").toBeLessThanOrEqual(0);
    const back = await shiftsDuring(page, () => range.getByRole("button", { name: "7일" }).click(), 1500);
    await expect(detail.getByRole("img", { name: /^일 평균 거래가와 거래량/ })).toBeVisible();
    expect(back.all, `7일 전환 흔들림 (${back.moved})`).toBe(0);
    await expectNoHorizontalOverflow(page);
  });

test("@K35 10분마다 확인하는 품목은 그 주기를, 확인하지 않는 품목은 안내 @regression", async ({ page }) => {
  await gotoReady(page, "/market");
  const board = page.getByRole("region", { name: /재련 재료 시세/ });
  await board.getByRole("button", { name: /^운명의 파괴석 / }).first().click();
  const detail = page.getByRole("region", { name: "운명의 파괴석 시세" });
  await detail.getByRole("group", { name: "기간" }).getByRole("button", { name: "1시간" }).click();
  await expect(detail.getByText(/약 10분마다 확인/)).toBeVisible();

  await page.getByRole("navigation", { name: "시세 분류" }).getByRole("link", { name: "각인서" }).click();
  await page.getByRole("region", { name: /각인서 시세/ }).getByRole("listitem").first().getByRole("button").click();
  const other = page.getByRole("region", { name: /시세$/ }).last();
  await other.getByRole("group", { name: "기간" }).getByRole("button", { name: "1시간" }).click();
  await expect(other.getByText("이 품목은 분 단위로 확인하지 않아요. 일 단위 추이를 봐 주세요.")).toBeVisible();
});

test("1시간 시세가 요청 한도(429)면 다시 시도할 시간까지 1분 갱신도 기다린다 @regression", async ({ page }) => {
  // The web route passes the visitor rate limit on with its wait (#2458); before, the minute refresh asked again each
  // minute whatever the wait said.
  await page.clock.install();
  const asked = [];
  await page.route(/\/api\/markets\/items\/\d+\/minutes/, async (route) => {
    // The page's own clock (the test moves it), for both the ask time and the wait it is told.
    const now = await page.evaluate(() => Date.now());
    asked.push(now);
    await route.fulfill({
      status: 429,
      headers: { "Retry-After": "150" },
      json: { ok: false, error: { code: "LOST_ARK_RATE_LIMITED", status: 429, retryAt: now + 150_000, limit: "client" } },
    });
  });
  await gotoReady(page, "/market");
  const detail = page.getByRole("region", { name: "아비도스 융화 재료 시세" });
  await detail.getByRole("group", { name: "기간" }).getByRole("button", { name: "1시간" }).click();
  await expect.poll(() => asked.length).toBe(1);
  // In 5 s steps, so the page draws between them as it would: it asks again once the wait is over, not at 60 s.
  for (let step = 0; step < 40 && asked.length < 2; step++) {
    await page.clock.runFor(5_000);
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve())));
  }
  expect(asked.length, "기다린 뒤 다시 물음").toBe(2);
  const waited = asked[1] - asked[0];
  expect(waited, `다시 물을 때까지 ${waited}ms`).toBeGreaterThanOrEqual(150_000 - 1_000);
  expect(waited).toBeLessThan(150_000 + 60_000);
});
