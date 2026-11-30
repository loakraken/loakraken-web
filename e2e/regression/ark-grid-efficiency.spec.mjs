// 회귀: 아크 그리드 효율(백엔드 #570, 사용자 결정 — 효율 = 비교 사이트의 딜 지분) — 전투 탭 아크 그리드
// 패널 머리에 젬 옵션 + 코어 포인트 실 효율 합계와 나눔, 질서·혼돈 따로, 줄별 보기에 젬 옵션 줄마다 몫.
// 예전 전투력 기여(코어 줄 몫)는 없다. 아크 그리드가 없으면 '0% · 아크 그리드 없음', 있는데 계산 못 하면
// '준비 중'(PM-프론트 P3). 뜻 풀이(A22).
import { test, expect, characterPath, expectNoHorizontalOverflow, gotoReady } from "../support/fixtures.mjs";
import { shiftsSince, watchShifts } from "../support/shifts.mjs";

const head = (page) => page.getByRole("button", { name: /^아크 그리드 효율/ }).locator("xpath=ancestor::p[1]");

test("딜러: 합계·젬 옵션·코어 포인트, 질서·혼돈, 줄별 보기에 옵션 줄 @regression", async ({ page }) => {
  await gotoReady(page, characterPath("상세"));
  const term = page.getByRole("button", { name: /^아크 그리드 효율/ });
  await expect(term).toBeVisible();
  await expect(head(page)).toContainText("+4.67%");
  await expect(head(page)).toContainText("젬 옵션 +3.21% · 코어 포인트 +1.41%");
  await term.focus();
  await expect(page.locator("[data-slot=tooltip-content]")).toHaveText("아크 그리드 젬(옵션·코어 포인트)이 딜을 몇 % 올려 주는지예요.");
  const series = head(page).locator("xpath=following-sibling::p[1]");
  await expect(series).toContainText("질서 +2.66%");
  await expect(series).toContainText("혼돈 +1.97%");
  // The combat-power contribution per core is gone.
  await expect(page.getByText("+7.67%")).toHaveCount(0);
  await expect(page.getByText("코어 +31.74%")).toHaveCount(0);

  const toggle = head(page).getByRole("button", { name: "아크 그리드 젬 옵션 줄별 보기" });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByText("+0.99%")).toHaveCount(0);
  await toggle.click();
  const close = head(page).getByRole("button", { name: "아크 그리드 젬 옵션 줄별 접기" });
  const list = page.locator(`[id="${await close.getAttribute("aria-controls")}"]`);
  const lines = list.locator("li");
  // Row 6 (계산 검증 11-30): each option alone with its own 보스 피해 환산 Lv (percent × 12), a 0 % option as '—'
  // (read as outside this character's efficiency), the core points as a line of their own.
  await expect(lines).toHaveCount(5);
  await expect(lines.nth(0)).toContainText("공격력 Lv.28");
  await expect(lines.nth(0)).toContainText("+0.99% · 환산 Lv 11.88");
  await expect(lines.nth(1)).toContainText("+2.10% · 환산 Lv 25.20");
  await expect(lines.nth(2)).toContainText("계산하지 않는 줄이에요.");
  await expect(lines.nth(3)).toContainText("낙인력 Lv.3");
  await expect(lines.nth(3)).toContainText("—");
  await expect(lines.nth(3)).toContainText("이 캐릭터의 효율에는 들어가지 않아요");
  await expect(lines.nth(3)).not.toContainText("환산 Lv");
  await expect(lines.nth(4)).toContainText("코어 포인트");
  await expect(lines.nth(4)).toContainText("+1.41% · 환산 Lv 16.92");
  await expect(list).toContainText("줄마다 그 옵션 하나만의 효율과 보스 피해 환산 Lv이에요. ‘—’는 이 캐릭터의 효율에 들어가지 않는 옵션이에요.");
  // The total stays the live number (× 12 of the total), not a sum of the lines.
  await expect(head(page)).toContainText("Lv 56.04");
  await close.click();
  await expect(page.getByText("+0.99%")).toHaveCount(0);
});

