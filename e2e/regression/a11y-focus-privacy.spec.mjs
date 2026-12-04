// 회귀(접근성 점검 12-02, 프론트2 P2-2 · P2-3): ① 머리줄 '캐릭터 검색' 단추는 약관 화면(/contact · /credits · /privacy)에서도
// 키보드 초점 테두리가 보임 — Tailwind v4에서 outline-none + focus-visible:outline-2는 테두리 모양이 none으로 남아, 화면별 초점
// CSS가 없는 곳에서 보이지 않았음(같은 짝을 쓰던 부품 모두 원래 자리에서 고침). ② /privacy 320의 표는 옆으로 넘기는 상자라
// 키보드로 들어가 넘길 수 있고, 표마다 이름이 다른 영역(axe scrollable-region-focusable · landmark-unique 0).
import { createRequire } from "node:module";
import { test, expect, gotoReady } from "../support/fixtures.mjs";

// axe-core from the e2e package (devDependency, exact 4.13.0), injected as a script (as a11y-sweep does).
const AXE = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const axe = async (page, rules) => {
  await page.addScriptTag({ path: AXE });
  const result = await page.evaluate(
    async (values) => axe.run(document, { runOnly: { type: "rule", values }, resultTypes: ["violations"] }),
    rules,
  );
  return result.violations.flatMap((v) => v.nodes.map((n) => `${v.id} ${n.target.join(" ")}`));
};

/** Keyboard focus on `target` (focus-visible): focus it, one stop back, Tab in again; then its ring. */
const ringOf = async (page, target) => {
  await target.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  return target.evaluate((el) => {
    const s = getComputedStyle(el);
    return { active: el === document.activeElement, style: s.outlineStyle, width: parseFloat(s.outlineWidth) };
  });
};

for (const width of [320, 1280])
  for (const path of ["/contact", "/credits", "/privacy"])
    test(`${width} ${path}: 머리줄 '캐릭터 검색' 단추에 키보드 초점 테두리 @regression`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await gotoReady(page, path);
      const search = page.getByRole("button", { name: "캐릭터 검색" }).first();
      await expect(search).toBeVisible();
      const ring = await ringOf(page, search);
      expect(ring.active).toBe(true);
      expect(ring.style, "테두리 모양").toBe("solid");
      expect(ring.width).toBeGreaterThanOrEqual(2);
    });

// The same pair was fixed where it is defined, not per page: a part from another page shows its ring too.
test("1280 /market: 분류 줄의 키보드 초점 테두리(같은 짝, 원래 자리에서 고침) @regression", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await gotoReady(page, "/market");
  const tab = page.getByRole("navigation", { name: "시세 분류" }).getByRole("link", { name: "재련 추가 재료", exact: true });
  await expect(tab).toBeVisible();
  const ring = await ringOf(page, tab);
  expect(ring.active).toBe(true);
  expect(ring.style, "테두리 모양").toBe("solid");
  expect(ring.width).toBeGreaterThanOrEqual(2);
});

test("320 /privacy: 옆으로 넘기는 표는 키보드로 들어가 넘길 수 있고, 표마다 다른 이름의 영역 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await gotoReady(page, "/privacy");
  // Plain names, one per table (PM 총괄 12-02): distinct, so axe landmark-unique stays 0.
  const NAMES = ["수집하는 항목과 목적", "항목별 보유 기간", "위탁과 국외 이전"];
  const regions = page.locator("[role=region][tabindex='0']");
  await expect(regions).toHaveCount(3);
  expect(await regions.evaluateAll((list) => list.map((el) => el.getAttribute("aria-label")))).toEqual(NAMES);
  // The one that overflows at 320: into it by keyboard, then sideways with the arrow key.
  const wide = await regions.evaluateAll((list) => list.findIndex((el) => el.scrollWidth > el.clientWidth));
  expect(wide, "320에서 넘치는 표").toBeGreaterThanOrEqual(0);
  const box = regions.nth(wide);
  const ring = await ringOf(page, box);
  expect(ring.active).toBe(true);
  expect(ring.style).not.toBe("none");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => box.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
  expect(await axe(page, ["scrollable-region-focusable", "landmark-unique"])).toEqual([]);
});
