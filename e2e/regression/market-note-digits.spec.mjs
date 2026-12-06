// 회귀: 시세판 아래 갱신 줄('… 기준 · 등락: 전일 평균가 대비')은 시각의 숫자만 바뀌면 너비가 그대로다(같은 너비 숫자).
// 숫자마다 너비가 다르면 시각만 바뀌어도 줄이 몇 px 늘거나 줄어든다(사이트 글꼴 12px에서 '0' 7.15px, '1' 5.26px).
// 사이트 글꼴로 그릴 때와, 글꼴 파일이 오지 않아 대체 글꼴로 그릴 때를 함께 본다. 대체 글꼴 경우는 경로 확인용이다: 대체 글꼴
// (Segoe UI · DejaVu Sans)은 숫자가 원래 같은 너비라 이 경우는 고치기 전에도 통과한다.
import { test, expect, gotoReady } from "../support/fixtures.mjs";

const board = (page) => page.locator('section[aria-labelledby="board-heading"]');
// Two board times whose digits differ in width (KST 06:11 and 08:48, same day).
const TIMES = ["2026-12-05T21:11:30Z", "2026-12-05T23:48:30Z"];

for (const face of ["사이트 글꼴", "대체 글꼴"])
  test.describe(face, () => {
    // The blocked font file logs a load error in the console.
    if (face === "대체 글꼴") test.use({ allowConsoleErrors: true });
    for (const width of [390, 1280])
      test(`${width} ${face}: 갱신 줄은 시각의 숫자만 바뀌면 너비 그대로 @regression`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        // Blocked, not delayed: a late file can still arrive before the first text layout and be used.
        if (face === "대체 글꼴") await page.route(/\.woff2(\?|$)/, (route) => route.abort());
        let time = null;
        await page.route("**/api/markets/board?*", async (route) => {
          let response;
          let body;
          try {
            response = await route.fetch();
            body = await response.json();
          } catch (error) {
            if (/disposed|aborted|cancell?ed/i.test(String(error?.message))) return;
            throw error;
          }
          if (body.ok && time) body.envelope.data.observedAt = time;
          await route.fulfill({ response, json: body });
        });
        await gotoReady(page, "/market");
        const note = board(page).locator("[class*=freshness] > p").first();
        await expect(note).toBeVisible();
        // The site face exists and every file of it failed (blocked), so nothing could be drawn in it.
        if (face === "대체 글꼴")
          await expect
            .poll(async () => {
              const states = await page.evaluate(() => [...document.fonts].filter((f) => f.family.replace(/"/g, "").toLowerCase() === "kraken").map((f) => f.status));
              return states.length && states.every((s) => s === "error") ? "모두 오류" : `[${states}]`;
            }, { message: "사이트 글꼴은 있고, 모두 막혀 오류" })
            .toBe("모두 오류");
        const widths = [];
        for (const [i, act] of [
          () => board(page).getByRole("group", { name: "정렬" }).getByRole("button", { name: "고가" }).click(),
          () => board(page).getByRole("navigation", { name: "페이지" }).getByRole("button", { name: "2" }).click(),
        ].entries()) {
          time = TIMES[i];
          await act();
          await expect(note).toContainText(i ? "08:48 기준" : "06:11 기준");
          widths.push(await note.evaluate((p) => p.getBoundingClientRect().width));
        }
        expect(Math.abs(widths[0] - widths[1]), `06:11 ${widths[0]} · 08:48 ${widths[1]}`).toBeLessThanOrEqual(0.01);
      });
  });
