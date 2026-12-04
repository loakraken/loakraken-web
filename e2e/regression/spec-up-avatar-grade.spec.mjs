// 스펙업 목록의 아바타 등급 줄(api #1313, 웹 스위치 SPEC_UP_AVATAR_GRADE 켬 — e2e 서버). 목 '아바타등급': 무기(없음) · 하의(희귀)를
// 영웅 · 전설로 올리는 줄 넷, 비용 모름(AVATAR_COST_UNCONFIRMED, 금액 없음), 1만G당 없음, 크라켄 점수 · 사유 코드 없음.
// - 종류는 '아바타', 대상은 '무기 아바타' · '하의 아바타', 비용 '비용 미확인', 1만G당 '—'.
// - '적용해 보기'는 change.part · grade를 그대로 시뮬레이터로(요청 AVATAR_GRADE {part, grade}). 시뮬레이터 쪽 아바타 스위치는
//   선택지(avatarParts · avatarTargetGrades)로 켠다.
// - 크라켄 점수 정렬: 점수 · 사유 없는 줄이라 순위 뒤 꼬리('—', 순위 없음)에 있고, 접힌 '아직 계산하지 않은 후보'에는 없다.
// 스위치가 꺼진 서버는 armor-off/spec-up-avatar-off.spec.
import { test, expect, characterPath, expectNoHorizontalOverflow } from "../support/fixtures.mjs";
import { shiftMark, shiftsSince, watchShifts } from "../support/shifts.mjs";

const NAME = "아바타등급";
const listTable = (page) => page.getByRole("table", { name: /스펙업 후보/ });
const simulateRequest = (page) =>
  page.waitForRequest((r) => r.url().includes("/api/combat-power/simulate") && r.method() === "POST");

/** The simulator's avatar switch on: the options answer offers the parts and target grades (as combat-power-avatar.spec). */
async function simulatorAvatarOn(page) {
  await page.route("**/api/combat-power/options*", async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    json.envelope.data.avatarParts = ["WEAPON", "HEAD", "TOP", "BOTTOM", "ALL"];
    json.envelope.data.avatarTargetGrades = ["LEGENDARY", "HERO", "NONE"];
    await route.fulfill({ response, json });
  });
}

/** Rows that share a target fold under the first (#26): open every group. */
async function expandAll(page) {
  const table = listTable(page);
  await table.locator("tbody tr").first().waitFor();
  const more = table.getByRole("button", { name: /^자세히 · 다른 단계/ });
  for (let i = 0; i < 20 && (await more.count()) > 0; i += 1) await more.first().click();
  await expect(more).toHaveCount(0);
}

for (const width of [320, 1280]) {
  test(`${width}: 아바타 줄 — '아바타' · 비용 미확인 · 1만G당 '—', '적용해 보기'는 부위 · 등급 그대로 시뮬레이터로 · 흔들림 0 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await simulatorAvatarOn(page);
    await watchShifts(page);
    await page.goto(`${characterPath(NAME, "specup")}&sort=EFFICIENCY`);
    const table = listTable(page);
    await expandAll(page);
    const rows = table.locator("tbody tr").filter({ hasText: /무기 아바타|하의 아바타/ });
    await expect(rows).toHaveCount(4);
    const legend = rows.filter({ hasText: "무기 아바타" }).filter({ hasText: "전설" });
    await expect(legend).toHaveCount(1);
    await expect(legend).toContainText("아바타");
    await expect(legend).toContainText("비용 미확인");
    await expect(legend).toContainText("없음 → 전설");
    // After the rows with a per-gold figure, no rank: the first row of each part says '순위 없음', the next one (same
    // target, folded under it) '같은 대상'.
    await expect(rows.filter({ hasNotText: "같은 대상" })).toHaveCount(2);
    for (const row of await rows.filter({ hasNotText: "같은 대상" }).all()) await expect(row).toContainText("순위 없음");
    await expect(legend).toContainText("같은 대상");
    // The api's cost sentence, once under the table.
    await expect(page.getByText("아바타는 부위와 모양마다 값이 달라 비용을 셈하지 않았어요.")).toHaveCount(1);
    const link = table.getByRole("link", { name: "무기 아바타 전설 시뮬레이터에서 적용해 보기" });
    await expect(link).toHaveCount(1);
    const asked = simulateRequest(page);
    await link.click();
    const body = (await asked).postDataJSON();
    const mark = await shiftMark(page);
    expect(body).toEqual({ characterName: NAME, changes: [{ kind: "AVATAR_GRADE", part: "WEAPON", grade: "LEGENDARY" }] });
    const tabs = page.getByRole("navigation", { name: "캐릭터 정보 탭" });
    await expect(tabs.getByRole("link", { name: "시뮬레이터", exact: true })).toHaveAttribute("aria-current", "page");
    await page.waitForTimeout(500);
    const { all, moved } = await shiftsSince(page, mark);
    expect(all, `흔들림 (${moved})`).toBe(0);
    if (width === 320) await expectNoHorizontalOverflow(page);
  });

  test(`${width}: 크라켄 점수 정렬 — 아바타 줄은 순위 뒤 꼬리('—', 순위 없음), 접힌 후보에는 없다 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${characterPath(NAME, "specup")}&sort=KRAKEN`);
    const table = listTable(page);
    await expandAll(page);
    const rows = table.locator("tbody tr").filter({ hasText: /무기 아바타|하의 아바타/ });
    await expect(rows).toHaveCount(4);
    // In the table (not folded as 'not computed yet'), with no rank: '순위 없음' on each part's first row.
    const firsts = rows.filter({ hasNotText: "같은 대상" });
    await expect(firsts).toHaveCount(2);
    for (const row of await firsts.all()) await expect(row).toContainText("순위 없음");
    if (width === 320) await expectNoHorizontalOverflow(page);
  });
}
