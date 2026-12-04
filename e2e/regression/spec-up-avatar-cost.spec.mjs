// 스펙업 아바타 비용(api #1315, PM 총괄 12-04, 웹 스위치 SPEC_UP_AVATAR_GRADE · SPEC_UP_AVATAR_COST 켬 — e2e 서버). 목 '아바타비용': 무기 영웅 · 하의 전설은
// 거래소 최저가로 산 값(AVATAR_BUY, 31G · 42G, 1만G당 있음)이라 효율 순위 1 · 2위이고 금액 아래 '거래소 최저가 구매 기준', 무기 전설은
// 시세 확인 중(PRICE_PENDING: '확인 중', 숫자 없음), 하의 영웅은 매물 없음(AVATAR_NO_LISTING: '매물 없음'). 크라켄 줄은 SPEC_UP_AVATAR_SCORE.
// 두 스위치는 정확히 on일 때만 켜진다(@flag: 실행할 때 off를 주면 서버도 받아, 이 짝 전 말 그대로인지 본다).
import { test, expect, characterPath, expectNoHorizontalOverflow } from "../support/fixtures.mjs";

const NAME = "아바타비용";
const costOn = (process.env.SPEC_UP_AVATAR_COST ?? "on").trim().toLowerCase() === "on";
const scoreOn = (process.env.SPEC_UP_AVATAR_SCORE ?? "on").trim().toLowerCase() === "on";
const listTable = (page) => page.getByRole("table", { name: /스펙업 후보/ });

/** Rows that share a target fold under the first (#26): open every group. */
async function expandAll(page) {
  const table = listTable(page);
  await table.locator("tbody tr").first().waitFor();
  const more = table.getByRole("button", { name: /^자세히 · 다른 단계/ });
  for (let i = 0; i < 20 && (await more.count()) > 0; i += 1) await more.first().click();
  await expect(more).toHaveCount(0);
}

