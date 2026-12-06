// #2439 review: on real WebKit (Safari engine), iPhone size. A panel above the screen drawn late (after a jump down)
// changes height by however far its given height was off for this character; only scroll anchoring keeps what the
// reader sees in place. The deferral is gated on overflow-anchor (detail.module.css): Safari before 27 has
// content-visibility but no anchoring, so there every panel draws at once as before; from 27 (the WebKit Playwright
// ships now is 27.x) it has anchoring and defers like Chromium. Either way the reading position holds on a sparse
// character (희소, the mock). Only the opt-in 'webkit-phone' project runs this folder (E2E_WEBKIT=1, the CI job
// 'e2e webkit').
import { test, expect, characterPath, gotoReady } from "../support/fixtures.mjs";
import { jumpThenClimb, rankSettled } from "../support/deferred-panels.mjs";

test("WebKit 폰: 스크롤 앵커링이 있을 때만 캐릭터 패널을 미루고, 아래로 건너뛴 뒤 올라와도 읽던 자리는 스크롤한 만큼만 움직인다", async ({ page }) => {
  await gotoReady(page, characterPath("희소"));
  await rankSettled(page);
  const { anchoring, deferred } = await page.evaluate(() => ({
    anchoring: CSS.supports("overflow-anchor", "auto"),
    deferred: [...document.querySelectorAll("#character-main section[data-defer]")].map(
      (panel) => getComputedStyle(panel).contentVisibility || "visible",
    ),
  }));
  test.info().annotations.push({ type: "anchoring", description: String(anchoring) });
  expect(deferred.length, "미룰 수 있는 패널").toBeGreaterThan(0);
  expect(new Set(deferred), `앵커링 ${anchoring ? "있음: 미룬다" : "없음: 미루지 않는다"}`).toEqual(
    new Set([anchoring ? "auto" : "visible"]),
  );
  const { left, moved } = await jumpThenClimb(page);
  // With the deferral on, the jump really leaves panels above undrawn (else the climb would check nothing).
  if (anchoring) expect(left.length, "건너뛴 뒤 그리지 않은 패널").toBeGreaterThan(0);
  expect(moved).toEqual([]);
});
