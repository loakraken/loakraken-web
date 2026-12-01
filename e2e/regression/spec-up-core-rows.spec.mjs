// 스펙업 목록의 아크 그리드 코어 줄(api #1259, PM 총괄 12-01):
// - '적용해 보기'는 그 코어를 줄의 목표 포인트로 바꿔 시뮬레이터를 연다(change.slotIndex · grade · point, 시뮬레이터의
//   Edits.core와 같은 모양). 열린 뒤 흔들림 0.
// - 크라켄 점수가 낮아지는 줄(Δk < 0)은 대상 아래에 한 줄 설명이 있고, 점수 칸은 빼기표 하나('−449.83',
//   '+-449.83'이 아님). 오르는 줄에는 설명이 없다.
// 목 '스펙업코어': 테스트 코어(0번, 유물 14P) 줄 둘 — 15P(+4.74, Δk +120.50), 16P(+9.21, Δk −449.83), 비용 모름.
import { test, expect, characterPath, expectNoHorizontalOverflow } from "../support/fixtures.mjs";
import { shiftMark, shiftsSince, watchShifts } from "../support/shifts.mjs";

const NAME = "스펙업코어";
const DROP = "이 단계에서 크라켄 점수가 보는 빌드가 바뀌어 점수가 낮아져요.";
const listTable = (page) => page.getByRole("table", { name: /스펙업 후보/ });
const simulateRequest = (page) =>
  page.waitForRequest((r) => r.url().includes("/api/combat-power/simulate") && r.method() === "POST");

/** The two core rows share a target, so 16P folds under 15P (#26): open every group first. */
async function expandAll(page) {
  const table = listTable(page);
  await table.locator("tbody tr").first().waitFor();
  const more = table.getByRole("button", { name: /^자세히 · 다른 단계/ });
  for (let i = 0; i < 20 && (await more.count()) > 0; i += 1) await more.first().click();
  await expect(more).toHaveCount(0);
}

