// 스펙업 추천 순서 '점수 효율'(sort=KRAKEN) 서포터 단계 상세: 서포터의 단계에는 전투력이 없어(api가 null), 카드는 전투력
// '—' 대신 그 줄이 고른 기준인 서포터 점수 변화(전 → 후, +증가, 10만 골드당 점수)를 보인다(W-SO, PM 총괄 12-01). 값은
// 경로 줄에서 오므로 카드가 열리는 첫 그림부터 있고, 열린 뒤 아무것도 움직이지 않는다. 전투력이 있는 딜러의 점수 효율
// 단계는 지금처럼 전투력을 보인다. 목 '점수순서서폿': api의 서포터 경로 답(1단계 위대한 비상의 돌 +53.33 → 5,339.81,
// 10만G당 145.06), 단계 상세는 전투력 null.
import { test, expect, characterPath, expectNoHorizontalOverflow } from "../support/fixtures.mjs";
import { watchShifts, shiftMark, shiftsSince } from "../support/shifts.mjs";

const rule = (page) => page.getByRole("group", { name: "추천 순서 고르는 기준" });
const answer = (page) => page.getByRole("region", { name: "추천 순서", exact: true });
const row = (page, i) => answer(page).locator("tbody tr:not([data-collapsed])").nth(i);
const open = (page, i) => row(page, i).locator('[data-cell="target"]').getByRole("button").first().click();

for (const width of [320, 1280])
  test(`${width}: 서포터 점수 효율 단계 카드에 서포터 점수 변화, 전투력 '—' 없음 · 열린 뒤 흔들림 0 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await page.goto(characterPath("점수순서서폿", "specup"));
    await expect(answer(page).getByRole("table")).toHaveAccessibleName("추천 순서, 서포터 점수 기준");
    await open(page, 0);
    const card = page.getByRole("dialog");
    await expect(card).toBeVisible();
    await expect(card.getByText("서포터 점수", { exact: true })).toBeVisible();
    await expect(card.getByText("5,286.48 → 5,339.81", { exact: true })).toBeVisible();
    await expect(card.getByText("+53.33", { exact: true })).toBeVisible();
    await expect(card.getByText("10만 골드당 점수", { exact: true })).toBeVisible();
    await expect(card.getByText("145.06", { exact: true })).toBeVisible();
    // No combat-power block: the supporter's step has none.
    await expect(card.getByText("전투력", { exact: true })).toHaveCount(0);
    await expect(card).not.toContainText("오르는 전투력");
    // In the card from its first frame (the row's own figures): nothing moves once it is open.
    const mark = await shiftMark(page);
    await page.waitForTimeout(400);
    const shift = await shiftsSince(page, mark);
    expect(shift.all, `흔들림 (${shift.moved})`).toBe(0);
    if (width === 320) await expectNoHorizontalOverflow(page);
    await page.keyboard.press("Escape");
    await expect(card).toBeHidden();
  });

// The api rounds each score from its own unrounded value (Δ = round2(best − now), after = round2(best)), so after − Δ
// can be 0.01 off the step before's after (PM-프론트 #2172 P2). Here: start 100.25; step 1 +10.24 → 110.50 (110.50 − 10.24
// = 100.26); step 2 +5.13 → 115.62 (115.62 − 5.13 = 110.49). The card's 'before' is the api's own value: step 1 the
// path's start, step N the step N−1 row's after, exactly as shown.
test("반올림: 단계 카드의 '전'은 앞 줄의 '후'(1단계는 경로 시작 점수) 그대로, 뺄셈하지 않음 @regression", async ({ page }) => {
  await page.route("**/api/characters/spec-up/path?**", async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    const d = body?.envelope?.data ?? body?.data;
    if (d?.sort === "KRAKEN" && d.steps?.length >= 2) {
      d.krakenScore = 100.25;
      Object.assign(d.steps[0], { deltaKrakenScore: 10.24, krakenScoreAfter: 110.5 });
      Object.assign(d.steps[1], { deltaKrakenScore: 5.13, krakenScoreAfter: 115.62 });
    }
    await route.fulfill({ response, json: body });
  });
  await page.goto(characterPath("점수순서서폿", "specup"));
  await expect(answer(page).getByRole("table")).toHaveAccessibleName("추천 순서, 서포터 점수 기준");
  await expect(answer(page)).toContainText("서포터 점수 100.25 →");
  const shownAfter = async (i) => ((await row(page, i).locator('[data-cell="gain"] small').innerText()).match(/[\d,.]+/) ?? [""])[0];
  const cases = [
    { i: 0, before: "100.25", after: "110.50", gain: "+10.24" },
    { i: 1, before: await shownAfter(0), after: "115.62", gain: "+5.13" },
  ];
  expect(cases[1].before, "1단계 줄이 보인 '후'").toBe("110.50");
  for (const { i, before, after, gain } of cases) {
    await open(page, i);
    const card = page.getByRole("dialog");
    await expect(card).toBeVisible();
    await expect(card.getByText(`${before} → ${after}`, { exact: true })).toBeVisible();
    await expect(card.getByText(gain, { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(card).toBeHidden();
  }
});

test("전투력이 있는 딜러의 점수 효율 단계 카드는 전투력을 그대로 보인다 @regression", async ({ page }) => {
  await page.goto(characterPath("점수순서딜러", "specup"));
  await expect(rule(page).getByRole("button", { name: "점수 효율" })).toBeVisible();
  const asked = page.waitForResponse((r) => r.url().includes("/api/characters/spec-up/path?") && new URL(r.url()).searchParams.get("sort") === "KRAKEN");
  await rule(page).getByRole("button", { name: "점수 효율" }).click();
  await asked;
  await expect(answer(page).getByRole("table")).toHaveAccessibleName("추천 순서, 크라켄 점수 기준");
  await open(page, 0);
  const card = page.getByRole("dialog");
  await expect(card).toBeVisible();
  await expect(card.getByText("전투력", { exact: true })).toBeVisible();
  await expect(card.getByText("크라켄 점수", { exact: true })).toHaveCount(0);
});
