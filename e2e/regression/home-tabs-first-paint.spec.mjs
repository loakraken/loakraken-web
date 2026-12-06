// 홈 '인기 검색 캐릭터' · '인기 길드' 카드 머리: 첫 HTML이 어디서 끊겨 그려져도 기간 단추 묶음이 움직이지 않는다. 끊긴 곳이
// 단추 앞이면 묶음이 빈 상자(6×6)로 머리 끝에 그려졌다가 단추가 오며 왼쪽으로 자랐다(360, 7일 주소 0.0014, CI에서 가끔).
// 320 · 360 · 1280. 홈 첫 화면 판(home-first-paint-sweep)은 첫 화면만 보므로, 두 카드를 화면으로 가져와 그 안을 모든 곳에서 끊어 본다.
import { test, expect, gotoReady } from "../support/fixtures.mjs";
import { cutEverywhere } from "../support/first-paint.mjs";

// row: 첫 순위 줄. 머리만으로도 끊어 본 곳이 5곳을 넘으므로, 줄이 끝 표시를 잃어 숨은 채로 남으면 판이 그냥 통과한다.
// 끊기 전에 줄이 보이는지 먼저 본다(인기 캐릭터는 첫 캐릭터 링크, 인기 길드는 첫 길드 이름 줄).
const CARDS = [
  {
    name: "인기 검색 캐릭터",
    root: 'section[aria-labelledby="popular-heading"]|인기 검색 캐릭터',
    row: 'section[aria-labelledby="popular-heading"] ol li a[href^="/character/"]',
    path: "/",
  },
  {
    name: "인기 길드 7일",
    root: 'section[aria-labelledby="popular-guilds-heading"]|인기 길드',
    row: 'section[aria-labelledby="popular-guilds-heading"] ol[aria-label="인기 길드 순위"] li strong',
    path: "/?guildPeriod=7d",
  },
];

for (const width of [320, 360, 1280])
  for (const card of CARDS)
    test(`@A7 홈 ${width} ${card.name}: 첫 HTML이 카드 안 어디서 끊겨도 머리의 기간 단추가 움직이지 않는다 @regression`, async ({ page }) => {
      test.slow();
      await page.setViewportSize({ width, height: 900 });
      await gotoReady(page, card.path);
      await page.evaluate(() => document.fonts.ready);
      await expect(page.locator(card.root.split("|")[0]).getByRole("button").first()).toBeVisible();
      const row = page.locator(card.row).first();
      await expect(row).toBeVisible();
      await expect(row).not.toHaveText(/^\s*$/);
      const cut = await cutEverywhere(page, card.root);
      expect(cut.probed).toBeGreaterThan(5);
      expect(cut.value, `늦게 온 부분이 민 것:\n${cut.moved.join("\n")}`).toBe(0);
    });
