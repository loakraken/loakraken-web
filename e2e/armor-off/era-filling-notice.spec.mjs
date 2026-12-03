// 2부 날(api loakraken/loakraken#1325, PM 총괄 12-04): ERA_FILLING_NOTICE가 정확히 on이면 랭킹 · 통계 맨 위 소개에
// '기록을 새로 모으고 있어' 한 줄이 나온다. 서버 스위치라 첫 HTML에 함께 와서 아래 내용을 밀지 않는다
// (이 설정의 서버는 2부 날 상태라 스위치를 켠다, playwright.armor-off.config.mjs).
import { test, expect } from "@playwright/test";

const LINE = "2부 개편 뒤 기록을 새로 모으고 있어 순위가 채워지는 데 시간이 걸려요.";
// 랭킹의 종류(이 서버는 운영 주소가 아니라 모두 열림)와 통계.
const PAGES = [
  "/rankings",
  "/rankings?type=roster",
  "/rankings?type=guilds",
  "/rankings?type=collectibles",
  "/rankings?type=bracelets",
  "/rankings?type=gems",
  "/stats",
];

for (const path of PAGES) {
  test(`${path}: 채워지는 중 한 줄이 첫 HTML에 한 번`, async ({ request }) => {
    const html = await (await request.get(path)).text();
    expect(html.split(LINE).length - 1, "첫 HTML에 그 줄이 정확히 한 번").toBe(1);
  });
}

test("320에서 랭킹 · 통계 소개 아래에 한 줄로 보이고, 제목 영역 안에 있다", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  for (const [path, heading] of [
    ["/rankings", "rankings-heading"],
    ["/stats", "stats-heading"],
  ]) {
    await page.goto(path);
    const note = page.getByRole("note").filter({ hasText: LINE });
    await expect(note).toHaveCount(1);
    await expect(note).toBeVisible();
    // 소개(hero) 안: 제목과 같은 영역의 마지막 줄.
    await expect(page.locator(`section[aria-labelledby="${heading}"]`).getByRole("note")).toHaveText(LINE);
  }
});
