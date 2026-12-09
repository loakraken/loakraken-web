// #2439 review: on real WebKit (Safari engine), iPhone size. A panel above the screen drawn late (after a jump down)
// changes height by however far its given height was off for this character; only scroll anchoring keeps what the
// reader sees in place. The deferral is gated on overflow-anchor (detail.module.css): Safari before 27 has
// content-visibility but no anchoring, so there every panel draws at once as before; from 27 (the WebKit Playwright
// ships now is 27.x) it has anchoring and defers like Chromium. Either way the reading position holds on a sparse
// character (희소, the mock). Only the opt-in 'webkit-phone' project runs this folder (E2E_WEBKIT=1, the CI job
// 'e2e webkit').
import { test, expect, characterPath, gotoReady } from "../support/fixtures.mjs";
import { jumpThenClimb, rankSettled, undrawnAbove } from "../support/deferred-panels.mjs";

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

// #1648: straight to the 각인 panel in one jump (a link, a restored spot), the reader's panel must stay where it landed
// while the page settles. WebKit has no layout-shift entries, so the check is the panel's own box on the screen, right
// after the jump and a second later. Without anchoring (Safari before 27) every panel is drawn already, so the jump
// lands on the panel's real place; with it, panels above stay undrawn and anchoring must hold the panel when the one
// next to it is drawn.
const READ = "각인";
for (const width of [320, 390])
  test(`WebKit 폰 ${width}: '${READ}' 패널로 바로 가면, 페이지가 자리 잡는 동안 그 패널이 화면에서 움직이지 않는다`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await gotoReady(page, characterPath("희소"));
    await rankSettled(page);
    await page.waitForLoadState("networkidle");
    const anchoring = await page.evaluate(() => CSS.supports("overflow-anchor", "auto"));
    test.info().annotations.push({ type: "anchoring", description: String(anchoring) });
    const box = () =>
      page.evaluate((name) => {
        const panel = document.querySelector(`#character-main section[aria-label="${name}"]`);
        const r = panel.getBoundingClientRect();
        return { top: Math.round(r.top), height: Math.round(r.height), y: Math.round(scrollY) };
      }, READ);
    // One jump: the panel's top to the top of the screen.
    await page.evaluate((name) => {
      const panel = document.querySelector(`#character-main section[aria-label="${name}"]`);
      scrollTo(0, panel.getBoundingClientRect().top + scrollY);
    }, READ);
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    const landed = await box();
    const above = await undrawnAbove(page, READ);
    // With the deferral on, the jump really passes undrawn panels (else nothing is checked).
    if (anchoring) expect(above.length, `${READ} 위의 그리지 않은 패널`).toBeGreaterThan(0);
    await page.waitForTimeout(1000);
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    const settled = await box();
    console.log(`[webkit-jump] ${width} anchoring=${anchoring} above=${above.join(",")} landed=${JSON.stringify(landed)} settled=${JSON.stringify(settled)}`);
    expect(Math.abs(settled.top - landed.top), `${READ} 패널의 화면 위치 (${landed.top} → ${settled.top})`).toBeLessThanOrEqual(1);
    expect(settled.height, `${READ} 패널의 높이`).toBe(landed.height);
  });
