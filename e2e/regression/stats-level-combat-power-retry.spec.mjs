// #2351 — 통계 분포 탭 '아이템 레벨별 전투력'이 실패해 다시 시도 상자를 그렸다가, 다시 시도로 답이 오면 그 아래가 움직이지
// 않는다. 실패 상자가 180px, 선 자리가 200px이라 아래 '보석 레벨 분포'와 기준 안내가 20px 내려가던 문제. 탭의 카드 상자와
// 그 아래 내용을 페이지 기준(소수 둘째 자리)으로 직접 비교한다(화면 밖에서도 잡히게).
import { test, expect, gotoReady } from "../support/fixtures.mjs";

const chart = (page) => page.getByRole("region", { name: "아이템 레벨별 전투력" });
const layout = (page) =>
  page.evaluate(() => {
    const n = (v) => Math.round(v * 100) / 100;
    const box = (el) => {
      const r = el.getBoundingClientRect();
      return `y${n(r.top + scrollY)} h${n(r.height)}`;
    };
    const region = document.querySelector('[aria-labelledby="stats-level-combat-power"]');
    // The chart's own box, then every heading and paragraph after it on the tab.
    const after = [...document.querySelectorAll("main h2, main p")].filter(
      (el) => region.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING && !region.contains(el),
    );
    return { chart: box(region), after: after.map((el) => `${el.tagName} ${box(el)}`) };
  });

for (const width of [1280, 360, 320])
  test(`${width}: 레벨별 전투력이 실패했다가 다시 시도로 답이 오면 그 아래가 움직이지 않는다 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    let fail = true;
    await page.route("**/api/stats/level-combat-power?*", (route) =>
      fail ? route.fulfill({ status: 500, json: { error: "test" } }) : route.fallback(),
    );
    await gotoReady(page, "/stats?tab=distribution");
    const retry = chart(page).getByRole("button", { name: "다시 시도" });
    await expect(retry).toBeVisible({ timeout: 30_000 });
    const before = await layout(page);
    expect(before.after.length, "차트 아래 내용").toBeGreaterThan(0);
    fail = false;
    await retry.click();
    await expect(chart(page).getByRole("img", { name: "아이템 레벨 구간별 전투력 중앙값" })).toBeVisible();
    expect(await layout(page), "답이 온 뒤 차트 · 아래 내용 자리").toEqual(before);
  });
