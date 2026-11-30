// 회귀(PM-프론트 #1774 P3): 흔들림 기록(support/shifts.mjs)이 그때 페이지 상태를 읽다가 오류가 나도 흔들림 자체는
// 남는다(빠지면 흔들림 검사가 조용히 통과). 글꼴 목록 읽기가 오류를 내게 하고 흔들림을 일부러 만든다.
import { test, expect, gotoReady } from "../support/fixtures.mjs";
import { shiftsSince, watchShifts } from "../support/shifts.mjs";

test("흔들림 기록: 페이지 상태를 읽다 오류가 나도 흔들림은 남고 이유가 적힌다 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.addInitScript(() => {
    Object.defineProperty(document.fonts, Symbol.iterator, {
      configurable: true,
      value() {
        throw new Error("글꼴 목록 읽기 실패(검사용)");
      },
    });
  });
  await watchShifts(page);
  await gotoReady(page, "/market/quote");
  await page.waitForTimeout(300);
  // A box put at the top of main after load: everything below moves 24px.
  await page.evaluate(() => {
    const box = document.createElement("div");
    box.style.height = "24px";
    document.querySelector("main")?.prepend(box);
  });
  // The observer reports on its own schedule: wait for the entry rather than a fixed time (5 s at most).
  await expect.poll(async () => (await shiftsSince(page)).all, { message: "일부러 만든 흔들림이 기록되지 않음", timeout: 5000 }).toBeGreaterThan(0);
  expect((await shiftsSince(page)).moved).toContain("상태 읽기 실패: 글꼴 목록 읽기 실패(검사용)");
});

// A text whose glyphs move inside an element that stays put (hell-reward tablet 11-30: a name's glyph 2px higher before
// waking): the record says where the glyphs sat against the element before → now, which face was asked for and
// whether it is ready, and when faces landed, so a rare CI hit names drawing (font) apart from layout.
test("흔들림 기록: 움직인 글자는 요소 안 위치 · 글꼴 준비 · 글꼴 도착 시각을 남긴다 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await watchShifts(page);
  await gotoReady(page, "/market/quote");
  // A box of its own, taken out of the flow, so only its text moves (the box's top stays; nothing else is pushed). Not
  // fixed: Chrome reported no shift for a fixed box's text.
  await page.evaluate(() => {
    const box = document.createElement("p");
    box.id = "glyph-probe";
    box.textContent = "글자 위치 확인";
    Object.assign(box.style, { position: "absolute", top: "200px", left: "40px", margin: "0", fontSize: "13px", lineHeight: "19px" });
    document.body.append(box);
  });
  await page.waitForTimeout(300);
  const mark = await page.evaluate(() => performance.now());
  await page.evaluate(() => {
    document.getElementById("glyph-probe").style.paddingTop = "12px";
  });
  // A small text box scores ~0.0001, which rounds to 0 in `all`: wait for the text entry itself.
  await expect.poll(async () => (await shiftsSince(page, mark)).moved, { message: "글자 흔들림이 기록되지 않음", timeout: 5000 }).toContain("p>#text");
  const { moved } = await shiftsSince(page, mark);
  // The box did not move, so it is not a source: its earlier top is not known ('?'), never its top now (codex #2063 P2).
  expect(moved).toMatch(/p>#text \S+ \S+→\S+ \S+ \[글자 위치 요소 위 \?→\+1\d\.\d, 글꼴 \S+ \d+ 13px 준비 (true|false)\]/);
  // A face's weight can be a range ("kraken 400 700 도착 239ms").
  expect(moved).toMatch(/글꼴 도착 (-|[^;)]+ (도착|실패) \d+ms)/);
});

// The whole box moves (its parent's layout, not the font): the record never reads that as the glyph moving inside it.
// With the box among the sources both tops of a pair are its own (the same offset before and after); without it,
// before is '?'. Either way no made-up 'before' from the box's top now (codex #2063 P2: '-20→+4' read as a font change).
test("흔들림 기록: 상자째 움직이면 글자가 요소 안에서 움직였다고 적지 않는다 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await watchShifts(page);
  await gotoReady(page, "/market/quote");
  await page.evaluate(() => {
    const box = document.createElement("p");
    box.id = "glyph-probe";
    box.textContent = "상자째 움직임";
    Object.assign(box.style, { position: "absolute", top: "200px", left: "40px", margin: "0", fontSize: "13px", lineHeight: "19px", background: "#eee" });
    document.body.append(box);
  });
  await page.waitForTimeout(300);
  const mark = await page.evaluate(() => performance.now());
  await page.evaluate(() => {
    document.getElementById("glyph-probe").style.top = "220px";
  });
  await expect.poll(async () => (await shiftsSince(page, mark)).moved, { message: "상자 흔들림이 기록되지 않음", timeout: 5000 }).toContain("p>#text");
  const { moved } = await shiftsSince(page, mark);
  const pair = moved.match(/\[글자 위치 요소 위 (\S+)→(\S+),/);
  expect(pair, moved).not.toBeNull();
  // Either the box's own pair (same offset: it was layout) or an unknown before.
  expect(pair[1] === "?" || pair[1] === pair[2], moved).toBe(true);
});
