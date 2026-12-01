// 회귀(색 값 점검 12-01): 도구 페이지의 색 이름(--ink · --slate · --hairline · --action …)은 도구 페이지 틀에만 있어, 같은
// 모듈이 캐릭터 화면(시뮬레이터 탭 · 스펙업 탭)에 그려지면 값이 없어 입력 테두리 · 흐린 글자 · 초점 테두리가 사라졌다.
// 이제 :root에 있다. 이 화면들에서 var(--x)를 쓰는 규칙이 걸린 모든 요소에 그 값이 있는지 본다(밝은 · 어두운 · 흐린 화면; 흐린 화면은
// <html>의 data-theme로 켜지므로 그 값 묶음도 따로 본다).
import { test, expect, characterPath, gotoReady } from "../support/fixtures.mjs";

/** Rules that use var(--x) without a fallback, on elements they match, where --x has no value. */
const undefinedVars = () => {
  const out = new Set();
  const visit = (rules) => {
    for (const rule of rules) {
      if (rule.cssRules && !rule.selectorText) { visit(rule.cssRules); continue; }
      if (!rule.selectorText || !rule.style) continue;
      const vars = [...rule.style.cssText.matchAll(/var\(\s*(--[\w-]+)\s*\)/g)].map((m) => m[1]);
      if (!vars.length) continue;
      for (const raw of rule.selectorText.split(",")) {
        // A custom property resolves the same in any state, so plain states (:hover, :focus-visible, ::before …) are
        // stripped; a selector with a parenthesised one (:has(), :not()) would match more than it applies to: skipped.
        if (raw.includes("(")) continue;
        const sel = raw.replace(/::?[a-zA-Z-]+/g, "").trim();
        if (!sel) continue;
        let els;
        try { els = [...document.querySelectorAll(sel)].slice(0, 20); } catch { continue; }
        for (const el of els) {
          const cs = getComputedStyle(el);
          for (const v of vars) if (cs.getPropertyValue(v).trim() === "") out.add(`${raw.trim()} :: ${v}`);
        }
      }
    }
  };
  for (const sheet of document.styleSheets) { try { visit(sheet.cssRules); } catch { /* cross-origin */ } }
  return [...out];
};

for (const scheme of ["light", "dark", "dim"])
  for (const tab of ["simulator", "specup"])
    test(`캐릭터 ${tab} 탭 ${scheme}: 쓰는 색 값이 모두 정의되어 있음 @regression`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme === "light" ? "light" : "dark" });
      await page.setViewportSize({ width: 1280, height: 900 });
      await gotoReady(page, characterPath("상세", tab));
      if (scheme === "dim") await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dim"));
      // Settled: no request in flight, the tab's own code in (no waiting orb), and the fonts drawn.
      await page.waitForLoadState("networkidle");
      await expect(page.locator('[class*="tabCodeLoading"]')).toHaveCount(0);
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(undefinedVars)).toEqual([]);
    });
