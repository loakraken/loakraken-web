// 스킬별 치명타 적중률 report (PM 총괄 11-30, K20 12-02): the rows the crit-speed api sends, one row a skill — 보석 반영
// 쿨타임, the rate it lands at, its crit damage, and how they are made — sortable by each number column (a card a skill
// below 640px with one sort select). Behind CRIT_SPEED_SKILLS (on here, off on production until 계산 검증 passes the rows).
// Mock rows (synthetic numbers, the api's shape; observed 25.71 %): 급소 찌르기 back attack + tripod + node past the
// cap (12.5 s), 회전 베기 a tripod counted on a condition (api #1189) and two conditional rows left out, one long (6 s),
// 돌진 nothing added (no cooldown: '—'), and a long-named head-attack skill capped at 80 (뭉툭한 가시, 216 s).
import { test, expect, expectNoHorizontalOverflow } from "../support/fixtures.mjs";

const table = (page) => page.getByRole("table", { name: "스킬별 치명타 적중률" });
// The skill rows (a row holds its own list of conditions).
const cards = (page) => table(page).locator("tbody > tr");
const card = (page, name) => cards(page).filter({ hasText: name });
const cell = (row, name) => row.locator(`[data-cell="${name}"]`);
// The name cells in screen order: checked with a retrying toHaveText([...]), never one read right after a click.
const names = (page) => cards(page).locator('[data-cell="name"] strong');
const LONG = "아주 긴 이름의 각성기 스킬 이름이 한 줄을 넘는다";

async function calculate(page, name) {
  await page.goto("/tools/crit-speed");
  await page.getByRole("textbox", { name: "캐릭터 이름" }).fill(name);
  await page.getByRole("button", { name: "계산하기" }).click();
  await expect(page.getByText(/규칙 crit-speed-v\d+/)).toBeVisible();
}

