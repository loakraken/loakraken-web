// 시세판 아래 갱신 줄은 시각의 숫자만 바뀌면 너비가 그대로다(같은 너비 숫자 + 힌팅 끔, #2430)를 실제 WebKit(Safari 엔진)에서 본다.
// Chromium 검사(regression/market-note-digits)만으로는 Safari가 같은 설정을 다르게 그리는지(글자 간격 · 합자 등) 알 수 없다.
// 사이트 글꼴로 그린 것을 확인한 뒤 잰다(대체 글꼴로 그렸다면 이 검사는 아무것도 보지 않은 것이라 실패시킨다).
import { readFileSync } from "node:fs";
import { test, expect, gotoReady } from "../support/fixtures.mjs";

const board = (page) => page.locator('section[aria-labelledby="board-heading"]');
// Two board times whose digits differ in width (KST 06:11 and 08:48, same day).
const TIMES = ["2026-12-05T21:11:30Z", "2026-12-05T23:48:30Z"];

// The site font's own file (next/font serves these bytes under a hashed name), handed over at once: the font waits only
// briefly (display: optional), so a slow fetch on a busy runner would draw the fallback and fail the run.
const SITE_FONT = readFileSync(new URL("../../app/fonts/kraken-sans.woff2", import.meta.url));

test("DIAG green: 파일 바로 건넴 · 글꼴 늦음 — 390 갱신 줄(WebKit, 사이트 글꼴): 시각의 숫자만 바뀌면 너비 그대로", async ({ page }) => {
  // DIAG: every font file fetch comes 1.5 s late (a slow runner); registered first, so the spec's own font route wins.
  await page.route(/\.woff2(\?|$)/, async (route) => { await new Promise((r) => setTimeout(r, 1500)); await route.continue(); });
  let served = 0;
  await page.route(/\/kraken_sans[^/]*\.woff2(\?|$)/, (route) => {
    served++;
    return route.fulfill({ body: SITE_FONT, contentType: "font/woff2" });
  });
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
  // Drawn in the site face: the same line drawn in the fallback faces only comes out at another width.
  const drawn = await note.evaluate((p) => {
    const family = getComputedStyle(p).fontFamily;
    const clone = p.cloneNode(true);
    clone.style.cssText = `position:absolute;visibility:hidden;white-space:nowrap;font-family:${family.split(",").slice(1).join(",")}`;
    p.parentElement.append(clone);
    const fallback = clone.getBoundingClientRect().width;
    clone.remove();
    return { site: [...document.fonts].some((f) => f.family.replace(/"/g, "").toLowerCase() === "kraken" && f.status === "loaded"), fallback };
  });
  expect(served, "사이트 글꼴 파일을 바로 건넸다").toBeGreaterThan(0);
  expect(drawn.site, "사이트 글꼴을 받았다").toBe(true);
  expect(Math.abs(drawn.fallback - widths[1]), `사이트 글꼴로 그렸다(대체 글꼴만 ${drawn.fallback}, 페이지 ${widths[1]})`).toBeGreaterThan(1);
  expect(Math.abs(widths[0] - widths[1]), `06:11 ${widths[0]} · 08:48 ${widths[1]}`).toBeLessThanOrEqual(0.01);
});
