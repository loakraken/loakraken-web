// 회귀(armor-cp-gate CI 12-02, PM-프론트): 시뮬레이터는 선택지(재련 범위)가 온 뒤에야 계산을 묻는다. 선택지 요청 하나가
// 실패하거나 멈추면 시뮬레이터가 계속 멈춰 있으면 안 된다 — 다시 묻고(두 번 더), 그래도 실패하면 실패 줄이 보이고 그 단추가
// 선택지를 다시 묻는다(전에는 캐릭터만 다시 읽어 캐릭터 탭에서는 돌아오지 않았음). 흔들림 0.
import { test, expect, characterPath, gotoReady } from "../support/fixtures.mjs";
import { shiftsSince, watchShifts } from "../support/shifts.mjs";

const OPEN = "방어구문열림";
const CHANGE = { kind: "EQUIPMENT_ADVANCED_REFINE", index: 1, level: 11 };
const tab = `${characterPath(OPEN, "simulator")}&try=${encodeURIComponent(JSON.stringify(CHANGE))}`;
const FAILED = { ok: false, error: { code: "LOST_ARK_API_ERROR", status: 502 } };
const simulateRequest = (page) =>
  page.waitForRequest((r) => r.url().includes("/api/combat-power/simulate") && r.method() === "POST", { timeout: 20_000 });

/** Options answer 502 while `failing()` says so; returns the call count. */
async function optionsFailing(page, failing) {
  const calls = { n: 0 };
  await page.route("**/api/combat-power/options", async (route) => {
    calls.n += 1;
    if (failing(calls.n)) await route.fulfill({ status: 502, json: FAILED });
    else await route.continue();
  });
  return calls;
}

test("320: 선택지 첫 요청이 실패해도 다시 물어 '적용해 보기' 변경을 계산한다 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  const calls = await optionsFailing(page, (n) => n === 1);
  const asked = simulateRequest(page);
  await page.goto(tab);
  expect((await asked).postDataJSON()).toEqual({ characterName: OPEN, changes: [CHANGE] });
  expect(calls.n).toBe(2);
  await expect(page.getByRole("combobox", { name: "투구 상급 재련 단계" })).toHaveText("11");
  await expect(page.getByRole("alert").filter({ hasText: "계산하지 못했어요" })).toHaveCount(0);
});

for (const width of [320, 1280])
  test(`${width}: 선택지가 계속 실패하면 실패 줄, 단추가 선택지를 다시 묻고 변경은 그대로, 흔들림 0 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    let down = true;
    const calls = await optionsFailing(page, () => down);
    await gotoReady(page, tab);
    const line = page.getByRole("alert").filter({ hasText: "계산하지 못했어요" });
    await expect(line).toBeVisible({ timeout: 15_000 });
    // The first try and two more, then it stops (no endless asking).
    expect(calls.n).toBe(3);
    await page.waitForTimeout(3_500);
    expect(calls.n).toBe(3);
    const { all, moved } = await shiftsSince(page, 0);
    expect(all, `흔들림 (${moved})`).toBe(0);
    // The button asks the options again; the 적용해 보기 change is kept and computed.
    down = false;
    const asked = simulateRequest(page);
    await page.getByRole("button", { name: "다시 불러오기" }).click();
    expect((await asked).postDataJSON()).toEqual({ characterName: OPEN, changes: [CHANGE] });
    expect(calls.n).toBe(4);
    await expect(page.getByRole("combobox", { name: "투구 상급 재련 단계" })).toHaveText("11");
  });

// PM-프론트 P3 (a) on #2270: the character and the options both failed (the tool page reads the character itself):
// ONE click brings both back.
test("320: 캐릭터와 선택지가 둘 다 실패해도 단추 한 번으로 둘 다 돌아온다 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  let down = true;
  const options = await optionsFailing(page, () => down);
  const character = { n: 0 };
  await page.route("**/api/characters?*", async (route) => {
    character.n += 1;
    if (down) await route.fulfill({ status: 502, json: FAILED });
    else await route.continue();
  });
  // A name typed in (not in the address): the page reads an address name on the server, this one in the browser.
  await gotoReady(page, "/tools/combat-power");
  await page.getByRole("textbox", { name: "캐릭터 이름" }).fill(OPEN);
  await page.getByRole("button", { name: "불러오기", exact: true }).click();
  const line = page.getByRole("alert").filter({ hasText: "계산하지 못했어요" });
  await expect(line).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => options.n, { timeout: 10_000 }).toBe(3);
  down = false;
  await page.getByRole("button", { name: "다시 불러오기" }).click();
  await expect(page.getByRole("combobox", { name: "투구 재련 단계" })).toBeVisible();
  await expect(line).toHaveCount(0);
  expect(options.n).toBe(4);
  expect(character.n).toBe(2);
});

// PM-프론트 P3 (b) on #2270: an options 429 is not asked again by itself and the button counts its time down, then
// asks again (it showed no countdown: the rate limit read only the character's and the answer's errors).
test("320: 선택지가 429면 다시 묻지 않고 단추가 남은 시간을 세다가 다시 묻는다 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  let limited = true;
  const calls = { n: 0 };
  await page.route("**/api/combat-power/options", async (route) => {
    calls.n += 1;
    if (limited)
      await route.fulfill({
        status: 429,
        json: { ok: false, error: { code: "LOST_ARK_RATE_LIMITED", status: 429, retryAt: Date.now() + 4_000 } },
      });
    else await route.continue();
  });
  await page.goto(tab);
  const button = page.getByRole("button", { name: /다시 불러오기$/ });
  await expect(button).toHaveText(/^\d+초 뒤 다시 불러오기$/, { timeout: 15_000 });
  await expect(button).toHaveAttribute("aria-disabled", "true");
  expect(calls.n).toBe(1);
  await expect(button).toHaveText("다시 불러오기", { timeout: 8_000 });
  await expect(button).not.toHaveAttribute("aria-disabled", "true");
  expect(calls.n).toBe(1);
  limited = false;
  const asked = simulateRequest(page);
  await button.click();
  expect((await asked).postDataJSON()).toEqual({ characterName: OPEN, changes: [CHANGE] });
  expect(calls.n).toBe(2);
});