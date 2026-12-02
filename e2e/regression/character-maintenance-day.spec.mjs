// 회귀(Wave C #20, PM 총괄 12-02): 공식 API가 오류(LOST_ARK_API_ERROR, 502)로 답한 날이 공식 공지가 말한 점검일이면 '오늘은
// 로스트아크 점검일이에요' + 점검 공지 링크(새 창), 다른 날이면 '로스트아크 공식 서버가 응답하지 않았어요'(예전 '연결을 확인'
// 문구가 아님). 공지는 이 페이지가 이미 가진 것(홈 · 공지에서 왔을 때)만 읽고 따로 묻지 않는다 — 처음 바로 열면 일반 문구.
import { test, expect, characterPath, gotoReady } from "../support/fixtures.mjs";
import { shiftsSince, watchShifts } from "../support/shifts.mjs";

// The mock's notices carry a maintenance notice dated today (KST, by the server's clock) with this address. The home
// page draws them on the server, so the day is chosen by the page's own clock: today, or two days on.
const NOTICE_URL = "https://lostark.game.onstove.com/News/Notice/Views/1";
const onDay = (page, days) => page.clock.setFixedTime(new Date(Date.now() + days * 86_400_000));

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
  // Today the mock has the real 점검 notice and a 보상 one: the copy, and the link is the real notice's, not the 보상's.
  test(`${width}: 점검일(보상 공지와 함께)의 공식 서버 오류는 점검일 문구와 그 점검 공지 링크 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await onDay(page, 0);
    await searchFromHome(page);
    const alert = page.getByRole("alert").filter({ hasText: "점검일이에요" });
    await expect(alert.getByRole("heading", { name: "오늘은 로스트아크 점검일이에요" })).toBeVisible();
    await expect(alert).toContainText("점검이 끝났다면 잠시 뒤 다시 조회해 주세요.");
    const link = page.getByRole("link", { name: "점검 공지 보기 (새 창)" });
    await expect(link).toHaveAttribute("href", NOTICE_URL);
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(page.getByText("연결을 확인한 뒤")).toHaveCount(0);
  });

  test(`${width}: 다른 날의 공식 서버 오류는 공식 서버 문구, 공지 링크 없음 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await onDay(page, 2);
    await searchFromHome(page);
    await expect(page.getByRole("heading", { name: "로스트아크 공식 서버가 응답하지 않았어요" })).toBeVisible();
    await expect(page.getByText("잠시 뒤 다시 시도해 주세요.")).toBeVisible();
    await expect(page.getByRole("link", { name: /점검 공지 보기/ })).toHaveCount(0);
  });

  // A day whose only dated notice is a 보상 one (the mock's tomorrow): the official-server copy, no notice link.
  test(`${width}: 보상 공지만 있는 날의 공식 서버 오류는 공식 서버 문구 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await onDay(page, 1);
    await searchFromHome(page);
    await expect(page.getByRole("heading", { name: "로스트아크 공식 서버가 응답하지 않았어요" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "오늘은 로스트아크 점검일이에요" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: /점검 공지 보기/ })).toHaveCount(0);
  });
}

test("점검일이라도 공지를 아직 갖지 않은 첫 방문은 공식 서버 문구, 공지를 따로 묻지 않음, 흔들림 0 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await onDay(page, 0);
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
