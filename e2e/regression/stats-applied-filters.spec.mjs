// 회귀(QA P2-1, api #1343): 칭호 · 휘장 통계는 답의 appliedFilters로 이 표에 쓴 필터를 말한다. 쓰지 않은 필터는 조건 막대에서
// 자리 그대로 흐리게 꺼지고(누를 수 없음), 안내 문장이 그 필터를 이 표에 쓰지 않는다고 말하며, 집계 줄은 쓴 조건만 말한다
// (칭호에 '아이템 레벨 1,640 이상'이 나오던 잘못). 필드가 없는 예전 api(목의 카마인)는 서버와 기간만 쓴 것으로 읽는다.
// 탭을 오가며 필터가 꺼지고 켜져도 막대와 그 아래는 움직이지 않는다(320 · 1440).
import { test, expect, gotoReady } from "../support/fixtures.mjs";
import { shiftsDuring, watchShifts } from "../support/shifts.mjs";

const UNUSED = "역할·아이템 레벨·전투력·대표 캐릭터 조건은 이 표에 쓰지 않아요.";
const bar = (page) => page.getByRole("form", { name: "통계 조건" });
const controls = (page) => ({
  server: bar(page).getByRole("combobox", { name: "서버" }),
  days: bar(page).getByRole("radiogroup", { name: "기간" }).getByRole("radio", { name: "7일" }),
  role: bar(page).getByRole("radiogroup", { name: "역할" }).getByRole("radio", { name: "딜러" }),
  level: bar(page).getByRole("combobox", { name: "레벨" }),
  power: bar(page).getByRole("textbox", { name: "전투력 최소" }),
  representative: bar(page).getByRole("checkbox", { name: "원정대 대표 캐릭터만" }),
});
const note = (page) => page.getByRole("region", { name: "집계 기준 안내" });
/** The note's count line as shown (its unseen twin, which holds the line's room, is another element). */
const countLine = (page, count) => note(page).getByText(new RegExp(`^집계 대상 ${count}`));
/** A level named as a condition (the unused sentence names the filter itself, "아이템 레벨 조건은 …"). */
const LEVEL = /아이템 레벨 [\d,]+ 이상/;

/** Server and window on; role, level, power and 대표 off (what 칭호 and an older 휘장 use). */
async function expectServerAndDaysOnly(page) {
  const c = controls(page);
  await expect(c.server).toBeEnabled();
  await expect(c.days).toBeEnabled();
  for (const name of ["role", "level", "power", "representative"]) await expect(c[name], `${name} 꺼짐`).toBeDisabled();
}

async function expectAllOn(page) {
  const c = controls(page);
  for (const name of Object.keys(c)) await expect(c[name], `${name} 켜짐`).toBeEnabled();
}

for (const [label, server] of [
  ["appliedFilters가 있는 답", null],
  ["appliedFilters가 없는 예전 답", "카마인"],
])
  test(`칭호(${label}): 역할 · 레벨 · 전투력 · 대표는 꺼지고 그렇다고 말하며, 집계 줄에 레벨이 없음 @regression`, async ({ page }) => {
    const where = server ? `&server=${encodeURIComponent(server)}` : "";
    await gotoReady(page, `/stats?tab=titles&role=DEALER&itemLevelMin=1680${where}`);
    await expect(page.getByRole("tab", { name: "칭호", selected: true })).toBeVisible();
    await expect(page.getByRole("table", { name: "칭호 장착 원정대 비율" })).toBeVisible();
    await expectServerAndDaysOnly(page);
    // The values stay for the other tabs: 딜러 is still the pick, only not pressable here.
    await expect(controls(page).role).toBeChecked();
    const notice = page.getByText(/중 그 칭호를 장착한 캐릭터가 있는 원정대의 비율이에요/);
    await expect(notice).toContainText(UNUSED);
    await expect(notice).toContainText("최근 30일 안에 LOAKraken이 확인한 원정대");
    // The api echoes its default level (1,640) and never applies it to rosters: no level anywhere in the counts.
    await expect(notice).not.toContainText(LEVEL);
    const line = countLine(page, "1,240개 원정대");
    await expect(line).toContainText("최근 30일 안에 확인");
    await expect(line).not.toContainText(LEVEL);
    await expect(line).not.toContainText("딜러");
  });

