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
    // Tall enough for every card to be on screen: the cards are laid out only near the screen (home.module.css
    // .deferred), and one never drawn keeps its placeholder box, which says nothing about this.
    await page.setViewportSize({ width, height: 6000 });
    // The page's scripts wait until the first HTML is measured, so that read is always before the page wakes (one
    // run read a width after it and saw nothing to compare).
    let wake;
    const asleep = new Promise((resolve) => (wake = resolve));
    await page.route(
      (url) => url.pathname.startsWith("/_next/static/") && url.pathname.endsWith(".js"),
      async (route) => {
        await asleep;
        await route.fallback();
      },
    );
    await page.goto("/", { waitUntil: "commit" });
    // The popular list is in the first HTML (no client fetch): its rows are there before the page wakes.
    await expect(page.locator('[aria-labelledby="popular-heading"] li').first()).toBeAttached();
    await expect(page.locator("#server-heading")).toBeAttached();
    // Styled before the first read (the stylesheets are not held), so an unstyled box is never the baseline.
    await page.waitForFunction(() => [...document.querySelectorAll('link[rel="stylesheet"]')].every((link) => link.sheet));
    const first = await cards(page);
    expect(first.some((box) => box.startsWith("popular-heading ")), "인기 검색 캐릭터 카드").toBe(true);
    wake();
    // Awake: the card's height keeper has run (its min-height is set).
    await expect(page.locator('[aria-labelledby="popular-heading"] > div[style*="min-height"]')).toHaveCount(1);
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(1_500);
    expect(await cards(page), "깨어난 뒤 카드 자리 · 높이").toEqual(first);
  });
