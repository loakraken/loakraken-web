// 회귀: 스펙업 목표 전투력 · 추천 순서는 사이트 공통 색 값을 쓴다. 도구 페이지에만 있는 값(--hairline · --slate · --ink)을 써서
// 캐릭터 화면에서는 값이 없어, 목표 전투력 입력에 테두리가 없고(경계가 안 보임) 흐린 글자가 진한 글자로 보였다.
// 밝은 · 어두운 화면 모두.
import { test, expect, characterPath, gotoReady } from "../support/fixtures.mjs";

/** The computed colour a token resolves to on this page (a probe element takes it as its colour). */
const token = (page, name) =>
  page.evaluate((name) => {
    const probe = document.createElement("span");
    probe.style.color = `var(${name})`;
    document.body.append(probe);
    const value = getComputedStyle(probe).color;
    probe.remove();
    return value;
  }, name);

for (const scheme of ["light", "dark"])
  test(`스펙업 ${scheme}: 목표 전투력 입력에 테두리, 안내 줄은 흐린 글자(사이트 공통 색) @regression`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 1280, height: 900 });
    await gotoReady(page, characterPath("상세", "specup"));
    const goal = page.getByRole("textbox", { name: "목표 전투력" });
    await expect(goal).toBeVisible();
    const border = await token(page, "--border");
    const muted = await token(page, "--muted-foreground");
    const input = await goal.evaluate((el) => {
      const s = getComputedStyle(el);
      return { style: s.borderTopStyle, width: s.borderTopWidth, color: s.borderTopColor };
    });
    expect(input).toEqual({ style: "solid", width: "1px", color: border });
    // The path's lead line and the unpriced summary: the muted ink, not the inherited foreground.
    const lead = page.getByRole("region", { name: "추천 순서" }).locator("p").first();
    await expect(lead).toBeVisible();
    expect(await lead.evaluate((el) => getComputedStyle(el).color)).toBe(muted);
    const summary = page.locator("summary").filter({ hasText: "시세를 몰라" }).first();
    expect(await summary.evaluate((el) => getComputedStyle(el).color)).toBe(muted);
  });
