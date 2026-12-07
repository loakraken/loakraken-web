// 회귀(web #2502): /stats 필터 아래 표본 줄은 조건(역할·기간)을 눌러도 높이가 그대로다. 사이트 글꼴은 display:optional이라
// 첫 그림까지 준비되지 않은 방문은 끝까지 대체 글꼴로 그리고, 그 글꼴에서 360의 표본 줄은 '딜러'가 붙으면 한 줄 늘어
// 아래 탭 본문 전체가 18px 밀렸다(develop 10번 중 1번). 사이트 글꼴에서도 '7일'이면 한 줄 줄었다. 그래서 두 글꼴, 네 너비에서
// 누른 직후를 포함해 흔들림 0과 높이 그대로를 본다. 사용자가 정한 두 말('LOAKraken이 확인한 캐릭터 기준' 강조, '표본 N명')도 본다.
// 표본 부족 문장은 이 줄에서 뺐다(PM 총괄 12-08): 표본이 모자란 답에서도 줄에는 없고, 탭의 숫자 쪽(카드의 '참고값')이 말한다.
import { test, expect, gotoReady } from "../support/fixtures.mjs";
import { shiftsDuring, watchShifts } from "../support/shifts.mjs";
import { drawnFace } from "../support/fonts.mjs";

// The site font, drawn for sure (as market-rows-face.spec; code review P3-3 on #2507): display: optional may keep the
// matched fallback for this visit, so the same file is loaded as a face that is ready before it is used.
const useSiteFont = (page) =>
  page.evaluate(async () => {
    const rule = [...document.styleSheets]
      .flatMap((sheet) => [...sheet.cssRules])
      .find((r) => r instanceof CSSFontFaceRule && r.style.getPropertyValue("font-family").replace(/["']/g, "") === "kraken");
    if (!rule) return false;
    const [, file] = /url\(["']?([^"')]+)["']?\)/.exec(rule.style.getPropertyValue("src")) ?? [];
    if (!file) return false;
    const href = new URL(file, rule.parentStyleSheet?.href ?? location.href).href;
    const face = new FontFace("kraken-drawn", `url("${href}")`, { weight: "400 700" });
    document.fonts.add(await face.load());
    document.documentElement.style.setProperty("--font-kraken", "kraken-drawn");
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    return document.fonts.check('600 12px "kraken-drawn"');
  });

const CONTROLS = "form [role=group] button, form [role=radiogroup] [role=radio]";

for (const face of ["site", "fallback"])
  test.describe(`표본 줄 (${face === "site" ? "사이트 글꼴" : "대체 글꼴"})`, () => {
    // The blocked font files are logged by the browser; the page shows nothing about them.
    test.use({ allowConsoleErrors: face === "fallback" });

    for (const width of [320, 360, 768, 1440])
      test(`${width}px: 역할·기간을 눌러도 표본 줄 높이가 그대로이고 아래가 움직이지 않는다 @A7 @regression`, async ({ page }) => {
        test.slow();
        if (face === "fallback") await page.route(/\.woff2(\?|$)/, (route) => route.abort());
        await page.setViewportSize({ width, height: 900 });
        await watchShifts(page);
        await gotoReady(page, "/stats");
        if (face === "site") expect(await useSiteFont(page), "사이트 글꼴을 불러 그림").toBe(true);
        await page.waitForTimeout(600);
        const drawn = await drawnFace(page);
        if (face === "site") expect(drawn, "그리는 글꼴").toBe("site");
        const line = page.locator("form p[role=note]").first();
        // The user's words (10-10): the base in bold, then the sample count, in the words shown (not the unseen twin).
        const shown = line.locator(":scope > span:not([aria-hidden])").first();
        await expect(shown.locator("strong")).toHaveText("LOAKraken이 확인한 캐릭터 기준");
        await expect(shown).toContainText(/ · 표본 [\d,]+명 · /);
        const height = () => line.evaluate((el) => el.getBoundingClientRect().height);
        const first = await height();
        // No blank room on a phone: the words shown fill the line's room (the widest twin is not taller). Counted in
        // lines, not the words' box: an inline box is shorter than its lines, and a grid item stretches to the row.
        if (width <= 360) {
          const words = await shown.evaluate((el) => {
            const range = document.createRange();
            range.selectNodeContents(el);
            const step = parseFloat(getComputedStyle(el.closest("p")).lineHeight);
            const bottoms = [...range.getClientRects()].filter((r) => r.width > 0).map((r) => r.bottom).sort((a, b) => a - b);
            const lines = bottoms.filter((b, i) => i === 0 || b - bottoms[i - 1] > step / 2).length;
            return lines * step;
          });
          console.log(`표본 줄 ${face} ${width}: 글 ${words}px, 줄 ${first}px (그린 글꼴 ${drawn})`);
          expect(Math.abs(words - first), `${width}px 표본 줄 빈 자리 (글 ${words}px, 줄 ${first}px)`).toBeLessThan(1);
        }
        const pressed = [];
        const moved = [];
        // 딜러 → 서포터 → 전체, then each period: every press asks for another answer.
        for (const label of ["딜러", "서포터", "전체", "7일", "90일", "30일"]) {
          const control = page.locator(CONTROLS).filter({ hasText: new RegExp(`^${label}$`) }).first();
          if (!(await control.count()) || !(await control.isEnabled())) continue;
          const shift = await shiftsDuring(page, () => control.click(), 1500);
          pressed.push(`${label} ${await height()}px`);
          if (shift.all > 0) moved.push(`${label}: ${shift.all} (${shift.moved})`);
        }
        console.log(`표본 줄 ${face} ${width}: 처음 ${first}px, ${pressed.join(", ")}`);
        expect(pressed.length, "누른 조건").toBeGreaterThanOrEqual(3);
        expect(moved, `${width}px ${face}: 누른 뒤 흔들림`).toEqual([]);
        for (const entry of pressed) expect(entry, "표본 줄 높이").toMatch(new RegExp(` ${first}px$`));
      });
  });

// Below the minimum: the line says only the base, the count and the time, and the numbers under it say 참고값.
test("표본이 최소보다 적은 답: 표본 줄에는 부족 문장이 없고, 카드가 '참고값'으로 말한다 @A7 @regression", async ({ page }) => {
  // The first answer comes with the page; a pressed period asks the browser's own, answered here as below the minimum.
  await page.route(/\/api\/stats\/summary\?.*activeDays=7/, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    // The web's route answers { ok, envelope: the api's answer }.
    Object.assign(body.envelope.data.meta, { population: 12, sampleStatus: "COLLECTING" });
    await route.fulfill({ response, json: body });
  });
  await page.setViewportSize({ width: 360, height: 900 });
  await gotoReady(page, "/stats");
  await page.locator(CONTROLS).filter({ hasText: /^7일$/ }).first().click();
  const shown = page.locator("form p[role=note] > span:not([aria-hidden])").first();
  await expect(shown).toContainText(/ · 표본 12명 · \d{1,2}월 \d{1,2}일 \d{2}:\d{2} 집계$/);
  await expect(shown).not.toContainText("모이면");
  await expect(page.locator("dl dt").filter({ hasText: "참고값" }).first()).toBeVisible();
});
