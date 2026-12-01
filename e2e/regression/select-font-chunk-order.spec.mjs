// 선택 상자 글꼴은 CSS 묶음 순서와 상관없이 같다(#2113, #2135). 도구 페이지의 기본 규칙(`.page`의 font: inherit)과 모듈의
// 선택 상자 규칙이 같은 무게였을 때는 늦게 읽힌 쪽이 이겼고, 상관없는 import 하나가 묶음 순서를 바꾸면 랭킹 직업 이름이
// 12 → 14px(320에서 잘림), 시뮬레이터 일괄 숫자가 고정폭으로 바뀌었다. 지금은 기본 규칙이 늘 아래이고, 모듈이 그린 글꼴을
// 스스로 적는다. 여기서는 그 결과를 바로 본다: 폭 예산을 넘기 전에, 글꼴이 바뀐 자리에서 실패한다.
import { test, expect, gotoReady } from "../support/fixtures.mjs";

/** The select's font against its parent's: size, weight and digit style. */
const fontOf = (locator) =>
  locator.evaluate((s) => {
    const c = getComputedStyle(s);
    const p = getComputedStyle(s.parentElement);
    return { size: c.fontSize, weight: c.fontWeight, digits: c.fontVariantNumeric, parentSize: p.fontSize, parentWeight: p.fontWeight };
  });

test("랭킹 · 통계 조건의 선택 상자는 이름표 글꼴, 전체 인구의 서버 선택은 제 글꼴 @regression", async ({ page }) => {
  await gotoReady(page, "/rankings");
  const rankings = page.locator('form[aria-label="랭킹 조건"] [data-slot="select"]');
  await expect(rankings.first()).toBeVisible();
  for (const font of await Promise.all((await rankings.all()).map(fontOf))) {
    expect(font.size).toBe(font.parentSize);
    expect(font.weight).toBe(font.parentWeight);
  }

  await gotoReady(page, "/stats");
  const stats = page.locator('form[aria-label="통계 조건"] [data-slot="select"]');
  await expect(stats.first()).toBeVisible();
  for (const font of await Promise.all((await stats.all()).map(fontOf))) {
    expect(font.size).toBe(font.parentSize);
    expect(font.weight).toBe(font.parentWeight);
  }

  await gotoReady(page, "/stats?tab=population");
  await page.getByRole("radio", { name: "직업별" }).or(page.getByRole("tab", { name: "직업별" })).or(page.getByRole("button", { name: "직업별" })).first().click();
  const server = page.locator('[class*="_server"] [data-slot="select"]');
  await expect(server).toBeVisible();
  expect(await fontOf(server)).toMatchObject({ size: "14px", weight: "500" });
});

test("재련 계획의 작은 선택 상자는 고정폭 숫자, 시뮬레이터 일괄 선택은 비례 숫자 @regression", async ({ page }) => {
  await gotoReady(page, "/tools/refining");
  const mini = page.locator('[class*="_mini"] [data-slot="select"]');
  await expect(mini.first()).toBeVisible();
  expect((await fontOf(mini.first())).digits).toBe("tabular-nums");

  await gotoReady(page, "/tools/combat-power");
  await page.getByRole("textbox", { name: "캐릭터 이름" }).fill("아바타읽지못함");
  await page.getByRole("button", { name: "불러오기" }).click();
  const bulk = page.getByRole("combobox", { name: "보석 모두 같은 레벨로" });
  await expect(bulk).toBeVisible();
  const font = await fontOf(bulk);
  expect(font.digits).toBe("normal");
  expect(font.size).toBe(font.parentSize);
});
