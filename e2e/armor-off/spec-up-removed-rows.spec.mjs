// 2부 날(WEB_REMOVED_KINDS, PM-프론트 #2321 P2): api가 아직 보내는, 웹이 뺀 종류의 스펙업 줄은 목록에 그리지 않아
// '적용해 보기'가 프록시가 거절하는 바꾸기를 열지 않는다. 이 서버는 EQUIPMENT_QUALITY를 빼고, 목의 목록에는 무기 품질 줄이
// 그대로 온다(api가 거르기 전의 모양). 다른 줄은 그대로, 처음 그림부터 없으니 흔들림 없음(320 · 1280).
// 재련 · 팔 보호구 · 각인도 같은 규칙(이름별로는 tests/web-removed-kinds-more.test.ts).
import { test, expect, characterPath, expectNoHorizontalOverflow } from "../support/fixtures.mjs";
import { shiftsSince, watchShifts } from "../support/shifts.mjs";

const NAME = "전투력계산";

for (const width of [320, 1280])
  test(`${width}: 뺀 종류(품질)의 스펙업 줄과 그 '적용해 보기'가 없고, 보석 줄은 그대로`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await page.goto(`${characterPath(NAME, "specup")}&sort=DELTA`);
    const table = page.getByRole("table", { name: /스펙업 후보/ });
    // The list is drawn: the gem rows (not removed) and their buttons are there.
    await expect(table.getByRole("link", { name: /^테스트 스킬 · 8레벨 겁화 .*시뮬레이터에서 적용해 보기$/ }).first()).toBeVisible();
    await expect(table.locator("tbody tr").filter({ hasText: "품질" })).toHaveCount(0);
    await expect(table.getByRole("link", { name: /품질.*시뮬레이터에서 적용해 보기$/ })).toHaveCount(0);
    await page.waitForTimeout(500);
    const { all, moved } = await shiftsSince(page, 0);
    expect(all, `흔들림 (${moved})`).toBe(0);
    await expectNoHorizontalOverflow(page);
  });

// Both filters at once (PM-프론트 #2321 after #2314): this server leaves SPEC_UP_AVATAR_GRADE unset and lists EQUIPMENT_QUALITY,
// and the answer for '아바타등급' carries both an avatar row and a 품질 row. Neither is drawn, and the one filtered list is what
// the kept order compares with, so no '시세 갱신 전 순서' line appears (#2314 P2), on load or after a sort change.
test("1280: 아바타 줄(스위치 꺼짐)과 뺀 종류(품질) 줄이 함께 와도 둘 다 없고, 순서 바뀜 줄도 없다", async ({ page, request }) => {
  const NAME2 = "아바타등급";
  // The answer really carries both (else the absences below would pass on any list).
  const res = await request.get(`/api/characters/spec-up?characterName=${encodeURIComponent(NAME2)}&sort=EFFICIENCY`);
  expect(res.ok()).toBe(true);
  // The proxy answers { ok, envelope: <the api's answer> } (lib/api/respond.ts).
  const body = await res.json();
  expect(body.ok, JSON.stringify(body).slice(0, 200)).toBe(true);
  const kinds = new Set(body.envelope.data.candidates.map((c) => c.kind));
  expect(kinds.has("AVATAR_GRADE"), "avatar row in the answer").toBe(true);
  expect(kinds.has("EQUIPMENT_QUALITY"), "품질 row in the answer").toBe(true);

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`${characterPath(NAME2, "specup")}&sort=EFFICIENCY`);
  const table = page.getByRole("table", { name: /스펙업 후보/ });
  await expect(table.locator("tbody tr").first()).toBeVisible();
  const neither = async () => {
    await expect(table.getByText(/무기 아바타|하의 아바타/)).toHaveCount(0);
    await expect(table.locator("tbody tr").filter({ hasText: "품질" })).toHaveCount(0);
    await expect(page.getByText(/시세 갱신 전 순서/)).toHaveCount(0);
    await expect(table).not.toHaveAccessibleName(/시세 갱신 전 순서/);
  };
  await neither();
  // Another sort and back: the kept order is the filtered list's, never the api's whole one.
  const sorts = page.getByRole("group", { name: "정렬" });
  await sorts.getByRole("button", { name: "전투력 증가", exact: true }).click();
  await expect(page).toHaveURL(/sort=DELTA/);
  await expect(table.locator("tbody tr").first()).toBeVisible();
  await neither();
  await sorts.getByRole("button", { name: /^전투력 \/ 1만G/ }).click();
  await expect(page).toHaveURL(/sort=EFFICIENCY/);
  await neither();
});