// A dimmed control says why even when nothing is picked (web-design-guidelines review): the sentence is there whenever
// the table leaves a filter out.
test("칭호: 조건을 따로 고르지 않아도 꺼진 필터는 이 표에 쓰지 않는다고 말함 @regression", async ({ page }) => {
  await gotoReady(page, "/stats?tab=titles");
  await expect(page.getByRole("table", { name: "칭호 장착 원정대 비율" })).toBeVisible();
  await expectServerAndDaysOnly(page);
  await expect(page.getByText(/중 그 칭호를 장착한 캐릭터가 있는 원정대의 비율이에요/)).toContainText(UNUSED);
});

test("휘장(appliedFilters가 없는 예전 답): 조건을 고르지 않아도 꺼진 필터는 쓰지 않는다고 말함 @regression", async ({ page }) => {
  await gotoReady(page, `/stats?tab=emblems&server=${encodeURIComponent("카마인")}`);
  await expect(page.getByText("확인한 캐릭터 1,200명 · 휘장 없음 240명", { exact: true })).toBeVisible();
  await expectServerAndDaysOnly(page);
  await expect(page.getByText(UNUSED)).toBeVisible();
});

test("휘장(api #1343): 모든 필터가 켜져 있고, 서포터를 고르면 서포터만 세며 집계 줄이 그 조건을 말함 @regression", async ({ page }) => {
  await gotoReady(page, "/stats?tab=emblems&role=SUPPORT&itemLevelMin=1680");
  await expect(page.getByRole("tab", { name: "휘장", selected: true })).toBeVisible();
  await expect(page.getByText("확인한 캐릭터 300명 · 휘장 없음 60명", { exact: true })).toBeVisible();
  await expectAllOn(page);
  const line = countLine(page, "300명");
  await expect(line).toContainText("아이템 레벨 1,680 이상");
  await expect(line).toContainText("서포터");
  // Every filter used: the sentence keeps its room, unseen (there, one line high, visibility hidden; a toBeHidden alone
  // would also pass with the span gone and its room lost).
  const sentence = page.getByText(UNUSED);
  await expect(sentence).toHaveCount(1);
  await expect(sentence).toHaveCSS("visibility", "hidden");
  expect((await sentence.boundingBox())?.height ?? 0, "the unseen sentence keeps its room").toBeGreaterThan(0);
});

test("휘장(appliedFilters가 없는 예전 답): 서버와 기간만 켜지고, 고른 역할은 쓰지 않는다고 말하며 집계 줄에 없음 @regression", async ({ page }) => {
  await gotoReady(page, `/stats?tab=emblems&role=SUPPORT&server=${encodeURIComponent("카마인")}`);
  await expect(page.getByText("확인한 캐릭터 1,200명 · 휘장 없음 240명", { exact: true })).toBeVisible();
  await expectServerAndDaysOnly(page);
  await expect(page.getByText(UNUSED)).toBeVisible();
  const line = countLine(page, "1,200명");
  await expect(line).toContainText("카마인");
  await expect(line).not.toContainText("서포터");
  // The older api echoes 1,640 without applying it.
  await expect(line).not.toContainText(LEVEL);
});

// Off and on again by tab (직업 순위 → 칭호 → 휘장 → 직업 순위): only the controls' face changes. The bar and every field
// keep their box, to the hundredth of a pixel; nothing on the page moves after the press (the tab's own content is
// replaced on the press itself, which the other stats specs hold).
for (const width of [320, 1440])
  test(`${width}: 탭을 오가며 필터가 꺼지고 켜져도 조건 막대는 그대로, 흔들림 0 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await gotoReady(page, "/stats?role=DEALER");
    const tabs = page.getByRole("tablist", { name: "통계 보기" });
    const boxes = () =>
      bar(page).evaluate((form) =>
        [form, ...form.querySelectorAll("[data-field], label")].map((el) => {
          const r = el.getBoundingClientRect();
          return [Math.round(r.x * 100) / 100, Math.round(r.y * 100) / 100, Math.round(r.width * 100) / 100, Math.round(r.height * 100) / 100];
        }),
      );
    const first = await boxes();
    await expectAllOn(page);
    for (const [name, check] of [
      ["칭호", expectServerAndDaysOnly],
      ["휘장", expectAllOn],
      ["직업 순위", expectAllOn],
    ]) {
      const moved = await shiftsDuring(page, async () => {
        await tabs.getByRole("tab", { name }).click();
        await expect(tabs.getByRole("tab", { name, selected: true })).toBeVisible();
        await check(page);
      });
      expect(moved.quiet, `${name} 탭으로 옮긴 뒤 흔들림 (${moved.moved})`).toBe(0);
      expect(await boxes(), `${name} 탭에서 조건 막대 자리`).toEqual(first);
    }
  });
