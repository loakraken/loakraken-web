// 스펙업 세 짝의 스위치가 꺼진 서버(PM-프론트 #2330, 코드 리뷰 P3): 운영 기본값처럼 SPEC_UP_AVATAR_COST · SPEC_UP_AVATAR_SCORE ·
// SPEC_UP_SUPPORT_CORE_COST가 없고, 아바타 줄이 보이도록 SPEC_UP_AVATAR_GRADE만 켠 서버(playwright.byok.config.mjs의 서버, CI serial
// job). 같은 api 답이 이 짝 전(develop) 화면 그대로인지 본다: 금액 아래 '거래소 최저가 구매 기준' 없음, '시세 대기' · '비용 미확인',
// 수치 확인 불가 줄 없이 '—', 서포터 코어 젬 교체 줄은 점수가 낮아지면 '빌드가 바뀌어' 줄(develop 규칙).
import { test, expect, characterPath } from "../support/fixtures.mjs";

const AVATAR = "아바타비용";
const CORE = "스펙업코어서폿";
const DROP = "이 단계에서 크라켄 점수가 보는 빌드가 바뀌어 점수가 낮아져요.";
const listTable = (page) => page.getByRole("table", { name: /스펙업 후보/ });

/** Rows that share a target fold under the first (#26): open every group. */
async function expandAll(page) {
  const table = listTable(page);
  await table.locator("tbody tr").first().waitFor();
  const more = table.getByRole("button", { name: /^자세히 · 다른 단계/ });
  for (let i = 0; i < 20 && (await more.count()) > 0; i += 1) await more.first().click();
  await expect(more).toHaveCount(0);
}
const rowOf = (page, target, to) => listTable(page).locator("tbody tr").filter({ hasText: target }).filter({ hasText: `→ ${to}` });

test("아바타 비용 스위치 꺼짐: 최저가 줄 없이 금액, 시세 대기 · 비용 미확인(develop 그대로)", async ({ page }) => {
  await page.goto(`${characterPath(AVATAR, "specup")}&sort=EFFICIENCY`);
  await expandAll(page);
  const cost = (target, to) => rowOf(page, target, to).locator('[data-cell="cost"]');
  // The avatar rows are drawn (SPEC_UP_AVATAR_GRADE on): the priced ones with their gold and the api's rank.
  await expect(cost("무기 아바타", "영웅")).toContainText("31G");
  await expect(rowOf(page, "무기 아바타", "영웅").locator('[data-cell="rank"]')).toHaveText("1");
  await expect(cost("하의 아바타", "전설")).toContainText("42G");
  await expect(cost("무기 아바타", "전설")).toHaveText("시세 대기");
  await expect(cost("하의 아바타", "영웅")).toHaveText("비용 미확인");
  await expect(listTable(page).getByText("거래소 최저가 구매 기준")).toHaveCount(0);
});

test("아바타 점수 스위치 꺼짐: 점수가 빈 아바타 줄은 수치 확인 불가 줄 없이 '—'", async ({ page }) => {
  await page.goto(`${characterPath(AVATAR, "specup")}&sort=KRAKEN`);
  await expandAll(page);
  // Wait for the scored row first, so the absence below is not read off an empty table.
  await expect(rowOf(page, "무기 아바타", "영웅").locator('[data-cell="gain"]')).toHaveText("+4.20");
  await expect(rowOf(page, "하의 아바타", "영웅").locator('[data-cell="gain"]')).toHaveText("—");
  await expect(listTable(page).getByText("지금 아바타 수치를 확인할 수 없어 점수를 비워 뒀어요.")).toHaveCount(0);
});

test("서포터 코어 젬 교체 스위치 꺼짐: 그 줄의 점수가 낮아지면 '빌드가 바뀌어' 줄(develop 규칙)", async ({ page }) => {
  await page.goto(`${characterPath(CORE, "specup")}&sort=KRAKEN`);
  await expandAll(page);
  // 17P: the supporter's swap code (CORE_GEM_SWAP_EXPECTED_SUPPORT), Δk −30.25.
  const at17 = rowOf(page, "테스트 코어", "유물 17P");
  await expect(at17).toHaveCount(1);
  await expect(at17.locator('[data-cell="target"]').getByText(DROP, { exact: true })).toBeVisible();
  await expect(at17.locator('[data-cell="gain"]')).toHaveText(`−30.25 ${DROP}`);
});
