// 회귀(PM 총괄 12-04, QA C-5): 계산 서버의 캐릭터 사본이 만료되면(404 CHARACTER_NOT_CACHED) 시뮬레이터는 '바뀌었어요'(409)가
// 아니라 '받은 지 오래되었어요'를 보인다. 저절로 다시 읽지 않고(공식 호출은 사용자가 누를 때만), '다시 불러오기'를 누르면 캐릭터를
// 다시 받아 같은 변경을 다시 계산한다(바꾼 값은 그대로).
import { test, expect, characterPath } from "../support/fixtures.mjs";

const OPEN = "방어구문열림";
const CHANGE = { kind: "EQUIPMENT_ADVANCED_REFINE", index: 1, level: 11 };
const tab = `${characterPath(OPEN, "simulator")}&try=${encodeURIComponent(JSON.stringify(CHANGE))}`;
const NOT_CACHED = { ok: false, error: { code: "CHARACTER_NOT_CACHED", status: 404 } };
const characterRead = (r) => r.url().includes("/api/characters?") && r.method() === "GET";
const simulate = (r) => r.url().includes("/api/combat-power/simulate") && r.method() === "POST";

for (const width of [320, 1280])
  test(`${width}: 사본 만료(404)는 자기 문구, 저절로 다시 읽지 않고 단추가 캐릭터를 다시 받아 계산 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    // The backend's copy is gone until the character is read again.
    let gone = true;
    const reads = [];
    page.on("request", (r) => characterRead(r) && reads.push(r.url()));
    await page.route("**/api/combat-power/simulate", async (route) =>
      gone ? route.fulfill({ status: 404, json: NOT_CACHED }) : route.continue(),
    );
    await page.route("**/api/characters?*", async (route) => {
      gone = false;
      await route.continue();
    });
    await page.goto(tab);
    const line = page.getByRole("alert").filter({ hasText: "캐릭터 정보를 받은 지 오래되었어요" });
    await expect(line).toBeVisible({ timeout: 15_000 });
    await expect(line).toContainText("다시 불러오기를 누르면 캐릭터 정보를 다시 받아 계산해요.");
    await expect(page.getByText("캐릭터 정보가 바뀌었어요")).toHaveCount(0);
    // Nothing is read again by itself.
    await page.waitForTimeout(2_000);
    expect(reads).toEqual([]);
    const read = page.waitForRequest(characterRead);
    const asked = page.waitForRequest(simulate);
    await page.getByRole("button", { name: "다시 불러오기" }).click();
    await read;
    expect((await asked).postDataJSON()).toEqual({ characterName: OPEN, changes: [CHANGE] });
    await expect(line).toHaveCount(0);
    expect(reads).toHaveLength(1);
    // The edit is kept and computed.
    await expect(page.getByRole("combobox", { name: "투구 상급 재련 단계" })).toHaveText("11");
    await expect(page.getByRole("alert").filter({ hasText: /계산하지 못했어요|오래되었어요/ })).toHaveCount(0);
  });
