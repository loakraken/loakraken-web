// 회귀(Wave C #20, PM 총괄 12-02): 공식 API가 오류(LOST_ARK_API_ERROR, 502)로 답한 날이 공식 공지가 말한 점검일이면 '오늘은
// 로스트아크 정기 점검일이에요' + 점검 공지 링크(새 창), 다른 날이면 '로스트아크 공식 서버가 응답하지 않았어요'(예전 '연결을 확인'
// 문구가 아님). 공지는 이 페이지가 이미 가진 것(홈 · 공지에서 왔을 때)만 읽고 따로 묻지 않는다 — 처음 바로 열면 일반 문구.
import { test, expect, characterPath, gotoReady } from "../support/fixtures.mjs";
import { shiftsSince, watchShifts } from "../support/shifts.mjs";

const NOTICE_URL = "https://lostark.game.onstove.com/News/Notice/Views/1";
/** The KST date `days` from now, as the notices carry it (YYYY-MM-DD). */
const kstDay = (days) => new Date(Date.now() + 9 * 3600_000 + days * 86_400_000).toISOString().slice(0, 10);

/** The home notices with the maintenance notice dated `days` from today. */
async function noticeOn(page, days) {
  await page.route(
    (url) => url.pathname === "/api/home/news",
    async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      const data = (json.envelope ?? json).data;
      const maintenance = data.notices.find((notice) => notice.category === "MAINTENANCE");
      maintenance.maintenanceDate = kstDay(days);
      maintenance.url = NOTICE_URL;
      await route.fulfill({ response, json });
    },
  );
}

/** From the home page (its notices now held), the header search to the failing character, in the page. */
async function searchFromHome(page) {
  await gotoReady(page, "/");
  await expect(page.getByText(/점검/).first()).toBeVisible();
  await page.getByRole("button", { name: "캐릭터 검색" }).first().click();
  await page.getByRole("combobox").fill("오류");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/character\//);
}

for (const width of [360, 1280]) {
  test(`${width}: 점검일의 공식 서버 오류는 점검일 문구와 공지 링크 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await noticeOn(page, 0);
    await searchFromHome(page);
    const alert = page.getByRole("alert").filter({ hasText: "정기 점검일" });
    await expect(alert.getByRole("heading", { name: "오늘은 로스트아크 정기 점검일이에요" })).toBeVisible();
    await expect(alert).toContainText("점검이 끝났다면 잠시 뒤 다시 조회해 주세요.");
    const link = page.getByRole("link", { name: "점검 공지 보기 (새 창)" });
    await expect(link).toHaveAttribute("href", NOTICE_URL);
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(page.getByText("연결을 확인한 뒤")).toHaveCount(0);
  });

  test(`${width}: 다른 날의 공식 서버 오류는 공식 서버 문구, 공지 링크 없음 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await noticeOn(page, 1);
    await searchFromHome(page);
    await expect(page.getByRole("heading", { name: "로스트아크 공식 서버가 응답하지 않았어요" })).toBeVisible();
    await expect(page.getByText("잠시 뒤 다시 시도해 주세요.")).toBeVisible();
    await expect(page.getByRole("link", { name: /점검 공지 보기/ })).toHaveCount(0);
  });
}

test("점검일이라도 공지를 아직 갖지 않은 첫 방문은 공식 서버 문구, 공지를 따로 묻지 않음, 흔들림 0 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await noticeOn(page, 0);
  const news = [];
  page.on("request", (r) => new URL(r.url()).pathname === "/api/home/news" && news.push(r.url()));
  await watchShifts(page);
  await gotoReady(page, characterPath("오류"));
  await expect(page.getByRole("heading", { name: "로스트아크 공식 서버가 응답하지 않았어요" })).toBeVisible();
  await expect(page.getByRole("link", { name: /점검 공지 보기/ })).toHaveCount(0);
  await page.waitForTimeout(600);
  expect(news, "공지 요청").toEqual([]);
  expect((await shiftsSince(page)).all, "흔들림").toBe(0);
});