for (const width of [320, 1280])
  test(`${width}: 스킬마다 쿨타임 · 적용 치명타 적중률 · 치명타 피해와 더한 항목, 상한, 넣지 않은 조건부 트라이포드 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await calculate(page, "상세");
    await expect(page.getByRole("region", { name: "스킬별 치명타 적중률" })).toBeVisible();
    await expect(cards(page)).toHaveCount(4);
    // The api order (name order) until a sort is chosen.
    await expect(names(page)).toHaveText(["급소 찌르기", "회전 베기", "돌진", LONG]);
    // Back attack + tripod + node: 105.71 % capped at 100 %, each part named; 12.5 s.
    const first = card(page, "급소 찌르기");
    await expect(first).toContainText("백 어택");
    await expect(cell(first, "cooldown")).toHaveText("12.5초");
    await expect(cell(first, "rate")).toHaveText("100%");
    await expect(first).toContainText("기본 25.71% · 백 어택 +10% · 트라이포드 +40%(급소 공략) · 노드 +30%(적룡필살)");
    await expect(first).toContainText("합계 105.71%에서 상한 100%");
    // Its crit damage (api #1216): base 200 % + a counted tripod + its own node / core line, each named.
    await expect(cell(first, "damage")).toHaveText("242%");
    await expect(first).toContainText("치명타 피해 기본 200% · 트라이포드 +30%(치명적인 일격) · 노드·코어 +12%(분노의 망치)");
    // Each condition in its own words (PM 총괄 11-30, api #1189): the tripod counted on a condition says it, the rows
    // left out show their official sentence; no fixed label for them all.
    const second = card(page, "회전 베기");
    await expect(cell(second, "rate")).toHaveText("37.71%");
    await expect(cell(second, "cooldown")).toHaveText("6초");
    const conds = second.getByRole("list", { name: "회전 베기 조건" }).getByRole("listitem");
    await expect(conds).toHaveText([
      "넣음 약점 포착: 퍼펙트 존 성공 시",
      "넣지 않음 적이 무력화 상태일 때 치명타 적중률이 20.0% 증가한다.",
      "넣지 않음 폭발 공격의 치명타 적중률이 80.0% 증가하며, 폭발이 적중한 적에게 3초 동안 받는 피해 증가 효과를 부여한다.",
      // Crit damage rows (api #1216): counted on a condition (added, says so), and a chance-based one left out (PM 총괄 12-01).
      "넣음 약점 포착 치명타 피해 +50%: 퍼펙트 존 성공 시",
      "넣지 않음 20% 확률로 치명타 피해가 504.0% 증가한다. (확률로 터지는 효과)",
    ]);
    // The left-out 504 % is not in the number: 200 + 50.
    await expect(cell(second, "damage")).toHaveText("250%");
    await expect(second).toContainText("치명타 피해 기본 200% · 트라이포드 +50%(약점 포착)");
    await expect(second).not.toContainText("백 어택");
    // Wrapped, never cut: every condition line fits its own box (no ellipsis, nothing scrolled away).
    const cut = await conds.evaluateAll((lis) =>
      lis.filter((li) => li.scrollWidth > li.clientWidth + 1 || getComputedStyle(li).textOverflow === "ellipsis").length,
    );
    expect(cut, "조건 줄은 말줄임 없이 줄바꿈").toBe(0);
    // Nothing added: the observed rate alone, no condition list, and no cooldown sent ('—').
    const third = card(page, "돌진");
    await expect(cell(third, "rate")).toHaveText("25.71%");
    await expect(cell(third, "cooldown")).toHaveText("—");
    await expect(third).toContainText("기본 25.71%");
    await expect(third).not.toContainText("상한");
    await expect(third.getByRole("list", { name: "돌진 조건" })).toHaveCount(0);
    await expect(cell(third, "damage")).toHaveText("200%");
    // A group's crit damage no source places on a skill: once under the table, with why, on no row.
    await expect(page.getByRole("region", { name: "스킬별 치명타 적중률과 치명타 피해" })).toBeVisible();
    await expect(page.getByRole("list", { name: "어느 스킬에 해당하는지 확인하지 못한 치명타 피해" }).getByRole("listitem")).toHaveText([
      "넣지 않음 신속 포격 치명타 피해 +8%: 포격 스킬에 어느 스킬이 해당하는지 공식 자료로 확인하지 못해 넣지 않았어요.",
    ]);
    await expect(cards(page).filter({ hasText: "신속 포격" })).toHaveCount(0);
    // A cap other than 100 (뭉툭한 가시's 80), on a long name that wraps inside its row.
    const long = card(page, LONG);
    await expect(long).toContainText("헤드 어택");
    await expect(cell(long, "rate")).toHaveText("80%");
    await expect(cell(long, "cooldown")).toHaveText("216초");
    await expect(long).toContainText("합계 85.71%에서 상한 80%");
    const fits = await long.evaluate((tr) => {
      const r = tr.getBoundingClientRect();
      return [...tr.querySelectorAll("strong, b")].every((el) => el.getBoundingClientRect().right <= r.right + 1);
    });
    expect(fits, "긴 이름도 줄 안에서 줄바꿈, 값은 줄 안").toBe(true);
    if (width === 320) await expectNoHorizontalOverflow(page);
  });

// K20: each number column sorts (header buttons with aria-sort at 1280). The first press puts the useful end first
// (short cooldown, high rate / damage), the second flips, the third returns to the api order; a skill without the number
// goes last either way; ties keep the api order; the column widths stay as they were.
test("1280: 머리 단추로 쿨타임 · 치명타 적중률 · 치명타 피해 정렬(aria-sort), 값이 없으면 끝, 세 번째는 기본 순서 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await calculate(page, "상세");
  const head = (name) => table(page).getByRole("columnheader", { name });
  const widths = () => table(page).locator("thead th").evaluateAll((ths) => ths.map((th) => Math.round(th.getBoundingClientRect().width)));
  const before = await widths();
  // Cooldown: short first, 돌진 (none) last; then long first, 돌진 still last; then the api order.
  await head("보석 반영 쿨타임").getByRole("button").click();
  await expect(head("보석 반영 쿨타임")).toHaveAttribute("aria-sort", "ascending");
  await expect(names(page)).toHaveText(["회전 베기", "급소 찌르기", LONG, "돌진"]);
  await head("보석 반영 쿨타임").getByRole("button").click();
  await expect(head("보석 반영 쿨타임")).toHaveAttribute("aria-sort", "descending");
  await expect(names(page)).toHaveText([LONG, "급소 찌르기", "회전 베기", "돌진"]);
  await head("보석 반영 쿨타임").getByRole("button").click();
  await expect(head("보석 반영 쿨타임")).not.toHaveAttribute("aria-sort", /.+/);
  await expect(names(page)).toHaveText(["급소 찌르기", "회전 베기", "돌진", LONG]);
  // Rate: high first (100, 80, 37.71, 25.71); only the sorted header carries aria-sort.
  await head("치명타 적중률").getByRole("button").click();
  await expect(head("치명타 적중률")).toHaveAttribute("aria-sort", "descending");
  await expect(head("보석 반영 쿨타임")).not.toHaveAttribute("aria-sort", /.+/);
  await expect(names(page)).toHaveText(["급소 찌르기", LONG, "회전 베기", "돌진"]);
  // Damage: high first (250, 242, 200, 200: the tie keeps the api order, 돌진 before the long one).
  await head("치명타 피해").getByRole("button").click();
  await expect(head("치명타 피해")).toHaveAttribute("aria-sort", "descending");
  await expect(names(page)).toHaveText(["회전 베기", "급소 찌르기", "돌진", LONG]);
  expect(await widths(), "정렬해도 칸 너비 그대로").toEqual(before);
});

test("320: 정렬은 한 select로(카드), 같은 규칙 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await calculate(page, "상세");
  const select = page.getByRole("combobox", { name: "정렬" });
  await expect(select).toBeVisible();
  const choose = async (label) => {
    await select.click();
    await page.getByRole("option", { name: label, exact: true }).click();
    // 정규식 특수 문자는 백슬래시까지 모두 이스케이프한다(괄호만 막으면 CodeQL 'Incomplete string escaping').
    await expect(select).toHaveText(new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  };
  await choose("쿨타임 짧은 순");
  await expect(names(page)).toHaveText(["회전 베기", "급소 찌르기", LONG, "돌진"]);
  await choose("치명타 적중률 낮은 순");
  await expect(names(page)).toHaveText(["돌진", "회전 베기", LONG, "급소 찌르기"]);
  await choose("기본 순서(이름순)");
  await expect(names(page)).toHaveText(["급소 찌르기", "회전 베기", "돌진", LONG]);
  await expectNoHorizontalOverflow(page);
});

// Each row is built on the crit stat: when the api could not read it, no rows, one plain line instead (codex P2 on #2077).
test("치명 스탯을 읽지 못하면 스킬별 줄 대신 한 줄로 알린다 @regression", async ({ page }) => {
  await calculate(page, "치명못읽음");
  await expect(page.getByRole("region", { name: "치명타 적중률", exact: true })).toContainText("치명 스탯을 읽지 못해 치명타 적중률을 계산하지 않았어요.");
  const region = page.getByRole("region", { name: "스킬별 치명타 적중률" });
  await expect(region).toContainText("치명 스탯을 읽지 못해 스킬별 치명타 적중률도 보여 드리지 않아요.");
  await expect(table(page)).toHaveCount(0);
  await expect(page.getByText("급소 찌르기")).toHaveCount(0);
});

// 계산 검증 12-01: an assumed crit-damage toggle that is on (crit total 220 %) is in no skill's number; each skill's
// '기본' is its own damageBase (200 %), so the parts still sum to the skill's value, and the api's sentence says once
// what was left out. The api owns every part: the web never takes '기본' from the crit total.
test("치명타 피해 가정을 켜도 스킬별 값 · '기본'은 그대로, 넣지 않은 가정은 한 번 알린다 @regression", async ({ page }) => {
  await calculate(page, "치명피해가정켬");
  await expect(cell(card(page, "급소 찌르기"), "damage")).toHaveText("242%");
  await expect(card(page, "급소 찌르기")).toContainText("치명타 피해 기본 200% · 트라이포드 +30%(치명적인 일격) · 노드·코어 +12%(분노의 망치)");
  await expect(cell(card(page, "돌진"), "damage")).toHaveText("200%");
  await expect(page.getByRole("region", { name: "스킬별 치명타 적중률과 치명타 피해" })).toContainText(
    "켠 가정(치명타 피해 가정) 치명타 피해 +20%는 스킬별 값에 넣지 않았어요.",
  );
  await expect(table(page)).not.toContainText("기본 220%");
});

// The user's own '…가정(…)' toggle (단련, 팔찌) is in every skill's damageBase (계산 검증 12-01 08:59): base and value
// rise together by the same amount, and no note.
test("내 장비 가정(단련 등)을 켜면 모든 스킬의 '기본'과 값이 같이 오르고, 알림은 없다 @regression", async ({ page }) => {
  await calculate(page, "치명피해단련켬");
  await expect(cell(card(page, "급소 찌르기"), "damage")).toHaveText("257%");
  await expect(card(page, "급소 찌르기")).toContainText("치명타 피해 기본 215% · 트라이포드 +30%(치명적인 일격) · 노드·코어 +12%(분노의 망치)");
  await expect(cell(card(page, "돌진"), "damage")).toHaveText("215%");
  await expect(page.getByText("스킬별 값에 넣지 않았어요")).toHaveCount(0);
});

test("스킬의 기본 치명타 피해(damageBase)를 보내지 않는 api면 '기본' 항목을 그리지 않는다 @regression", async ({ page }) => {
  await calculate(page, "치명피해기본없음");
  await expect(card(page, "급소 찌르기")).toContainText("치명타 피해 트라이포드 +30%(치명적인 일격) · 노드·코어 +12%(분노의 망치)");
  await expect(table(page)).not.toContainText("기본 200%");
  // No note when nothing is left out.
  await expect(page.getByText("스킬별 값에 넣지 않았어요")).toHaveCount(0);
});

// An api before #1216 sends `damage` without the tripod share: no crit damage column, heading as before. It is also an
// api before K20: no cooldown field, so no cooldown column (never a column of dashes, PM 총괄 12-02).
test("치명타 피해 · 쿨타임을 보내지 않는 api면 그 칸을 그리지 않는다 @regression", async ({ page }) => {
  await calculate(page, "치명피해구버전");
  await expect(cards(page)).toHaveCount(4);
  await expect(page.getByRole("region", { name: "스킬별 치명타 적중률", exact: true })).toBeVisible();
  await expect(table(page)).not.toContainText("치명타 피해");
  await expect(table(page).getByRole("columnheader", { name: "보석 반영 쿨타임" })).toHaveCount(0);
  await expect(table(page).locator('[data-cell="cooldown"]')).toHaveCount(0);
  await expect(page.getByRole("list", { name: "어느 스킬에 해당하는지 확인하지 못한 치명타 피해" })).toHaveCount(0);
});

// api #1277 always sends the key, null where it has no cooldown: when every row is null the column is not drawn either
// (shown only when some row has a value, PM 총괄 12-02), and no cooldown sort is offered.
for (const width of [320, 1280])
  test(`${width}: 쿨타임 값이 모두 null이면(키는 있음) 쿨타임 칸도 정렬도 없다 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await calculate(page, "쿨타임모두없음");
    await expect(cards(page)).toHaveCount(4);
    await expect(table(page).locator('[data-cell="cooldown"]')).toHaveCount(0);
    await expect(table(page).locator('[data-cell="rate"]')).toHaveCount(4);
    if (width === 1280) {
      await expect(table(page).getByRole("columnheader", { name: "보석 반영 쿨타임" })).toHaveCount(0);
      await expect(table(page).getByRole("columnheader", { name: "치명타 적중률" })).toBeVisible();
    } else {
      await page.getByRole("combobox", { name: "정렬" }).click();
      await expect(page.getByRole("option", { name: "치명타 적중률 높은 순", exact: true })).toBeVisible();
      await expect(page.getByRole("option", { name: /쿨타임/ })).toHaveCount(0);
    }
  });

test("스킬이 없으면 빈 목록 대신 한 줄로 알린다 @regression", async ({ page }) => {
  await calculate(page, "스킬없음");
  const region = page.getByRole("region", { name: "스킬별 치명타 적중률" });
  await expect(region).toContainText("레벨 2 이상인 스킬이 없어 스킬별로 보여 드릴 게 없어요.");
  await expect(table(page)).toHaveCount(0);
});
