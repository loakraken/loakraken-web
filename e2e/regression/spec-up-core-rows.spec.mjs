// 스펙업 목록의 아크 그리드 코어 줄(api #1259, PM 총괄 12-01):
// - '적용해 보기'는 그 코어를 줄의 목표 포인트로 바꿔 시뮬레이터를 연다(change.slotIndex · grade · point, 시뮬레이터의
//   Edits.core와 같은 모양). 열린 뒤 흔들림 0.
// - 크라켄 점수가 낮아지는 줄(Δk < 0)은 대상 아래에 한 줄 설명이 있고, 점수 칸은 빼기표 하나('−449.83',
//   '+-449.83'이 아님). 오르는 줄에는 설명이 없다.
// - 젬 교체로 값을 매긴 줄(CORE_GEM_SWAP_EXPECTED, api #1267): 대상 아래 api의 문장(coreGemSwap.label), '적용해 보기' 없음
//   (여러 젬 결과의 기대값), 크라켄 점수가 낮아져도 빌드 설명 없음(바뀌는 젬 옵션 때문일 수 있음, PM 총괄 12-02).
// 목 '스펙업코어': 테스트 코어(0번, 유물 14P) — 15P · 16P는 비용 모름(적용해 보기 있음, Δk +120.50 · −449.83),
// 17P · 18P는 젬 교체(골드 · 페온 · 시세 시각, 17P Δk −30.25, 18P Δk 없음).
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
    const at17 = table.locator("tbody tr").filter({ hasText: "유물 17P" });
    const at18 = table.locator("tbody tr").filter({ hasText: "유물 18P" });
    await expect(at17.locator('[data-cell="cost"]')).toContainText("123만 4,567G");
    await expect(at17.locator('[data-cell="cost"]').getByText("페온 약 24.5개 별도", { exact: true })).toBeVisible();
    await expect(at18.locator('[data-cell="cost"]').getByText("페온 약 24개 별도", { exact: true })).toBeVisible();
    // The real cell is three lines (PM-프론트 #2190 review): gold, the 페온 line, then the gem price time (the api always
    // sends it on these costs). All inside the cell, each line whole, at 320 too.
    const cost = at17.locator('[data-cell="cost"]');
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
    // api #1267: a swap with ΔCP > 0 is ranked (its per-gold as sent), one with ΔCP ≤ 0 has no figure.
    await expect(at17.locator('[data-cell="eff"]')).toHaveText("0.10");
    await expect(at18.locator('[data-cell="eff"]')).not.toContainText(/\d/);
    // The basis once, under the table (both swap rows share the code).
    await expect(page.getByText(/^젬 하나를 사서 가공해 바꿔 이 포인트를 맞출 때의 기대 비용/)).toHaveCount(1);
    // Other rows have no 페온 line.
    await expect(table.getByText(/^페온 약/)).toHaveCount(2);
    await page.waitForTimeout(500);
    const { all, moved } = await shiftsSince(page, mark);
    expect(all, `흔들림 (${moved})`).toBe(0);
    if (width === 320) await expectNoHorizontalOverflow(page);
  });

  // api #1267 (PM 총괄 12-02): a row priced by a gem swap says which swap under its target (the api's sentence), has no
  // '적용해 보기' (change null: an expected value over many gem outcomes), and a 크라켄 점수 drop there gets no build-switch
  // line (it can come from the swapped gem's options). Unpriced core rows keep the button and the line.
  test(`${width}: 젬 교체 줄은 대상 아래 '2번 젬을 영웅 안정 젬으로 바꿀 때', 적용해 보기 · 빌드 설명 없음 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await page.goto(`${characterPath(NAME, "specup")}&sort=EFFICIENCY`);
    let table = listTable(page);
    await expandAll(page);
    const mark = await shiftMark(page);
    const row = (p) => table.locator("tbody tr").filter({ hasText: `유물 ${p}P` });
    await expect(row(17).locator('[data-cell="target"]').getByText("2번 젬을 영웅 안정 젬으로 바꿀 때", { exact: true })).toBeVisible();
    await expect(row(18).locator('[data-cell="target"]').getByText("1번 젬을 희귀 견고 젬으로 바꿀 때", { exact: true })).toBeVisible();
    // The sentence names the row, so it is part of the row header (read with the target).
    await expect(row(17).getByRole("rowheader")).toHaveAccessibleName(/2번 젬을 영웅 안정 젬으로 바꿀 때/);
    for (const p of [17, 18]) await expect(row(p).getByRole("link", { name: /적용해 보기/ })).toHaveCount(0);
    for (const p of [15, 16]) await expect(row(p).getByRole("link", { name: /적용해 보기/ })).toHaveCount(1);
    // Unpriced rows have no swap sentence.
    await expect(row(15).getByText(/젬으로 바꿀 때$/)).toHaveCount(0);
    const fit = await row(17).locator('[data-cell="target"]').getByText("2번 젬을 영웅 안정 젬으로 바꿀 때", { exact: true }).evaluate((el) => {
      const style = getComputedStyle(el);
      return el.scrollWidth <= el.clientWidth + 1 && style.textOverflow !== "ellipsis" && style.whiteSpace !== "nowrap";
    });
    expect(fit, "문장은 줄바꿈, 말줄임 없음").toBe(true);
    await page.waitForTimeout(500);
    const { all, moved } = await shiftsSince(page, mark);
    expect(all, `흔들림 (${moved})`).toBe(0);
    if (width === 320) await expectNoHorizontalOverflow(page);

    // The 크라켄 list: the swap row's drop reads '−30.25' with no build-switch line (seen or read); the unpriced row's
    // drop keeps it; the swap row the api could not score folds with the api's sentence.
    await page.goto(`${characterPath(NAME, "specup")}&sort=KRAKEN`);
    table = listTable(page);
    await expandAll(page);
    await expect(row(17).locator('[data-cell="gain"]')).toHaveText("−30.25");
    await expect(row(17).getByText(DROP, { exact: true })).toHaveCount(0);
    await expect(row(16).locator('[data-cell="target"]').getByText(DROP, { exact: true })).toBeVisible();
    await expect(table.locator("tbody tr").filter({ hasText: "유물 18P" })).toHaveCount(0);
    await expect(page.getByText("젬 교체의 크라켄 점수 변화는 셀 수 없어 매기지 않았어요.").first()).toBeAttached();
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
