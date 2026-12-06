// #2439 review: on real WebKit (Safari engine), iPhone size. Safari has content-visibility but no scroll anchoring, so a
// panel above the screen drawn late (after a jump down) would move what the reader sees by however far its given
// height was off for this character. The deferral is gated on overflow-anchor (detail.module.css), so here every
// panel draws at once as before and the reading position holds on a sparse character (희소, the mock). Only the opt-in
// 'webkit-phone' project runs this folder (E2E_WEBKIT=1, the CI job 'e2e webkit').
import { test, expect, characterPath, gotoReady } from "../support/fixtures.mjs";
import { jumpThenClimb, rankSettled } from "../support/deferred-panels.mjs";

test("WebKit 폰: 캐릭터 패널을 미루지 않고, 아래로 건너뛴 뒤 올라와도 읽던 자리는 스크롤한 만큼만 움직인다", async ({ page }) => {
  await gotoReady(page, characterPath("희소"));
  await rankSettled(page);
  const deferred = await page.evaluate(() =>
    [...document.querySelectorAll("#character-main section[data-defer]")].map((panel) => getComputedStyle(panel).contentVisibility || "visible"),
  );
  expect(deferred.length, "미룰 수 있는 패널").toBeGreaterThan(0);
  expect(new Set(deferred), "WebKit에는 스크롤 앵커링이 없어 미루지 않는다").toEqual(new Set(["visible"]));
  const { moved } = await jumpThenClimb(page);
  expect(moved).toEqual([]);
});
