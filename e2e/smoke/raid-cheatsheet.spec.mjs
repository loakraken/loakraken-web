// 레이드 컨닝페이퍼(/tools/raid-cheatsheet, 체크리스트 N20). 데이터는
// lib/tools/data/raid-cheatsheet.json, 화면에는 출처 없이 기준 시점만.
import { test, expect, gotoReady, expectNoHorizontalOverflow, chooseOption } from "../support/fixtures.mjs";
import { blockedPattern, loadBlockedTerms } from "../../scripts/blocked-terms.mjs";

// Source wording, plus the shared name list when one is set (CI secret or the
// local file; the list itself is never in this repository).
const listed = blockedPattern(loadBlockedTerms().terms.filter((t) => t.kind === "site"));
const SOURCE_TEXT = new RegExp(["출처", listed?.source].filter(Boolean).join("|"), "i");

test.describe("레이드 컨닝페이퍼 @smoke", () => {
  test("레이드·난이도·관문을 고르면 패턴의 동작·대응·줄 구간을 보여 준다", async ({ page }) => {
    await gotoReady(page, "/tools/raid-cheatsheet");
    await expect(page.getByRole("heading", { level: 1, name: "레이드 컨닝페이퍼" })).toBeVisible();
    await chooseOption(page, page.getByRole("combobox", { name: "레이드" }), "고통의 마녀, 세르카");
    const gate = page.getByRole("region", { name: "1관문 · 세르카" });
    await expect(gate).toContainText("체스판");
    await expect(gate).toContainText("235줄");
    await page.getByRole("radio", { name: "2관문" }).click();
    await expect(page.getByRole("region", { name: "2관문 · 세르카" })).toContainText("285줄");
    await expect(page.getByText(SOURCE_TEXT)).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
  });

  test("줄 정보가 없는 패턴은 숫자 없이 '줄 구간 정보 없음', 줄이 알려진 기믹은 그 줄이다", async ({ page }) => {
    await gotoReady(page, "/tools/raid-cheatsheet");
    await chooseOption(page, page.getByRole("combobox", { name: "레이드" }), "죽음의 계율자, 벨가르딘");
    await page.getByRole("radio", { name: "2관문" }).click();
    const gate = page.getByRole("region", { name: "2관문 · 페투스 안 크라그마" });
    // 13 통상 · 잡기 patterns: no number. Each of the 4 gimmicks: its own line in its own row.
    await expect(gate.getByText("줄 구간 정보 없음")).toHaveCount(13);
    for (const [name, line] of [
      ["촉수 네 개 처리", "360줄"],
      ["장로 처리", "320줄"],
      ["280줄 저스트 가드", "280줄"],
      ["200줄 무력화", "200줄"],
    ]) {
      const row = gate.getByRole("listitem").filter({ has: page.getByRole("heading", { level: 3, name, exact: true }) });
      await expect(row).not.toContainText("줄 구간 정보 없음");
      // The phase label and the line label both read it.
      await expect(row.getByText(line, { exact: true })).toHaveCount(2);
    }
  });
});
