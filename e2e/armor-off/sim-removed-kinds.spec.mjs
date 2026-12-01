// 2부 날의 시뮬레이터(WEB_REMOVED_KINDS): 이 서버는 EQUIPMENT_QUALITY · POLISH를 뺀다. 빠진 항목은 편집기도, 이름도, 바꾸기 요청도 없고
// (프록시가 거절), 다른 항목은 그대로, 깨달음은 늘 남는다. 빠져도 화면이 흔들리지 않는다(320 · 1280).
import { test, expect } from "@playwright/test";
import { shiftsSince, watchShifts } from "../support/shifts.mjs";

const NAME = "전투력계산";
const PATH = `/tools/combat-power?character=${encodeURIComponent(NAME)}`;

for (const width of [320, 1280])
  test(`${width}: 품질 · 연마가 빠진 시뮬레이터, 다른 항목과 깨달음은 그대로, 흔들림 없음`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await page.goto(PATH);
    const gear = page.getByRole("heading", { name: "장비 재련", exact: true });
    await expect(gear).toBeVisible();
    // Quality: no field, no '품질 —', no word in the note.
    await expect(page.getByRole("combobox", { name: /품질$/ })).toHaveCount(0);
    await expect(page.getByText("품질 —", { exact: true })).toHaveCount(0);
    // Polish: no card at all.
    await expect(page.getByRole("heading", { name: "연마", exact: true })).toHaveCount(0);
    const note = page.getByText(/^지금은 보석/);
    await expect(note).toBeVisible();
    await expect(note).not.toContainText("품질");
    await expect(note).not.toContainText("연마");
    // The rest stays: refine, stones, bracelet.
    await expect(page.getByRole("combobox", { name: /재련 단계$/ }).first()).toBeVisible();
    await expect(page.getByRole("heading", { name: "각인·스톤", exact: true })).toBeVisible();
    await expect(note).toContainText("스톤");
    await expect(note).toContainText("깨달음");
    await page.waitForTimeout(600);
    const { all, moved } = await shiftsSince(page, 0);
    expect(all, `흔들림 (${moved})`).toBe(0);
  });

test("깨달음은 그대로: 아크 패시브 카드의 깨달음 줄과 깨달음 카르마 레벨이 남는다", async ({ page }) => {
  // A character whose ark passive has 깨달음 (and its karma level, KARMA_SIM on here).
  await page.goto(`/tools/combat-power?character=${encodeURIComponent("전투력카르마")}`);
  const ark = page.locator("section[aria-labelledby='cp-ark-passive']");
  await expect(ark).toContainText("깨달음");
  await expect(page.getByRole("combobox", { name: "깨달음 카르마 레벨" })).toBeVisible();
  // This server also lists EVOLUTION / LEAP (removed-columns.spec): those trees' rows and point fields are gone, and the
  // note under the editors no longer says they can be changed.
  await expect(ark).not.toContainText(/진화|도약/);
  await expect(page.getByLabel(/^아크 패시브 (진화|도약) 포인트$/)).toHaveCount(0);
  await expect(page.getByText(/^지금은 보석/)).not.toContainText(/진화|도약/);
});

test("프록시: 빠진 항목의 바꾸기는 거절, 다른 항목은 그대로 보냄", async ({ page }) => {
  await page.goto(PATH);
  // From the page itself, as the simulator sends it (same site).
  const send = (change) =>
    page.evaluate(
      async ({ name, change }) =>
        (
          await fetch("/api/combat-power/simulate", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ characterName: name, changes: [change] }),
          })
        ).status,
      { name: NAME, change },
    );
  expect(await send({ kind: "EQUIPMENT_QUALITY", index: 0, quality: 100 })).toBe(400);
  expect(await send({ kind: "GEM_LEVEL_ALL", level: 10 })).not.toBe(400);
  // EVOLUTION is listed here too: a 진화 points change (an open tree before 2부) is refused. 깨달음's points are never
  // removed (unit-pinned: no name reaches them).
  expect(await send({ kind: "ARK_PASSIVE_POINT", tree: "진화", points: 100 })).toBe(400);
});