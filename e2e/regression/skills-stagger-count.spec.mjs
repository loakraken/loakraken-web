// 회귀(v0.3.18 QA 전 점검, 12-01): 스킬 탭 요약의 '무력화' 수는 아이템 툴팁(깬 뒤에 오는 요청)에서 센다. 툴팁이 오기
// 전에는 모르는 값이라 '—'이고 '0개'가 아니다(전에는 0개였다가 실제 수로 바뀌며 칸도 움직였다). 숫자가 와도 자리 · 글자가
// 움직이지 않는다(왼쪽 정렬로 잡아 둔 칸). 툴팁 요청이 실패해도 '—'로 남는다.
import { test, expect, gotoReady, characterPath } from "../support/fixtures.mjs";
import { watchShifts, shiftMark, shiftsSince } from "../support/shifts.mjs";

const NAME = "목캐릭터A";
// The summary row is dl > div > (dt, dd); toHaveText reads textContent, so '—' + the sr-only '알 수 없음' read as one string.
const stagger = (page) => page.locator("dl > div").filter({ has: page.locator("dt", { hasText: /^무력화$/ }) }).locator("dd");

for (const width of [320, 1280])
  test(`${width}: 무력화 수는 툴팁이 오기 전 '—', 온 뒤 숫자, 아무것도 움직이지 않는다 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    let release;
    const held = new Promise((r) => (release = r));
    await page.route("**/api/characters/item-tooltips**", async (route) => {
      await held;
      await route.continue();
    });
    await watchShifts(page);
    const asked = page.waitForRequest((r) => r.url().includes("/api/characters/item-tooltips"));
    // Not gotoReady: the held request keeps the network busy, so 'networkidle' would never come.
    await page.goto(characterPath(NAME, "skills"));
    await expect(stagger(page)).toHaveText(/^—알 수 없음$/);
    // The page has woken and asked for the tooltips (held): from here, only the answer can change the count.
    await asked;
    const mark = await shiftMark(page);
    release();
    await expect(stagger(page)).toHaveText(/^\d+개$/);
    await page.waitForTimeout(300);
    const shift = await shiftsSince(page, mark);
    expect(shift.all, `흔들림 (${shift.moved})`).toBe(0);
  });

test("툴팁 요청이 실패하면 무력화 수는 '—'로 남는다(0개라고 하지 않음) @regression", async ({ page }) => {
  await page.route("**/api/characters/item-tooltips**", (route) => route.fulfill({ status: 503, contentType: "application/json", body: "{}" }));
  // The tooltips query has retry: false, so this one 503 is its final state.
  const failed = page.waitForResponse((r) => r.url().includes("/api/characters/item-tooltips") && r.status() === 503);
  await gotoReady(page, characterPath(NAME, "skills"));
  await failed;
  await page.waitForTimeout(300); // let the error state render
  await expect(stagger(page)).toHaveText(/^—알 수 없음$/);
});
