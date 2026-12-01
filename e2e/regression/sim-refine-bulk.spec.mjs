// 재련 한꺼번에(PM 총괄 12-01, 레퍼런스 스펙 L52): 시뮬레이터에서 부위를 고르고(방어구가 먼저 골라져 있음) 단계 하나를 고른 부위에
// 적용하면, 고른 부위마다 보통의 부위별 재련 변경으로 보낸다. 이미 그 단계인 부위는 변경이 없고, 그 뒤 한 부위를 따로 고르면
// 그 값이 이긴다. 적용은 '이전' 한 번으로 되돌아간다. 부위 이름은 장비 줄 이름 그대로. 320 · 1280, 흔들림 · 가로 넘침 없음.
import { test, expect, chooseOption, expectNoHorizontalOverflow, gotoReady } from "../support/fixtures.mjs";
import { shiftsSince, watchShifts } from "../support/shifts.mjs";

// Inside the armour gate (ARMOR_CP_SIM on in this config): 무기 +20, 투구 19, 장갑 18, 상의 20 (tests/mock/gear.mjs).
const OPEN = "방어구문열림";
const tool = (name) => `/tools/combat-power?character=${encodeURIComponent(name)}`;
const simulateRequest = (page) =>
  page.waitForRequest((r) => r.url().includes("/api/combat-power/simulate") && r.method() === "POST");
const refineChanges = (request) => request.postDataJSON().changes.filter((change) => change.kind === "EQUIPMENT_REFINE");

for (const width of [320, 1280])
  test(`${width}: 고른 부위에 한 단계, 이미 그 단계인 부위는 변경 없음, 부위별 선택이 이김, 이전 한 번 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await gotoReady(page, tool(OPEN));
    const row = (part) => page.getByRole("combobox", { name: `${part} 재련 단계` });
    await expect(row("투구")).toHaveText("19");
    const bulk = page.getByRole("group", { name: "재련 한꺼번에" });
    // The toggles are the gear rows' parts, in their order; armour picked first, the weapon not.
    const toggles = bulk.getByRole("button", { name: /^(무기|투구|장갑|상의)$/ });
    await expect(toggles).toHaveText(["무기", "투구", "장갑", "상의"]);
    await expect(bulk.getByRole("button", { name: "무기" })).toHaveAttribute("aria-pressed", "false");
    for (const part of ["투구", "장갑", "상의"]) await expect(bulk.getByRole("button", { name: part })).toHaveAttribute("aria-pressed", "true");
    await expectNoHorizontalOverflow(page);
    await page.waitForTimeout(500);
    const { all, moved } = await shiftsSince(page, 0);
    expect(all, `흔들림 (${moved})`).toBe(0);

    // +20 on the armour: 상의 is already +20, so only 투구 and 장갑 change.
    await chooseOption(page, bulk.getByRole("combobox", { name: "고른 부위의 재련 단계" }), "+20");
    let asked = simulateRequest(page);
    await bulk.getByRole("button", { name: "고른 부위에 적용" }).click();
    expect(refineChanges(await asked).map((change) => change.refine)).toEqual([20, 20]);
    for (const part of ["투구", "장갑", "상의", "무기"]) await expect(row(part)).toHaveText("20");

    // A per-part pick afterwards wins over the bulk.
    asked = simulateRequest(page);
    await chooseOption(page, row("장갑"), "23");
    expect(refineChanges(await asked).map((change) => change.refine)).toEqual([20, 23]);
    await expect(row("투구")).toHaveText("20");

    // 이전: the per-part pick, then the whole bulk in one step.
    const undo = page.getByRole("button", { name: "이전", exact: true });
    await undo.click();
    await expect(row("장갑")).toHaveText("20");
    await undo.click();
    await expect(row("투구")).toHaveText("19");
    await expect(row("장갑")).toHaveText("18");
  });

// 계산 검증 12-01 (#2195): one stage outside the options' range makes the api refuse the whole body, so the stage select
// offers exactly the options' range (refineMin..refineMax, the per-part select's source; 10–25 in the options fixture).
test("단계 보기는 옵션 범위(+10~+25)뿐이고 처음 고른 단계도 그 안 @regression", async ({ page }) => {
  await gotoReady(page, tool(OPEN));
  const stage = page.getByRole("group", { name: "재련 한꺼번에" }).getByRole("combobox", { name: "고른 부위의 재련 단계" });
  await expect(stage).toHaveText(/^\+(1\d|2[0-5])$/);
  await stage.click();
  // toHaveText waits for the list to open (a read of the texts would not).
  await expect(page.getByRole("listbox").getByRole("option")).toHaveText(Array.from({ length: 16 }, (_, i) => `+${10 + i}`));
  await page.keyboard.press("Escape");
  await expect(page.getByRole("listbox")).toHaveCount(0);
});

test("부위를 하나도 고르지 않으면 적용할 수 없다 @regression", async ({ page }) => {
  await gotoReady(page, tool(OPEN));
  const bulk = page.getByRole("group", { name: "재련 한꺼번에" });
  for (const part of ["투구", "장갑", "상의"]) await bulk.getByRole("button", { name: part }).click();
  await expect(bulk.getByRole("button", { name: "고른 부위에 적용" })).toBeDisabled();
});
