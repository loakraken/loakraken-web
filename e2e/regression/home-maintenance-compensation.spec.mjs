// 회귀(PM 총괄 12-02, #2254 다음): 홈의 점검 띠도 캐릭터 화면의 점검일 문구와 같은 규칙 — 제목에 '보상'이 있는 공지는 그날
// 점검이 아니라 지난 점검의 보상이라 점검일로 세지 않는다. 보상 공지만 있는 날은 '오늘 점검' 띠가 없고, 진짜 점검 공지와 보상
// 공지가 같은 날이면 띠는 진짜 공지를 보인다. 목 공지: 오늘 진짜 점검 + 오늘 보상, 내일 보상 하나. 날은 페이지 시계로 고른다
// (홈 공지는 서버에서 그려지므로).
import { test, expect, gotoReady } from "../support/fixtures.mjs";

const onDay = (page, days) => page.clock.setFixedTime(new Date(Date.now() + days * 86_400_000));
const banner = (page) => page.getByRole("link").filter({ hasText: /^오늘 점검|^내일 점검/ });

for (const width of [360, 1280]) {
  test(`${width}: 보상 공지만 있는 날은 홈에 '오늘 점검' 띠가 없음 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await onDay(page, 1);
    await gotoReady(page, "/");
    await expect(page.getByRole("region", { name: "공지사항" })).toBeVisible();
    await expect(banner(page)).toHaveCount(0);
    await expect(page.getByRole("link", { name: /오늘 점검.*보상/ })).toHaveCount(0);
  });

  test(`${width}: 진짜 점검 공지와 보상 공지가 같은 날이면 띠는 진짜 공지 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await onDay(page, 0);
    await gotoReady(page, "/");
    const today = page.getByRole("link").filter({ hasText: /^오늘 점검/ });
    await expect(today).toHaveCount(1);
    await expect(today).toContainText("임시 점검 안내");
    await expect(today).not.toContainText("보상");
    await expect(today).toHaveAttribute("href", "https://lostark.game.onstove.com/News/Notice/Views/1");
  });
}