// A supporter's percent is on their supporter score: the percents stay, with no 보스 피해 환산 Lv anywhere (계산 검증
// 11-30 18:43; until now the head showed one).
test("서포터: 효율 %는 그대로, 보스 피해 환산 Lv은 어디에도 없고 '서포터 점수 기준' @regression", async ({ page }) => {
  await gotoReady(page, characterPath("상세서포터"));
  await expect(head(page)).toContainText("+2.78%");
  await expect(head(page)).toContainText("서포터 점수 기준");
  await expect(head(page)).not.toContainText("보스 피해 환산");
  // The term says what a supporter's percent is: the supporter score, not damage (codex P2 on #2069).
  const SUPPORT_MEANING = "아크 그리드 젬(옵션·코어 포인트)이 서포터 점수를 몇 % 올려 주는지예요.";
  const term = page.getByRole("button", { name: /^아크 그리드 효율/ });
  await expect(term).toHaveAccessibleName(`아크 그리드 효율: ${SUPPORT_MEANING}`);
  await term.focus();
  await expect(page.locator("[data-slot=tooltip-content]")).toHaveText(SUPPORT_MEANING);
  await term.blur();
  await head(page).getByRole("button", { name: "아크 그리드 젬 옵션 줄별 보기" }).click();
  const close = head(page).getByRole("button", { name: "아크 그리드 젬 옵션 줄별 접기" });
  const list = page.locator(`[id="${await close.getAttribute("aria-controls")}"]`);
  await expect(list.locator("li")).toHaveCount(5);
  await expect(list.locator("li").nth(0)).toContainText("추가 피해 Lv.12");
  await expect(list.locator("li").nth(0)).toContainText("이 캐릭터의 효율에는 들어가지 않아요");
  await expect(list.locator("li").nth(3)).toContainText("+1.27%");
  await expect(list.locator("li").nth(4)).toContainText("코어 포인트");
  await expect(list.locator("li").nth(4)).toContainText("+0.39%");
  await expect(list).not.toContainText("환산 Lv");
  await expect(list).toContainText("줄마다 그 옵션 하나만의 효율이에요.");
});

// 320: each line's value stays one piece beside its name, and nothing runs off the page.
test("320: 줄별 보기의 효율 · 환산 Lv이 한 덩어리, 가로 넘침 없음 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await watchShifts(page);
  for (const who of ["상세", "상세서포터"]) {
    await gotoReady(page, characterPath(who));
    await expect(head(page)).toBeVisible();
    // The head's Lv (a dealer) or '서포터 점수 기준' (a supporter) stays one piece, and nothing moves without input
    // while the page settles (codex P3 on #2069).
    const tail = head(page).locator(who === "상세" ? "span:has(> b)" : "small", { hasText: who === "상세" ? "Lv" : "서포터 점수 기준" });
    const tops = await tail.evaluate((el) => new Set([...el.getClientRects()].map((r) => Math.round(r.top))).size);
    expect(tops, `${who} 머리 끝`).toBe(1);
    await page.waitForTimeout(500);
    const { quiet, moved } = await shiftsSince(page);
    expect(quiet, `${who}: 입력 없이 움직임 (${moved})`).toBe(0);
  }
  await gotoReady(page, characterPath("상세"));
  await head(page).getByRole("button", { name: "아크 그리드 젬 옵션 줄별 보기" }).click();
  const close = head(page).getByRole("button", { name: "아크 그리드 젬 옵션 줄별 접기" });
  // Each line's value side (a percent with its Lv, '—', or the not-counted sentence).
  const values = page.locator(`[id="${await close.getAttribute("aria-controls")}"] li > :last-child`);
  await expect(values).toHaveCount(5);
  for (const value of await values.all()) {
    // An inline value's line boxes: one when it does not wrap.
    const tops = await value.evaluate((el) => new Set([...el.getClientRects()].map((r) => Math.round(r.top))).size);
    expect(tops, await value.textContent()).toBe(1);
  }
  await expectNoHorizontalOverflow(page);
});

test("아크 그리드가 없으면 0%, 있는데 계산 못 하면 '준비 중' @regression", async ({ page }) => {
  await gotoReady(page, characterPath("아크없음"));
  await expect(head(page)).toContainText("0% · 아크 그리드 없음");
  await gotoReady(page, characterPath("효율준비중"));
  await expect(head(page)).toContainText("준비 중");
  await expect(head(page).getByRole("button", { name: /줄별 보기$/ })).toHaveCount(0);
});

// QA v0.3.17 P2-2 on the card: the api could not read some of the character's own data (CHARACTER_DATA_UNREADABLE,
// api #1183). It may be another part than the cell's own: each cell shows the api's sentence naming the parts (the
// mock's grid: 젬 효과; bracelet: 무기와 팔 보호구), else a line naming none (unit test); never '준비 중' (which reads
// as 'soon'); no number, no level.
for (const width of [320, 1280])
  test(`${width} 캐릭터 정보를 읽지 못하면 아크 그리드 · 팔찌 효율 모두 '준비 중'이 아니라 읽지 못한 것을 말한다 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await gotoReady(page, characterPath("아크효율못읽음"));
    const bracelet = page.getByRole("button", { name: /^팔찌 효율/ }).locator("xpath=ancestor::p[1]");
    await expect(head(page)).toContainText("젬 효과 수치를 읽지 못해 계산하지 않았습니다.");
    await expect(bracelet).toContainText("무기와 팔 보호구 정보를 읽지 못해 계산하지 않았습니다.");
    for (const cell of [head(page), bracelet]) {
      await expect(cell).not.toContainText("준비 중");
      await expect(cell).not.toContainText("%");
    }
    await expect(head(page)).not.toContainText("보스 피해 환산");
    await expect(head(page).getByRole("button", { name: /줄별 보기$/ })).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
  });
