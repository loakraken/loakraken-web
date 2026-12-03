// 회귀(QA 라이브 11-28 P2-2 · P2-3): 320에서 긴 이벤트 제목('8주년 기념 PC방 PARTY TIME')과 기타 일정의 긴 이름
// ('[습격]프라이겔리-[점령]-[습격]리베르탄')이 '…'로 잘려 끝까지 읽을 수 없었다. 이제 둘째 줄로 넘어가 다 보이고, 첫 화면부터
// 그 자리라 아무것도 움직이지 않는다(흔들림 0). 홈 · /news 이벤트, 홈 기타 일정. 1280에서는 한 줄 그대로(지키는 판).
import { test, expect, expectNoHorizontalOverflow, gotoReady } from "../support/fixtures.mjs";
import { shiftsSince, watchShifts } from "../support/shifts.mjs";
import { cutEverywhere } from "../support/first-paint.mjs";

const EVENT = "8주년 기념 PC방 PARTY TIME";
const ROUTE = "[습격]프라이겔리-[점령]-[습격]리베르탄";

/** Whole text drawn (not cut by an ellipsis or clipped) and on how many lines. */
const drawn = (locator) =>
  locator.evaluate((el) => {
    const style = getComputedStyle(el);
    const line = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.2;
    return {
      // Geometry only: the text runs past its box (develop: one line, clipped behind an ellipsis).
      cut: el.scrollWidth > el.clientWidth + 1,
      lines: Math.round(el.getBoundingClientRect().height / line),
    };
  });

for (const width of [320, 1280])
  for (const path of ["/", "/news"])
    test(`${width} ${path}: 긴 이벤트 제목이 잘리지 않는다 @regression`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await watchShifts(page);
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      const title = page.locator("strong", { hasText: EVENT }).first();
      await expect(title).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      const { cut, lines } = await drawn(title);
      expect(cut, "잘림").toBe(false);
      if (width === 320) expect(lines, "줄 수").toBe(2);
      else expect(lines, "줄 수").toBe(1);
      await page.waitForTimeout(800);
      const { all, moved } = await shiftsSince(page);
      expect(all, `흔들림 (${moved})`).toBe(0);
      await expectNoHorizontalOverflow(page);
    });

for (const width of [320, 1280])
  test(`${width} /: 기타 일정의 긴 이름이 잘리지 않는다 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    // The mock always sends 기타 일정: missing is a failure, never a skip.
    const others = page.locator("summary", { hasText: "기타 일정" }).first();
    await expect(others).toBeVisible();
    await others.click();
    const name = page.locator("strong", { hasText: ROUTE }).first();
    await expect(name).toBeVisible();
    const { cut, lines } = await drawn(name);
    expect(cut, "잘림").toBe(false);
    expect(lines, "줄 수").toBe(width === 320 ? 2 : 1);
    await expectNoHorizontalOverflow(page);
  });

// The long event's own row with the first HTML cut inside it (after each tag and text node, before the days-left badge):
// the title took the badge's room, fitted one line and grew to two when the badge came (0.0002 at /news 1280). The row
// is drawn once whole (data-fp-whole), so no cut inside it moves anything.
test("@A7 1280 /news: 긴 이벤트 줄이 그 줄 안 어디서 끊겨도 움직이지 않는다 @regression", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await gotoReady(page, "/news");
  await page.evaluate(() => document.fonts.ready);
  // Drawn: its end mark is in (a lost mark would keep the row hidden and pass the cut).
  await expect(page.locator("strong", { hasText: EVENT }).first()).toBeVisible();
  const cut = await cutEverywhere(page, `li|${EVENT}`);
  expect(cut.probed, cut.moved.join(" / ")).toBeGreaterThan(3);
  expect(cut.value, `늦게 온 부분이 민 것:\n${cut.moved.slice(0, 8).join("\n")}`).toBe(0);
});
// /schedule's upcoming cards share grid rows, and a card was as tall as its names (up to two lines): the long route
// name reaching its second line as the first HTML came in grew the row and moved the cards beside and below it (320,
// 0.0023). Both name lines are held from the first paint, so a cut anywhere in that card moves nothing.
test("@A7 320 /schedule: 긴 이름의 다가오는 일정 카드가 그 카드 안 어디서 끊겨도 움직이지 않는다 @regression", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 320, height: 900 });
  // One schedule shape on every run (PM-프론트 11-29: the leg pinned today, so its cards changed with the date): the
  // mock's chaos gates (13 places in one card) are on even dates and its field boss (one name) on odd ones, and the
  // probe below counts the cuts in all the cards. So the page is pinned to 10:00 KST on the next even date, and its
  // own schedule request asks for that date. That date is always ahead of the server's answer, so the client counts
  // the server's copy as old and asks again on mount; the cards come from that answer (the long route card is ahead
  // at 10:00). Not today: the server renders the real date, which the browser cannot move.
  const day = 86_400_000;
  let at = Date.now() + 9 * 3_600_000 + day;
  while (new Date(at).getUTCDate() % 2) at += day;
  const pinned = new Date(at).toISOString().slice(0, 10);
  await page.clock.setFixedTime(Date.parse(`${pinned}T10:00:00+09:00`));
  await page.route(
    (url) => url.pathname === "/api/home/schedule" && !url.searchParams.has("date"),
    (route) => route.continue({ url: `${route.request().url()}${route.request().url().includes("?") ? "&" : "?"}date=${pinned}` }),
  );
  // Cut only once the pinned day's answer is in: before it, the cards may still be the server's (real hour and date).
  const answered = page.waitForResponse((r) => r.url().includes("/api/home/schedule") && r.url().includes(`date=${pinned}`));
  await gotoReady(page, "/schedule");
  await answered;
  await page.evaluate(() => document.fonts.ready);
  const upcoming = page.getByRole("region", { name: "다가오는 일정" });
  await expect(upcoming.locator("li", { hasText: ROUTE }).first()).toBeVisible();
  // The whole card list: what moved were the cards beside and below the long one. Every card node is cut, not only
  // those the server HTML also holds: the server draws the cards for its own real hour and date (which no test can
  // pin), so matching against it made the count follow the clock. The rule being held (both name lines from the
  // first paint) is the cards' own CSS, the same in either copy.
  const cut = await cutEverywhere(page, `ul|${ROUTE}`, null, { serverHtml: false });
  expect(cut.probed, cut.moved.join(" / ")).toBeGreaterThan(10);
  expect(cut.value, `늦게 온 부분이 민 것:\n${cut.moved.slice(0, 8).join("\n")}`).toBe(0);
});