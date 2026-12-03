// 회귀(PM 총괄 12-02 (c)): 직업 상세의 스킬 — '스킬 채용'(레벨 2 이상, 여러 스킬에 셈, 스킬 정보를 읽은 캐릭터 수)과
// '스킬별 트라이포드 · 룬'(스킬 하나를 골라 단계별 트라이포드, 단계를 못 읽은 칸은 '단계 정보 없음'으로 끝에, 그다음 룬).
// 같은 조건(기간 · 직업 각인 · 아이템 레벨), api가 보낸 칸만. 카드 높이는 가장 긴 스킬이라 스킬을 바꿔도 아래가 움직이지
// 않고, 고른 스킬은 주소(?skill=)에 남는다. 표본이 짧으면(COLLECTING) 두 카드 모두 '표본이 모이면 보여요'.
import { test, expect, gotoReady, chooseOption, expectNoHorizontalOverflow } from "../support/fixtures.mjs";
import { shiftsDuring, shiftsSince, watchShifts } from "../support/shifts.mjs";

const BLADE = `/stats/classes/${encodeURIComponent("블레이드")}`;
const picks = (page) => page.getByRole("region", { name: "스킬 채용", exact: true });
const detail = (page) => page.getByRole("region", { name: "스킬별 트라이포드 · 룬", exact: true });
const subheads = (page) => detail(page).getByRole("heading", { level: 3 });
const skillField = (page) => detail(page).getByLabel("스킬", { exact: true });

for (const width of [1280, 320])
  test(`${width} 직업 상세: 스킬 채용, 스킬별 트라이포드 · 룬, 스킬을 바꿔도 흔들림 0 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await gotoReady(page, BLADE);
    await expect(picks(page).getByRole("listitem")).toHaveCount(3);
    await expect(picks(page).getByRole("listitem").first()).toContainText("회오리 베기");
    // The api's own denominator (skills.known: 522 in the mock, not the 568 saved samples), and the small cells' line
    // without a sum (a character counts in many skills).
    await expect(picks(page)).toContainText("스킬 정보를 읽은 캐릭터 522명으로 셌어요.");
    await expect(picks(page)).toContainText("표본이 적은 항목은 숨김");
    // The most picked skill first: its tiers, its runes, its own count.
    await expect(skillField(page)).toContainText("회오리 베기");
    await expect(subheads(page)).toHaveText(["1단계", "2단계", "3단계", "룬"]);
    await expect(detail(page).getByText("이 스킬을 2레벨 이상 올린 캐릭터 486명으로 셌어요. 룬을 끼지 않은 캐릭터도 이 수에 들어요.", { exact: true })).toBeVisible();
    await expect(detail(page).getByText("표본이 적은 항목 6명은 숨김")).toBeVisible();
    await page.waitForTimeout(600);
    expect((await shiftsSince(page)).all, "첫 로드 흔들림").toBe(0);
    // Another skill (taller: a tier the api could not read, last): the card was already that tall.
    const moved = await shiftsDuring(page, () => chooseOption(page, skillField(page), "그림자 찌르기"));
    await expect(subheads(page)).toHaveText(["1단계", "2단계", "3단계", "단계 정보 없음", "룬"]);
    await expect(detail(page).getByText(/올린 캐릭터 428명으로 셌어요/)).toBeVisible();
    expect(moved.all, `스킬을 바꿔 흔들림 (${moved.moved})`).toBe(0);
    await expect.poll(() => new URL(page.url()).searchParams.get("skill")).toBe("그림자 찌르기");
    if (width === 320) await expectNoHorizontalOverflow(page);
  });

test("주소의 스킬로 열고, 이 답에 없는 스킬이면 처음 스킬, 룬이 없으면 '보여 드릴 칸이 아직 없어요' @regression", async ({ page }) => {
  await gotoReady(page, `${BLADE}?skill=${encodeURIComponent("폭풍 질주")}`);
  await expect(skillField(page)).toContainText("폭풍 질주");
  await expect(subheads(page)).toHaveText(["2단계", "룬"]);
  await expect(detail(page).getByText("보여 드릴 칸이 아직 없어요.")).toBeVisible();
  // The skill stays in the address while the filters change.
  await page.getByRole("group", { name: "직업 각인" }).getByRole("button", { name: "잔재된 기운" }).click();
  await expect.poll(() => new URL(page.url()).searchParams.get("classEngraving")).toBe("잔재된 기운");
  expect(new URL(page.url()).searchParams.get("skill")).toBe("폭풍 질주");
  await gotoReady(page, `${BLADE}?skill=${encodeURIComponent("없는 스킬")}`);
  await expect(skillField(page)).toContainText("회오리 베기");
});

test("스킬 표본이 짧으면 두 카드 모두 '표본이 모이면 보여요'(0이 아님) @regression", async ({ page }) => {
  // A week back: the class sample is enough, the detailed sample is not.
  await gotoReady(page, `${BLADE}?activeDays=7`);
  await expect(page.getByRole("region", { name: "각인 조합", exact: true })).toBeVisible();
  for (const card of [picks(page), detail(page)]) {
    await expect(card).toContainText("표본이 모이면 보여요");
    await expect(card.getByRole("listitem")).toHaveCount(0);
    await expect(card).not.toContainText("0명");
  }
});
