// #2350 — 홈 카드는 첫 HTML의 자리 그대로다. 인기 검색 캐릭터 카드가 load 뒤 1px 커져(높이 유지 장치가 반올림한 높이를
// 최소 높이로 걸어서) 그 아래 카드가 모두 내려가던 문제. 창 높이 900에서는 움직임이 화면 밖이라 흔들림 기록에 잡히지
// 않으므로, 카드 상자를 페이지 기준(소수 둘째 자리)으로 load 전후 직접 비교한다.
import { test, expect } from "../support/fixtures.mjs";

const cards = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("main section[aria-labelledby]")].map((section) => {
      const r = section.getBoundingClientRect();
      const n = (v) => Math.round(v * 100) / 100;
      return `${section.getAttribute("aria-labelledby")} y${n(r.top + scrollY)} h${n(r.height)}`;
    }),
  );

for (const width of [320, 768, 1440])
  test(`${width}: 홈 카드(인기 검색 캐릭터와 그 아래)는 깨어난 뒤에도 첫 HTML의 자리 · 높이 그대로다 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/", { waitUntil: "commit" });
    // The popular list is in the first HTML (no client fetch): its rows are there before the page wakes.
    await expect(page.locator('[aria-labelledby="popular-heading"] li').first()).toBeAttached();
    await expect(page.locator("#server-heading")).toBeAttached();
    const first = await cards(page);
    expect(first.some((box) => box.startsWith("popular-heading ")), "인기 검색 캐릭터 카드").toBe(true);
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(1_500);
    expect(await cards(page), "깨어난 뒤 카드 자리 · 높이").toEqual(first);
  });