for (const width of [320, 1280]) {
  test(`${width}: 코어 줄 '적용해 보기'는 그 코어를 목표 포인트로 바꿔 시뮬레이터를 연다 · 흔들림 0 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    // The 효율 list (a dealer's tab opens on 추천 순서 while SPEC_UP_PATH is on).
    await page.goto(`${characterPath(NAME, "specup")}&sort=EFFICIENCY`);
    const table = listTable(page);
    await expandAll(page);
    const link = table.getByRole("link", { name: "테스트 코어 유물 15P 시뮬레이터에서 적용해 보기" });
    await expect(link).toHaveCount(1);
    await expect(table.getByRole("link", { name: "테스트 코어 유물 16P 시뮬레이터에서 적용해 보기" })).toHaveCount(1);
    const asked = simulateRequest(page);
    await link.click();
    const body = (await asked).postDataJSON();
    const mark = await shiftMark(page);
    expect(body).toEqual({ characterName: NAME, changes: [{ kind: "ARK_GRID_CORE", slotIndex: 0, grade: "유물", point: 15 }] });
    const tabs = page.getByRole("navigation", { name: "캐릭터 정보 탭" });
    await expect(tabs.getByRole("link", { name: "시뮬레이터", exact: true })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("combobox", { name: "테스트 코어 포인트" })).toHaveText("15");
    await page.waitForTimeout(500);
    const { all, moved } = await shiftsSince(page, mark);
    expect(all, `흔들림 (${moved})`).toBe(0);
    await expectNoHorizontalOverflow(page);
  });

  test(`${width}: 크라켄 점수가 낮아지는 코어 줄은 '−449.83'과 한 줄 설명, 오르는 줄은 설명 없음 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${characterPath(NAME, "specup")}&sort=KRAKEN`);
    const table = listTable(page);
    await expandAll(page);
    const drop = table.locator("tbody tr").filter({ hasText: "유물 16P" });
    const rise = table.locator("tbody tr").filter({ hasText: "유물 15P" });
    await expect(drop).toHaveCount(1);
    // Seen under the target (aria-hidden there), read once with the score (a hidden copy in the score cell).
    const seen = drop.locator('[data-cell="target"]').getByText(DROP, { exact: true });
    await expect(seen).toBeVisible();
    await expect(seen).toHaveAttribute("aria-hidden", "true");
    await expect(drop.locator('[data-cell="gain"]')).toHaveText(`−449.83 ${DROP}`);
    // Not part of the row header's name (it would be read again on every cell of the row).
    await expect(drop.getByRole("rowheader")).not.toHaveAccessibleName(/빌드가 바뀌어/);
    await expect(rise.locator('[data-cell="gain"]')).toHaveText("+120.50");
    await expect(rise.getByText(DROP, { exact: true })).toHaveCount(0);
    // One minus sign on every negative score, never '+-' or '+−'.
    await expect(table).not.toContainText("+-");
    await expect(table).not.toContainText("+−");
    // Wrapped inside the row, never cut (320 card too).
    const fit = await seen.evaluate((el) => {
      const style = getComputedStyle(el);
      return el.scrollWidth <= el.clientWidth + 1 && style.textOverflow !== "ellipsis" && style.whiteSpace !== "nowrap";
    });
    expect(fit, "설명은 줄바꿈, 말줄임 없음").toBe(true);
    if (width === 320) await expectNoHorizontalOverflow(page);
  });

  // api #1261 (PM 총괄 12-01): a core row priced by the gem swap shows its expected 페온 under the gold, one decimal with a
  // trailing zero dropped; the basis once under the table; the rows stay unranked; nothing moves once drawn.
  test(`${width}: 코어 젬 교체 비용 줄은 골드 아래 '페온 약 N개 별도'(24.5 · 24), 근거 한 번, 흔들림 0 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await page.goto(`${characterPath(NAME, "specup")}&sort=EFFICIENCY`);
    const table = listTable(page);
    await expandAll(page);
    const mark = await shiftMark(page);
    const at15 = table.locator("tbody tr").filter({ hasText: "유물 15P" });
    const at16 = table.locator("tbody tr").filter({ hasText: "유물 16P" });
    await expect(at15.locator('[data-cell="cost"]')).toContainText("123만 4,567G");
    await expect(at15.locator('[data-cell="cost"]').getByText("페온 약 24.5개 별도", { exact: true })).toBeVisible();
    await expect(at16.locator('[data-cell="cost"]').getByText("페온 약 24개 별도", { exact: true })).toBeVisible();
    // The real cell is three lines (PM-프론트 #2190 review): gold, the 페온 line, then the gem price time (the api always
    // sends it on these costs). All inside the cell, each line whole, at 320 too.
    const cost = at15.locator('[data-cell="cost"]');
    await expect(cost.locator("small")).toHaveCount(2);
    await expect(cost.locator("small").nth(0)).toHaveText("페온 약 24.5개 별도");
    await expect(cost.locator("small").nth(1)).toHaveText(/시세$/);
    const fit = await cost.evaluate((cell) => {
      const box = cell.getBoundingClientRect();
      const lines = [...cell.querySelectorAll("small")].map((s) => s.getBoundingClientRect());
      return {
        inside: lines.every((l) => l.left >= box.left - 0.5 && l.right <= box.right + 0.5),
        uncut: cell.scrollWidth <= cell.clientWidth + 1,
        ordered: lines.length === 2 && lines[0].bottom <= lines[1].top + 0.5,
      };
    });
    expect(fit, "비용 칸 세 줄이 칸 안에, 잘리지 않고, 차례대로").toEqual({ inside: true, uncut: true, ordered: true });
    // Unranked: no per-gold figure on these rows.
    await expect(at15.locator('[data-cell="eff"]')).not.toContainText(/\d/);
    // The basis once, under the table (both rows share the code).
    await expect(page.getByText(/^젬을 사서 가공해 이 포인트를 맞출 기대 비용/)).toHaveCount(1);
    // Other rows have no 페온 line.
    await expect(table.getByText(/^페온 약/)).toHaveCount(2);
    await page.waitForTimeout(500);
    const { all, moved } = await shiftsSince(page, mark);
    expect(all, `흔들림 (${moved})`).toBe(0);
    if (width === 320) await expectNoHorizontalOverflow(page);
  });

  // #2182 P3 (PM 총괄 12-01): a change (ΔCP, Δk) reads '+' up and '−' (U+2212) down; a rate (per gold, %) stays unsigned
  // when positive, as before, and reads '−' when negative. The mock's sign row goes down in every figure.
  test(`${width}: 변화는 '+' · '−', 비율은 양수 부호 없음 · 음수 '−', '+-'나 ASCII '-' 없음 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const cellsOf = (table) =>
      table.locator('tbody tr [data-cell="gain"], tbody tr [data-cell="eff"]').evaluateAll((cells) => cells.map((c) => c.textContent.trim()));
    const byGain = (table, text) => table.locator("tbody tr").filter({ has: page.locator('[data-cell="gain"]', { hasText: text }) });

    await page.goto(`${characterPath(NAME, "specup")}&sort=EFFICIENCY`);
    let table = listTable(page);
    await expandAll(page);
    let sign = byGain(table, "−3.21");
    await expect(sign).toHaveCount(1);
    await expect(sign.locator('[data-cell="gain"]')).toHaveText("−3.21 (−0.050%)");
    await expect(sign.locator('[data-cell="eff"]')).toHaveText("−0.42");
    // A rising row: its change has '+', its rate and percent have no sign.
    const first = table.locator("tbody tr").first();
    await expect(first.locator('[data-cell="gain"]')).toHaveText(/^\+[\d,]+\.\d\d \([\d.]+%\)$/);
    await expect(first.locator('[data-cell="eff"]')).toHaveText(/^[\d,]+\.\d\d$/);
    for (const text of await cellsOf(table)) {
      expect(text, `부호: ${text}`).not.toMatch(/\+[-−]|(^|[\s(])-\d/);
    }

    await page.goto(`${characterPath(NAME, "specup")}&sort=KRAKEN`);
    table = listTable(page);
    await expandAll(page);
    sign = byGain(table, "−12.34");
    await expect(sign).toHaveCount(1);
    await expect(sign.locator('[data-cell="gain"]')).toHaveText(`−12.34 ${DROP}`);
    await expect(sign.locator('[data-cell="eff"]')).toHaveText("−1.50");
    await expect(byGain(table, "+120.50")).toHaveCount(1);
    // A positive 10만G당 rate has no '+'.
    await expect(table.locator("tbody tr").first().locator('[data-cell="eff"]')).toHaveText(/^[\d,]+\.\d\d$/);
    for (const text of await cellsOf(table)) {
      expect(text, `부호: ${text}`).not.toMatch(/\+[-−]|(^|[\s(])-\d/);
    }
  });
}
