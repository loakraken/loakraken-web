// 회귀(접근성 점검 12-01, axe WCAG 2.2 AA + 키보드): 고친 것이 다시 깨지지 않게.
// ① 보석 시세의 지난 값 칸은 글자 대비 4.5:1 이상(페이지의 [data-stale] 흐림이 겹쳐 2.21:1이었음).
// ② 캐릭터 화면 패널 머리줄의 '자세히' 링크는 색만으로 구분하지 않음(밑줄).
// ③ 그림 없는 스킬도 자세히 단추가 크기를 가져, 보이지 않는 0×0 초점 자리가 없음.
// ④ 스펙업 추천 순서의 '시세를 몰라 뺀 항목'과 목표 전투력 입력은 키보드 초점 테두리가 보임
//   (도구 페이지에만 있는 --action 토큰을 써서 캐릭터 화면에서 테두리가 사라졌었음).
import { fileURLToPath } from "node:url";
import { test, expect, characterPath, gotoReady } from "../support/fixtures.mjs";

// The repo's own axe-core (lockfile, via the lint setup), injected as a script.
const AXE = fileURLToPath(new URL("../../node_modules/axe-core/axe.min.js", import.meta.url));
const axe = async (page, rules) => {
  await page.addScriptTag({ path: AXE });
  const result = await page.evaluate(
    // eslint-disable-next-line no-undef
    async (values) => axe.run(document, { runOnly: { type: "rule", values }, resultTypes: ["violations"] }),
    rules,
  );
  return result.violations.flatMap((v) => v.nodes.map((n) => `${v.id} ${n.target.join(" ")}`));
};

for (const width of [320, 1280])
  test(`${width} 보석 시세: 지난 값 칸도 글자 대비 4.5:1 이상 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await gotoReady(page, "/market/gems");
    const board = page.getByRole("table", { name: "4티어 보석 레벨별 즉시 구매 최저가" });
    await expect(board.getByRole("button", { name: /에 본 값$/ }).first()).toBeVisible();
    expect(await axe(page, ["color-contrast"])).toEqual([]);
  });

test("캐릭터 화면: 패널 머리줄의 링크는 색만으로 구분하지 않음 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await gotoReady(page, characterPath("상세"));
  await expect(page.getByRole("link", { name: "자세히" }).first()).toBeVisible();
  expect(await axe(page, ["link-in-text-block"])).toEqual([]);
});

for (const [width, tab] of [[1280, "skills"], [320, undefined]])
  test(`${width} 캐릭터 ${tab ?? "전투"} 탭: 그림 없는 스킬도 자세히 단추가 보이는 크기, 0×0 초점 자리 없음 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await gotoReady(page, characterPath("상세", tab));
    const triggers = page.getByRole("button", { name: /^합성 .+ 상세 보기$/ });
    await expect(triggers.first()).toBeVisible();
    // Every focusable button on the page that is not inside a display:none box has a size.
    const empty = await page.evaluate(() =>
      [...document.querySelectorAll("button:not([disabled]), a[href], [tabindex]:not([tabindex='-1'])")]
        .filter((el) => el.getClientRects().length > 0)
        .filter((el) => { const r = el.getBoundingClientRect(); return r.width === 0 || r.height === 0; })
        .map((el) => el.getAttribute("aria-label") ?? el.textContent.trim().slice(0, 20)),
    );
    expect(empty).toEqual([]);
  });

test("스펙업: '시세를 몰라 뺀 항목'과 목표 전투력 입력은 키보드 초점 테두리가 보임 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await gotoReady(page, characterPath("상세", "specup"));
  const summary = page.locator("summary").filter({ hasText: "시세를 몰라" }).first();
  const goal = page.getByRole("textbox", { name: "목표 전투력" });
  for (const target of [summary, goal]) {
    await expect(target).toBeVisible();
    await target.focus();
    // Keyboard focus (focus-visible): back one stop and Tab in again.
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    const ring = await target.evaluate((el) => {
      const s = getComputedStyle(el);
      return { active: el === document.activeElement, style: s.outlineStyle, width: parseFloat(s.outlineWidth) };
    });
    expect(ring.active).toBe(true);
    expect(ring.style).not.toBe("none");
    expect(ring.width).toBeGreaterThanOrEqual(2);
  }
});