for (const width of [320, 1280])
  test(`${width}: 아바타 비용 — 최저가 구매는 금액 · '거래소 최저가 구매 기준' · 효율 순위, 확인 중 · 매물 없음 @regression`, async ({ page }) => {
    test.skip(!costOn, "SPEC_UP_AVATAR_COST is off on this server");
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${characterPath(NAME, "specup")}&sort=EFFICIENCY`);
    const table = listTable(page);
    await expandAll(page);
    const row = (target, to) => table.locator("tbody tr").filter({ hasText: target }).filter({ hasText: `→ ${to}` });
    const cost = (target, to) => row(target, to).locator('[data-cell="cost"]');
    const rank = (target, to) => row(target, to).locator('[data-cell="rank"]');
    // Bought at the cheapest listing: the gold, the line under it, and a rank under 효율 like any other row.
    await expect(cost("무기 아바타", "영웅")).toContainText("31G");
    await expect(cost("무기 아바타", "영웅")).toContainText("거래소 최저가 구매 기준");
    await expect(rank("무기 아바타", "영웅")).toHaveText("1");
    await expect(cost("하의 아바타", "전설")).toContainText("42G");
    await expect(cost("하의 아바타", "전설")).toContainText("거래소 최저가 구매 기준");
    await expect(rank("하의 아바타", "전설")).toHaveText("2");
    // Price pending: '확인 중', never a number.
    await expect(cost("무기 아바타", "전설")).toHaveText("확인 중");
    // No listing: its own short line.
    await expect(cost("하의 아바타", "영웅")).toHaveText("매물 없음");
    // The api's sentence once under the table.
    await expect(page.getByText("거래소에서 같은 직업 · 부위 · 등급의 가장 싼 아바타를 살 때의 값이에요. 지금 입은 아바타 값은 빼지 않았어요.")).toHaveCount(1);
    if (width === 320) await expectNoHorizontalOverflow(page);
  });

for (const width of [320, 1280])
  test(`${width}: 크라켄 점수 정렬(api #1319) — 값이 매겨진 아바타 줄은 순위, 점수가 비면 '—' 꼬리이고 수치 확인 불가만 한 줄 @regression`, async ({ page }) => {
    test.skip(!scoreOn, "SPEC_UP_AVATAR_SCORE is off on this server");
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${characterPath(NAME, "specup")}&sort=KRAKEN`);
    const table = listTable(page);
    await expandAll(page);
    const row = (target, to) => table.locator("tbody tr").filter({ hasText: target }).filter({ hasText: `→ ${to}` });
    const NOTE = "지금 아바타 수치를 확인할 수 없어 점수를 비워 뒀어요.";
    // Scored: ranked by the score like any other row.
    await expect(row("무기 아바타", "영웅").locator('[data-cell="rank"]')).toHaveText("1");
    await expect(row("무기 아바타", "영웅").locator('[data-cell="gain"]')).toHaveText("+4.20");
    // No score: in the table (not folded), no rank; the mismatch says why in one short line, seen under the target and
    // read once with the score; the row with no reason has no line.
    const mismatch = row("하의 아바타", "영웅");
    const seen = mismatch.locator('[data-cell="target"]').getByText(NOTE, { exact: true });
    await expect(seen).toBeVisible();
    await expect(seen).toHaveAttribute("aria-hidden", "true");
    await expect(mismatch.locator('[data-cell="gain"]')).toHaveText(`— ${NOTE}`);
    await expect(row("무기 아바타", "전설").getByText(NOTE)).toHaveCount(0);
    await expect(row("무기 아바타", "전설").locator('[data-cell="gain"]')).toHaveText("—");
    if (width === 320) await expectNoHorizontalOverflow(page);
  });

// Switches off (SPEC_UP_AVATAR_COST · SPEC_UP_AVATAR_SCORE not exactly on): the same answer reads as before the pairs — no line
// under the gold, '시세 대기' · '비용 미확인', and the mismatch row a plain '—'. The ranks are the api's, as before.
test("1280: 아바타 비용 스위치 꺼짐 — 이 짝 전 말 그대로(최저가 줄 없음 · 시세 대기 · 비용 미확인) @regression @flag", async ({ page }) => {
  test.skip(costOn, "SPEC_UP_AVATAR_COST is on on this server");
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`${characterPath(NAME, "specup")}&sort=EFFICIENCY`);
  const table = listTable(page);
  await expandAll(page);
  const row = (target, to) => table.locator("tbody tr").filter({ hasText: target }).filter({ hasText: `→ ${to}` });
  const cost = (target, to) => row(target, to).locator('[data-cell="cost"]');
  // The gold and its price time (as on develop), without the buy line.
  await expect(cost("무기 아바타", "영웅")).toContainText("31G");
  await expect(row("무기 아바타", "영웅").locator('[data-cell="rank"]')).toHaveText("1");
  await expect(cost("하의 아바타", "전설")).toContainText("42G");
  await expect(cost("무기 아바타", "전설")).toHaveText("시세 대기");
  await expect(cost("하의 아바타", "영웅")).toHaveText("비용 미확인");
  await expect(table.getByText("거래소 최저가 구매 기준")).toHaveCount(0);
});

test("1280: 아바타 점수 스위치 꺼짐 — 수치 확인 불가 줄 없이 '—' 꼬리 @regression @flag", async ({ page }) => {
  test.skip(scoreOn, "SPEC_UP_AVATAR_SCORE is on on this server");
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`${characterPath(NAME, "specup")}&sort=KRAKEN`);
  const table = listTable(page);
  await expandAll(page);
  const row = (target, to) => table.locator("tbody tr").filter({ hasText: target }).filter({ hasText: `→ ${to}` });
  // Wait for the scored row first, so the absence below is not read off an empty table.
  await expect(row("무기 아바타", "영웅").locator('[data-cell="gain"]')).toHaveText("+4.20");
  await expect(row("하의 아바타", "영웅").locator('[data-cell="gain"]')).toHaveText("—");
  await expect(table.getByText("지금 아바타 수치를 확인할 수 없어 점수를 비워 뒀어요.")).toHaveCount(0);
});