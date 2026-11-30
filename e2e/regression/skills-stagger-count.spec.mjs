// 회귀(v0.3.18 QA 전 점검, 12-01): 스킬 탭 요약의 '무력화' 수는 아이템 툴팁(깬 뒤에 오는 요청)에서 센다. 툴팁이 오기
// 전에는 모르는 값이라 '—'이고 '0개'가 아니다(전에는 0개였다가 실제 수로 바뀌며 칸도 움직였다). 두 자리 수가 와도 자리 ·
// 글자가 움직이지 않는다(왼쪽 정렬로 잡아 둔 4.5ch 칸, 사이트 글꼴이 아닌 시스템 글꼴에서도). 툴팁 요청이 실패하거나 옛 캐시라
// 정보 줄이 비어 있어도 '—'로 남는다(#2111 P3).
import { test, expect, gotoReady, characterPath } from "../support/fixtures.mjs";
import { watchShifts, shiftMark, shiftsSince } from "../support/shifts.mjs";
import { drawnFace, useUntunedSystemFace } from "../support/fonts.mjs";

// The mock's 12 active skills, 11 with a '무력화' line (tests/mock-backend.mjs STAGGER_MANY / STAGGER_OLD).
const NAME = "무력화많음";
const OLD = "툴팁옛모양";
// The summary row is dl > div > (dt, dd); toHaveText reads textContent, so '—' + the sr-only '알 수 없음' read as one string.
const stagger = (page) => page.locator("dl > div").filter({ has: page.locator("dt", { hasText: /^무력화$/ }) }).locator("dd");
const UNKNOWN = /^—알 수 없음$/;
/** One rendered frame after an answer: the state it sets is painted. */
const nextFrame = (page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));

const LEGS = [
  [320, "site"],
  [1280, "site"],
  // The 4.5ch claim with a face of other widths (the system one, as on devices without the site font).
  [320, "untuned"],
];

for (const [width, face] of LEGS)
  test(`${width} ${face}: 무력화 수는 툴팁이 오기 전 '—', 온 뒤 두 자리 수, 아무것도 움직이지 않는다 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    if (face === "untuned") {
      // Held, never answered (an aborted request is a console error): display: optional keeps the system face.
      await page.route(/\.woff2(\?|$)/, () => {});
      await useUntunedSystemFace(page);
    }
    let release;
    const held = new Promise((r) => (release = r));
    await page.route("**/api/characters/item-tooltips**", async (route) => {
      await held;
      await route.continue();
    });
    await watchShifts(page);
    const asked = page.waitForRequest((r) => r.url().includes("/api/characters/item-tooltips"));
    // Not gotoReady: the held request keeps the network busy, so 'networkidle' would never come; and with the font file
    // held too (untuned), neither would 'load'.
    await page.goto(characterPath(NAME, "skills"), { waitUntil: "domcontentloaded" });
    await expect(stagger(page)).toHaveText(UNKNOWN);
    // The page has woken and asked for the tooltips (held): from here, only the answer can change the count.
    await asked;
    if (face === "untuned") expect(await drawnFace(page), "맞추지 않은 시스템 글꼴").toBe("untuned");
    const mark = await shiftMark(page);
    release();
    await expect(stagger(page)).toHaveText("11개");
    await nextFrame(page);
    const shift = await shiftsSince(page, mark);
    expect(shift.all, `흔들림 (${shift.moved})`).toBe(0);
  });

test("툴팁 요청이 실패하면 무력화 수는 '—'로 남는다(0개라고 하지 않음) @regression", async ({ page }) => {
  await page.route("**/api/characters/item-tooltips**", (route) => route.fulfill({ status: 503, contentType: "application/json", body: "{}" }));
  // The tooltips query has retry: false, so this one 503 is its final state.
  const failed = page.waitForResponse((r) => r.url().includes("/api/characters/item-tooltips") && r.status() === 503);
  await gotoReady(page, characterPath(NAME, "skills"));
  await failed;
  await nextFrame(page);
  await expect(stagger(page)).toHaveText(UNKNOWN);
});

test("옛 캐시라 툴팁의 스킬 정보 줄이 비어 있으면 무력화 수는 '—'(적게 세지 않음) @regression", async ({ page }) => {
  // The tooltips answer (with the skills, their info lines empty) is in before the check.
  const answered = page.waitForResponse((r) => r.url().includes("/api/characters/item-tooltips") && r.ok());
  await gotoReady(page, characterPath(OLD, "skills"));
  await answered;
  await nextFrame(page);
  await expect(stagger(page)).toHaveText(UNKNOWN);
});
