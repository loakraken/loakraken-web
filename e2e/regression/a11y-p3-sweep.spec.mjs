// 회귀(접근성 점검 12-02, 프론트2 P3 아홉 가지, PM 총괄): 고친 것이 다시 깨지지 않게, 고친 화면에서 axe를 다시.
// ① 약관 화면의 첫 Tab은 '본문으로 건너뛰기'. ② /about 탭 판에 초점 테두리, 칸 그림(8개 중 6개)은 role img로 이름이 읽힘.
// ③ 통계 요약 카드 · 아크 패시브 포인트 · 내실 성향의 <dl>이 올바름(axe definition-list 0). ④ 맨 아래 상표 · 디스코드 줄이
// 이름 있는 영역 안. ⑤ 보석 시세: 제목 순서(h1 → h2), 영역 이름이 겹치지 않음. ⑥ 생활 도구 900 이하: 결과가 페이지 순서로도
// 먼저(키보드 순서 = 보이는 순서), 넓은 화면은 조건이 왼쪽 그대로. ⑦ 스킬 쿨타임은 '24초에서 19.2초로'로 읽힘.
// ⑧ 시세 ▲/▼는 '상승'/'하락'으로 읽힘(차액 · 품목 정보 · 보석 칸; market-change-unit도 같은 것을 봄).
import { createRequire } from "node:module";
import { test, expect, characterPath, gotoReady } from "../support/fixtures.mjs";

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
/** Text as a screen reader gets it: the element's text without aria-hidden parts. */
const spoken = (locator) =>
  locator.evaluate((el) => {
    const copy = el.cloneNode(true);
    for (const hidden of copy.querySelectorAll('[aria-hidden="true"]')) hidden.remove();
    return copy.textContent.replace(/\s+/g, " ").trim();
  });

for (const path of ["/contact", "/credits", "/privacy"])
  test(`① ${path}: 첫 Tab은 '본문으로 건너뛰기', 누르면 본문으로 @regression`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await gotoReady(page, path);
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "본문으로 건너뛰기" });
    await expect(skip).toBeFocused();
    await expect(skip).toBeInViewport();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#legal-main$/);
  });

test("② /about: 탭 판에 초점 테두리, 칸 그림은 이름 있는 그림(axe aria-prohibited-attr 0) @regression", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await gotoReady(page, "/about");
  const tab = page.getByRole("tab", { name: "종합" });
  await tab.focus();
  await page.keyboard.press("Tab");
  const ring = await page.evaluate(() => {
    const el = document.activeElement;
    const s = getComputedStyle(el);
    return { role: el.getAttribute("role"), style: s.outlineStyle, width: parseFloat(s.outlineWidth) };
  });
  expect(ring.role).toBe("tabpanel");
  expect(ring.style).toBe("solid");
  expect(ring.width).toBeGreaterThanOrEqual(2);
  await expect(page.getByRole("img", { name: "8개 영역 중 6개 확인 예시" })).toHaveCount(1);
  expect(await axe(page, ["aria-prohibited-attr"])).toEqual([]);
});

for (const path of ["/stats", characterPath("상세", "arkpassive"), characterPath("상세", "collectibles")])
  test(`③ ${path}: 설명 목록(<dl>)이 올바름(axe definition-list · dlitem 0) @regression`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await gotoReady(page, path);
    await expect(page.locator("dl").first()).toBeVisible();
    expect(await axe(page, ["definition-list", "dlitem"])).toEqual([]);
  });

for (const path of ["/", "/market", "/contact"])
  test(`④ ${path}: 맨 아래 상표 · 디스코드 줄이 이름 있는 영역 안 @regression`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await gotoReady(page, path);
    const region = page.getByRole("region", { name: "사이트 정보" });
    await expect(region).toContainText("Lost Ark는 Smilegate RPG의 상표입니다.");
    await expect(region.getByRole("link", { name: /디스코드/ })).toBeVisible();
    // axe region: nothing of the site's closing lines outside a landmark (their parts' class names hold these stems).
    expect((await axe(page, ["region"])).filter((hit) => /legal|notice|community|links/i.test(hit))).toEqual([]);
  });

test("⑤ /market/gems: 제목 순서와 영역 이름(axe heading-order · landmark-unique 0) @regression", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await gotoReady(page, "/market/gems");
  await expect(page.getByRole("heading", { level: 2, name: "최저가 추이" })).toBeVisible();
  expect(await axe(page, ["heading-order", "landmark-unique"])).toEqual([]);
});

for (const path of ["/tools/abidos-craft", "/tools/life-energy"]) {
  test(`⑥ 390 ${path}: 결과가 페이지 순서로도 먼저(키보드 = 보이는 순서) @regression`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await gotoReady(page, path);
    const order = await page.evaluate(() => {
      const [results, settings] = ["[class*='list']", "[class*='settings']"].map((s) => document.querySelector(`[class*='workspace'] > section${s}`));
      return {
        domFirst: !!(results.compareDocumentPosition(settings) & Node.DOCUMENT_POSITION_FOLLOWING),
        drawnFirst: results.getBoundingClientRect().top < settings.getBoundingClientRect().top,
      };
    });
    expect(order).toEqual({ domFirst: true, drawnFirst: true });
  });
  test(`⑥ 1280 ${path}: 넓은 화면은 조건이 왼쪽, 결과가 오른쪽(한 줄) 그대로 @regression`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await gotoReady(page, path);
    const place = await page.evaluate(() => {
      const [results, settings] = ["[class*='list']", "[class*='settings']"].map((s) => document.querySelector(`[class*='workspace'] > section${s}`).getBoundingClientRect());
      return { settingsLeft: settings.right <= results.left, sameTop: Math.round(settings.top) === Math.round(results.top) };
    });
    expect(place).toEqual({ settingsLeft: true, sameTop: true });
  });
}

test("⑦ 스킬 카드 쿨타임은 '24초에서 19.2초로'로 읽힘 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await gotoReady(page, characterPath("상세", "skills"));
  const gravity = page.locator("li").filter({ has: page.getByText("합성 중력", { exact: true }) }).first();
  const line = gravity.locator("p").filter({ hasText: "19.2초" }).first();
  await expect(line).toBeVisible();
  expect(await spoken(line)).toContain("24초에서 19.2초로");
});

test("⑧ /market/gems: 보석 칸의 전일 대비는 '상승' · '하락'으로 읽힘 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await gotoReady(page, "/market/gems");
  const down = page.getByRole("button", { name: "3레벨 작열의 보석 매물 보기" });
  await expect(down).toContainText(/▼/);
  expect(await spoken(down)).toMatch(/하락 [\d.]+%/);
  expect(await spoken(down)).not.toMatch(/[▲▼]/);
});
