// 재련 한꺼번에는 방어구 문(ARMOR_CP_SIM)을 따른다: 이 서버는 문이 닫혀 있어 무기 재련 하나만 열리므로 한꺼번에 줄이 없다.
import { test, expect, gotoReady } from "../support/fixtures.mjs";

test("방어구 문이 닫히면 열린 부위가 무기 하나라 재련 한꺼번에가 없다", async ({ page }) => {
  await gotoReady(page, `/tools/combat-power?character=${encodeURIComponent("방어구문열림")}`);
  await expect(page.getByRole("combobox", { name: "무기 재련 단계" })).toBeVisible();
  await expect(page.getByRole("group", { name: "재련 한꺼번에" })).toHaveCount(0);
});
