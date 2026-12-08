// 회귀(아크 그리드 코어 단계, 백엔드 12-08 경로 노트): 추천 순서와 목표 경로에 코어 단계가 들어온다. 그 단계는 change가
// null이고 changes가 []이며, 증가는 새 젬 결과의 기대값(deltaKind EXPECTED)이다. 이전에는 시뮬레이터 경로가 null change를
// 읽다 멈춰 두 화면이 모두 깨졌다. 이제 그 단계는 '아크 그리드'로 읽히고, 어느 젬으로 바꾸는지와 증가가 기대값이라는 말을
// 단다. 그 단계부터 뒤의 값과 합계는 '기대값 포함'이고, 단계 상세 카드도 줄과 같이 표시한다. 시뮬레이터 링크는 그 단계를
// 기대값이라 넣지 않고 연다(api #1436: 뒤 단계 전투력은 교체 없이 잰 값 × 코어 기대 배수).
// 목: '코어단계'(딜러 효율 순서 · 목표, 2단계가 코어), '코어단계점수'(딜러 점수 효율, 2단계부터 전투력 멈춤, 코어가 2단계),
// '코어단계서폿'(서포터 점수 효율, 코어가 2단계). 360 · 1440 넘침 없음.
import { test, expect, characterPath, specUpListPath, expectNoHorizontalOverflow } from "../support/fixtures.mjs";

const NOTE = "아크 그리드 코어 단계의 증가는 새 젬 결과의 기대값이에요(시뮬레이터로 잰 값이 아니에요). 그 단계부터 뒤의 값과 합계에는 기대값이 들어 있어요.";
const SWAP = "2번 젬을 희귀 안정 젬으로 바꿀 때";
const CORE_LEFT_OUT = "아크 그리드 코어 젬 교체 1개는 기대값이라 시뮬레이터에 넣지 않고 열어요.";
const rule = (page) => page.getByRole("group", { name: "추천 순서 고르는 기준" });
const answer = (page) => page.getByRole("region", { name: "추천 순서", exact: true });
const pathTable = (page) => page.getByRole("table", { name: /^추천 순서, / });
const rows = (page) => pathTable(page).locator("tbody tr:not([data-collapsed])");
const gain = (page, i) => rows(page).nth(i).locator('[data-cell="gain"]');
const goalOf = (page) => page.getByRole("region", { name: "목표 전투력" });
const goalSteps = (page) => goalOf(page).getByRole("list", { name: "효율 순으로 고른 경로" }).getByRole("listitem");
const card = (page) => page.getByRole("dialog");
/** Opens a step's detail card from its target, reads it, and closes it. */
async function readCard(page, target, check) {
  await target.getByRole("button").first().click();
  await expect(card(page)).toBeVisible();
  await expect(card(page)).not.toContainText("상세를 불러오는 중");
  await check(card(page));
  await page.keyboard.press("Escape");
  await expect(card(page)).toBeHidden();
}
async function findGoal(page) {
  await page.goto(specUpListPath("코어단계"));
  const goal = goalOf(page);
  await goal.getByRole("textbox", { name: "목표 전투력" }).fill("12530");
  await goal.getByRole("button", { name: "경로 찾기" }).click();
  await expect(goal.getByText(/3단계면 전투력/)).toBeVisible();
  // The held room may fold the answer; the user's tap shows every step.
  const all = goal.getByRole("button", { name: "단계 모두 보기" });
  if (await all.count()) await all.click();
  await expect(goalSteps(page)).toHaveCount(3);
  return goal;
}

