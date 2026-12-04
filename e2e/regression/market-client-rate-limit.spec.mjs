// 회귀(사용자 12-05, 장신구 매물): 이 방문자의 공식 호출 몫(429 CLIENT_RATE_LIMITED)에 걸리면 보석 · 장신구 화면의
// 매물 · 최저가 추이 · 시세표가 '불러오지 못했어요'가 아니라 다른 화면과 같은 방문자 안내('짧은 시간에 검색이 많아
// 잠깐 쉬어 가요')를 보이고, 다시 시도 단추는 남은 시간 동안 꺼져 있다('N초 뒤 다시 시도'). 사이트 전체 몫(429
// LOST_ARK_RATE_LIMITED)은 그 말('요청이 많아 잠시 쉬어 가요')로.
// 실패 예약은 목 전체가 공유한다: 이 파일은 `isolated` 프로젝트로 다른 프로젝트가 끝난 뒤 단독으로, 차례로(serial)
// 돌리고, 끝날 때마다 예약을 지운다.
import { test, expect, gotoReady } from "../support/fixtures.mjs";

const MOCK = process.env.E2E_MOCK_URL ?? `http://127.0.0.1:${process.env.E2E_MOCK_PORT ?? 3201}`;
const failNext = (request, plan) => request.post(`${MOCK}/__fail`, { data: plan });
const PAUSE = "짧은 시간에 검색이 많아 잠깐 쉬어 가요. 잠시 뒤 다시 시도해 주세요.";
const SITE = "요청이 많아 잠시 쉬어 가요. 잠시 뒤 다시 시도해 주세요.";

const BOARDS = [
  { name: "장신구", path: "/market/accessories?slot=NECKLACE&levels=HIGH,HIGH", api: "/api/v1/markets/auctions/accessories" },
  { name: "보석", path: "/market/gems?kind=겁화&level=10", api: "/api/v1/markets/auctions/gems" },
];

test.describe("시세판 방문자 몫 429 @regression", () => {
  test.describe.configure({ mode: "serial" });
  test.afterEach(async ({ request }) => {
    await request.delete(`${MOCK}/__fail`);
  });

  for (const board of BOARDS)
    for (const width of [390, 1280])
      test(`${width} ${board.name}: 매물 · 최저가 추이가 방문자 안내와 꺼진 다시 시도`, async ({ page, request }) => {
        await page.setViewportSize({ width, height: 900 });
        for (const part of ["listings", "history"])
          expect(
            (await failNext(request, { path: `${board.api}/${part}`, status: 429, code: "CLIENT_RATE_LIMITED", times: 20 })).ok(),
          ).toBe(true);
        await gotoReady(page, board.path);
        const listings = page.getByRole("region", { name: /매물$/ });
        await expect(listings.getByText(PAUSE)).toBeVisible();
        await expect(page.getByText("매물을 불러오지 못했어요.")).toHaveCount(0);
        await expect(listings.getByRole("button", { name: /초 뒤 다시 시도$/ })).toBeDisabled();
        const trend = page.getByRole("region", { name: /최저가 추이$/ });
        await expect(trend.getByText(PAUSE)).toBeVisible();
        await expect(trend.getByText("기간 기록은 아직 준비 중이에요.", { exact: false })).toHaveCount(0);
        await expect(trend.getByRole("button", { name: /초 뒤 다시 시도$/ })).toBeDisabled();
        // One count on screen per notice: the button's, never also '남은 시간 N초'.
        await expect(page.getByText(/남은 시간 \d+초/)).toHaveCount(0);
      });

  test("1280 장신구 시세표: 방문자 몫은 방문자 안내, 사이트 전체 몫은 그 말", async ({ page, request }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    for (const [code, words] of [
      ["CLIENT_RATE_LIMITED", PAUSE],
      ["LOST_ARK_RATE_LIMITED", SITE],
    ]) {
      await request.delete(`${MOCK}/__fail`);
      expect(
        (await failNext(request, { path: "/api/v1/markets/auctions/accessories", status: 429, code, times: 20 })).ok(),
      ).toBe(true);
      await gotoReady(page, "/market/accessories");
      await expect(page.getByText(words)).toBeVisible();
      await expect(page.getByText("장신구 시세를 불러오지 못했어요.")).toHaveCount(0);
      await expect(page.getByRole("button", { name: /초 뒤 다시 시도$/ }).first()).toBeDisabled();
    }
  });
});
