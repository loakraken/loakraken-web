// 회귀(PM 총괄 12-07): 순위 집계에 아직 없는 캐릭터(순위 응답 404 STATS_CHARACTER_NOT_OBSERVED)의 순위 패널이
// 순위 칸 자리(~818px)를 잡았다가 404가 온 뒤 ~100px로 줄어, 그 아래 화면이 ~716px 올라갔다.
// 서버가 페이지를 그리며 이미 받은 404를 그대로 넘겨, 패널은 첫 그림부터 안내 한 줄이고 다시 묻지 않는다.
// 다시 묻는 요청이 있으면(지금 develop) 1.5초 늦게 404를 돌려줘, 패널이 줄어드는 순간을 재현한다.
import { test, expect, characterPath, gotoReady } from "../support/fixtures.mjs";

const NOTE = "아직 순위 집계에 들어가지 않은 캐릭터예요.";

for (const width of [320, 360, 1440]) {
  test(`${width}px: 순위 집계에 없는 캐릭터의 순위 패널은 첫 그림부터 높이가 같다 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    // Every frame from the first paint: the panel's height, so a shrink below the fold (which layout-shift
    // entries do not report) is still seen. Only this panel: other panels may still fill in below it.
    await page.addInitScript(() => {
      window.__rankFrames = [];
      const sample = () => {
        const panel = document.querySelector('section[aria-label="순위"]');
        if (panel) {
          const r = panel.getBoundingClientRect();
          if (r.height > 0) window.__rankFrames.push(r.height);
        }
        requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    });
    let asked = 0;
    await page.route(/\/api\/characters\/rank\?/, async (route) => {
      asked++;
      await new Promise((resolve) => setTimeout(resolve, 1_500));
      await route.continue();
    });

    await gotoReady(page, characterPath("미관측"));
    const panel = page.getByRole("region", { name: "순위", exact: true });
    await expect(panel.getByText(NOTE)).toBeVisible({ timeout: 10_000 });
    // Long enough for a held client answer (1.5s) to have landed and been drawn.
    await page.waitForTimeout(2_000);

    const frames = await page.evaluate(() => window.__rankFrames);
    expect(frames.length, "패널이 그려진 프레임을 읽었다").toBeGreaterThan(0);
    expect(Math.max(...frames) - Math.min(...frames), `순위 패널 높이 ${Math.min(...frames)}~${Math.max(...frames)}px`).toBeLessThan(1);
    // The server's 404 is the answer: neither the panel nor the banner asks again.
    expect(asked, "브라우저가 순위를 다시 묻지 않는다").toBe(0);
    await expect(panel.getByRole("button", { name: /다시/ })).toHaveCount(0);
  });
}

test("순위가 늦는 캐릭터는 그대로 순위 칸 자리를 잡고 브라우저가 묻는다 @regression", async ({ page }) => {
  // The server gave up after 1s (no answer to pass on): the panel keeps the ranked boxes' room and fetches, as before.
  let asked = 0;
  page.on("request", (request) => {
    if (request.url().includes("/api/characters/rank?")) asked++;
  });
  await gotoReady(page, characterPath("순위늦음"));
  const panel = page.getByRole("region", { name: "순위", exact: true });
  await expect(panel.getByText(/\d위$/).first()).toBeVisible({ timeout: 10_000 });
  expect(asked).toBe(1);
});
