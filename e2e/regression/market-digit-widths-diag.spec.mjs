// 진단 전용(병합 안 함): 시세판 갱신 줄과 같은 글꼴 · 크기로 숫자마다 그린 너비를 여러 설정에서 잰다. 줄마다 'DIGITDIAG '로 시작하는 JSON 한 줄.
import { test, expect, gotoReady } from "../support/fixtures.mjs";

test("진단: 갱신 줄 숫자 너비 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await gotoReady(page, "/market");
  const note = page.locator("section[aria-labelledby=board-heading] [class*=freshness] > p").first();
  await expect(note).toBeVisible();
  const out = await note.evaluate((p) => {
    const cs = getComputedStyle(p);
    const variants = {
      normal: "font-variant-numeric:normal",
      page: "",
      tnum: "font-variant-numeric:tabular-nums",
      tnumGeo: "font-variant-numeric:tabular-nums;text-rendering:geometricPrecision",
      geo: "font-variant-numeric:normal;text-rendering:geometricPrecision",
      tnumFfs: "font-feature-settings:'tnum' 1",
    };
    const res = { family: cs.fontFamily, size: cs.fontSize, numeric: cs.fontVariantNumeric, rendering: cs.textRendering, fonts: [...document.fonts].map((f) => `${f.family.replace(/"/g, "")}:${f.status}`).join(",") };
    for (const [name, css] of Object.entries(variants)) {
      const row = {};
      for (const s of ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", ":", "06:11", "08:48", "08:00", "06:41", "12. 6. 06:11 기준 · 등락: 전일 평균가 대비", "12. 6. 08:48 기준 · 등락: 전일 평균가 대비"]) {
        const span = document.createElement("span");
        span.style.cssText = `position:absolute;visibility:hidden;white-space:nowrap;${css}`;
        span.textContent = s.length === 1 ? s.repeat(10) : s;
        p.append(span);
        const w = span.getBoundingClientRect().width;
        span.remove();
        row[s.slice(0, 12)] = +(s.length === 1 ? w / 10 : w).toFixed(4);
      }
      res[name] = row;
    }
    return res;
  });
  console.log(`DIGITDIAG ${JSON.stringify(out)}`);
});