for (const width of [360, 1440]) {
  test(`@A37 ${width} 효율 순서의 코어 단계는 아크 그리드 · 젬 교체 · 기대 증가, 뒤 값은 기대값 포함 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(characterPath("코어단계", "specup"));
    await expect(pathTable(page)).toHaveAccessibleName("추천 순서, 효율 우선 기준");
    await expect(rows(page)).toHaveCount(3);
    const core = rows(page).nth(1);
    await expect(core.locator('[data-cell="kind"]')).toHaveText("아크 그리드");
    await expect(core.getByRole("rowheader")).toContainText(SWAP);
    await expect(gain(page, 1)).toContainText("기대 +154.45");
    await expect(gain(page, 1)).toContainText("→ 12,524.12 (기대값 포함)");
    // Before the core step nothing is expected; after it the value includes it.
    await expect(gain(page, 0)).not.toContainText("기대");
    await expect(gain(page, 2)).toContainText("→ 12,548.49 (기대값 포함)");
    await expect(gain(page, 2)).not.toContainText("기대 +");
    await expect(answer(page).getByText(/3단계를 차례로 올리면 전투력 12,345\.67 → 12,548\.49\(\+202\.82\) 기대값 포함/)).toBeVisible();
    await expect(answer(page).getByText(NOTE, { exact: true })).toBeVisible();
    // The simulator link opens the other two steps and says the core swap is left out as an expected value.
    await expect(answer(page).getByRole("link", { name: "이 순서를 시뮬레이터에서 열기" })).toBeVisible();
    await expect(answer(page)).toContainText(CORE_LEFT_OUT);
    await expect(answer(page)).not.toContainText("아직 바꿀 수 없어");
    await expect(pathTable(page)).not.toContainText("NaN");
    await expectNoHorizontalOverflow(page);
  });

  test(`@A37 ${width} 목표 경로의 코어 단계는 젬 교체와 기대값을 말하고, 최종 전투력은 기대값 포함 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const goal = await findGoal(page);
    await expect(goal.getByText(/3단계면 전투력 12,548\.49 기대값 포함 \(목표 12,530\.00\)/)).toBeVisible();
    await expect(goalSteps(page).nth(1)).toContainText("아크 그리드");
    await expect(goalSteps(page).nth(1)).toContainText(`${SWAP} · 전투력 증가는 기대값`);
    await expect(goalSteps(page).nth(0)).not.toContainText("기대값");
    await expect(goal.getByText(NOTE, { exact: true })).toBeVisible();
    await expect(goal.getByRole("link", { name: "이 경로를 시뮬레이터에서 열기" })).toBeVisible();
    await expect(goal).toContainText(CORE_LEFT_OUT);
    await expect(goal).not.toContainText("아직 바꿀 수 없어");
    await expectNoHorizontalOverflow(page);
  });

  test(`@A37 ${width} 효율 순서의 단계 상세 카드: 코어 단계는 기대 증가, 그 뒤 단계는 기대값 포함 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(characterPath("코어단계", "specup"));
    await expect(rows(page)).toHaveCount(3);
    const target = (i) => rows(page).nth(i).locator('[data-cell="target"]');
    // Before the core step: nothing expected.
    await readCard(page, target(0), async (c) => {
      await expect(c).toContainText("전투력");
      await expect(c).not.toContainText("기대값 포함");
      await expect(c).not.toContainText("기대 +");
    });
    // The core step: its gain is expected and its after includes it, as its row says.
    await readCard(page, target(1), async (c) => {
      await expect(c).toContainText("12,369.67 → 12,524.12 (기대값 포함)");
      await expect(c).toContainText("기대 +154.45");
    });
    // A later step: measured gain, its before and after include the expected value.
    await readCard(page, target(2), async (c) => {
      await expect(c).toContainText("12,524.12 → 12,548.49 (기대값 포함)");
      await expect(c).toContainText("+24.37");
      await expect(c).not.toContainText("기대 +");
    });
    await expectNoHorizontalOverflow(page);
  });

  test(`@A37 ${width} 목표 경로의 단계 상세 카드: 코어 단계는 기대 증가, 그 뒤 단계는 기대값 포함 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await findGoal(page);
    await readCard(page, goalSteps(page).nth(0), async (c) => {
      await expect(c).not.toContainText("기대값 포함");
      await expect(c).not.toContainText("기대 +");
    });
    await readCard(page, goalSteps(page).nth(1), async (c) => {
      await expect(c).toContainText("12,369.67 → 12,524.12 (기대값 포함)");
      await expect(c).toContainText("기대 +154.45");
    });
    await readCard(page, goalSteps(page).nth(2), async (c) => {
      await expect(c).toContainText("12,524.12 → 12,548.49 (기대값 포함)");
      await expect(c).not.toContainText("기대 +");
    });
    await expectNoHorizontalOverflow(page);
  });

  test(`@A37 ${width} 딜러 점수 효율: 전투력이 멈춘 뒤의 코어 단계는 점수만 기대값 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(characterPath("코어단계점수", "specup"));
    await rule(page).getByRole("button", { name: "점수 효율" }).click();
    await expect(pathTable(page)).toHaveAccessibleName("추천 순서, 크라켄 점수 기준");
    await expect(rows(page)).toHaveCount(3);
    await expect(rows(page).nth(1).locator('[data-cell="kind"]')).toHaveText("아크 그리드");
    await expect(gain(page, 1)).toContainText("기대 +3.21");
    await expect(gain(page, 1)).toContainText("→ 1,010.71 (기대값 포함)");
    await expect(gain(page, 2)).toContainText("→ 1,018.21 (기대값 포함)");
    // '—' (no combat power) never carries the expected word.
    await expect(answer(page)).not.toContainText("기대 —");
    await expect(answer(page).getByText(/2단계부터는 전투력을 계산하지 않았어요/)).toBeVisible();
    await expect(answer(page).getByText(NOTE, { exact: true })).toBeVisible();
    await expect(answer(page).getByText(/크라켄 점수 1,000\.00 → 1,018\.21\(\+18\.21\) 기대값 포함/)).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });

  test(`@A37 ${width} 서포터 점수 효율: 코어 단계는 점수 기대 증가, 전투력과 시뮬레이터 링크 없음 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(characterPath("코어단계서폿", "specup"));
    await expect(pathTable(page)).toHaveAccessibleName("추천 순서, 서포터 점수 기준");
    await expect(rows(page).nth(1).locator('[data-cell="kind"]')).toHaveText("아크 그리드");
    await expect(rows(page).nth(1).getByRole("rowheader")).toContainText(SWAP);
    await expect(gain(page, 1)).toContainText("기대 +5.50");
    await expect(gain(page, 1)).toContainText("→ 5,345.31 (기대값 포함)");
    await expect(gain(page, 0)).not.toContainText("기대");
    await expect(answer(page).getByText(NOTE, { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "이 순서를 시뮬레이터에서 열기" })).toHaveCount(0);
    await expect(pathTable(page)).not.toContainText("NaN");
    await expectNoHorizontalOverflow(page);
  });
}
