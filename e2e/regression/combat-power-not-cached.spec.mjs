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
    const failed = page.waitForResponse((r) => simulate(r.request()) && r.status() === 404);
    await page.goto(tab);
    const line = page.getByRole("alert").filter({ hasText: "캐릭터 정보를 받은 지 오래되었어요" });
    await expect(line).toBeVisible({ timeout: 15_000 });
    await expect(line).toContainText("다시 불러오기를 누르면 캐릭터 정보를 다시 받아 계산해요.");
    await expect(page.getByText("캐릭터 정보가 바뀌었어요")).toHaveCount(0);
    // Nothing is read again by itself: none after the 404 has landed and the line is drawn (a short settle).
    await failed;
    await page.waitForTimeout(500);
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

// PM-프론트 on #2306: the gem ranking card (GEM_RANKING on in e2e) has its own 다시 불러오기 for the same 404 — its
// failure line had no way to act on it (no edits, so no simulator failure line either).
const RANKING = "/api/combat-power/gem-ranking";
const rankingPath = `/tools/combat-power?character=${encodeURIComponent("전투력젬바꿈")}`;
for (const width of [320, 1280])
  test(`${width}: 젬 가공 순위도 사본 만료(404)면 카드의 다시 불러오기가 캐릭터를 다시 받아 순위를 다시 묻는다 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    let failures = 0;
    const reads = [];
    const asked = [];
    page.on("request", (r) => new URL(r.url()).pathname === RANKING && asked.push(r.postDataJSON()));
    await page.route((url) => url.pathname === RANKING, async (route) => {
      // Gone until the character is read again after the first failure.
      if (reads.length === 0) {
        failures += 1;
        return route.fulfill({ status: 404, json: NOT_CACHED });
      }
      return route.continue();
    });
    await page.route("**/api/characters?*", async (route) => {
      if (failures > 0) reads.push(route.request().url());
      await route.continue();
    });
    await page.goto(rankingPath);
    const card = page.getByRole("region", { name: "젬 가공 순위" });
    await expect(card).toBeVisible();
    const failed = page.waitForResponse((r) => new URL(r.url()).pathname === RANKING && r.status() === 404);
    await card.getByRole("button", { name: "순위 계산" }).click();
    await failed;
    const line = card.getByRole("alert").filter({ hasText: "캐릭터 정보를 받은 지 오래되었어요" });
    await expect(line).toContainText("다시 불러오기를 누르면 캐릭터 정보를 다시 받아 계산해요.");
    // Nothing is read again by itself.
    await page.waitForTimeout(500);
    expect(reads).toEqual([]);
    expect(asked).toHaveLength(1);
    const again = page.waitForRequest((r) => new URL(r.url()).pathname === RANKING);
    await card.getByRole("button", { name: "다시 불러오기" }).click();
    expect((await again).postDataJSON()).toEqual(asked[0]);
    expect(reads).toHaveLength(1);
    await expect(card.getByRole("list", { name: "젬마다 가장 좋은 가공 방법" }).locator(":scope > li")).toHaveCount(4);
    await expect(line).toHaveCount(0);
    await expect(card.getByRole("button", { name: "다시 불러오기" })).toHaveCount(0);
    expect(asked).toHaveLength(2);
  });
