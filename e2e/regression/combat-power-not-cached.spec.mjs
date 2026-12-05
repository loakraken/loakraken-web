// 회귀(PM 총괄 12-04, QA C-5): 계산 서버의 캐릭터 사본이 만료되면(404 CHARACTER_NOT_CACHED) 시뮬레이터는 '바뀌었어요'(409)가
// 아니라 '받은 지 오래되었어요'를 보인다. 저절로 다시 읽지 않고(공식 호출은 사용자가 누를 때만), '다시 불러오기'를 누르면 캐릭터를
// 다시 받아 같은 변경을 다시 계산한다(바꾼 값은 그대로).
import { test, expect, characterPath, chooseOption } from "../support/fixtures.mjs";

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

// 계산 검증 FAIL on 704fbcbd (P0): after a re-read that brings NEW data, the band showed the old data's answer (dimmed)
// beside the '새로 갱신됐어요' line for 36–265 ms. Every frame is recorded: the old number never shows, nor that line;
// '—' holds until this data's own answer. And (PM 총괄 · PM-프론트 12-04) an edit the new data no longer has is not
// dropped silently: a held line in the notice slot says so until the next edit, and nothing is asked with it.
const NEW_AT = "2026-10-05T00:00:00Z";
const REFINE = "투구 상급 재련 단계";
const bandValue = (page) => page.locator('section[aria-labelledby="cp-result"] > p').nth(1);

/** Records every frame's band text (and whether the outdated line or the 409 copy is on screen) until stopped. */
const recordFrames = (page) =>
  page.evaluate(() => {
    window.__frames = [];
    window.__stopFrames = false;
    const loop = () => {
      const band = document.querySelector('section[aria-labelledby="cp-result"]');
      const body = document.body.textContent ?? "";
      window.__frames.push(
        `${band?.textContent ?? ""}${body.includes("새로 갱신됐어요") ? " |OUTDATED" : ""}${body.includes("캐릭터 정보가 바뀌었어요") ? " |409" : ""}`,
      );
      if (!window.__stopFrames) requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });
const stopFrames = (page) =>
  page.evaluate(() => {
    window.__stopFrames = true;
    return window.__frames;
  });

const SAVED = "입력을 저장했어요(";
/**
 * The character's copy runs out after a first answer: the next edit answers 404, and 다시 불러오기 reads the character
 * again — NEW data (`fetchedAt` NEW_AT, the 투구 상급 재련 `worn` when given), answers on it held 800 ms and 500 higher.
 */
async function expiredAfterAnswer(page, worn, { pinFirst = false, pinnedGone = false, saveFirst = false } = {}) {
  const state = { phase: "ok", asked: [] };
  await page.route("**/api/combat-power/simulate", async (route) => {
    if (state.phase === "gone") return route.fulfill({ status: 404, json: NOT_CACHED });
    if (state.phase !== "new") return route.continue();
    const body = route.request().postDataJSON();
    state.asked.push(body);
    // The pinned edits (level 11) point at a target the new data no longer has.
    if (pinnedGone && body.changes.some((change) => change.level === 11))
      return route.fulfill({ status: 409, json: { ok: false, error: { code: "CHANGE_TARGET_NOT_FOUND", status: 409 } } });
    const response = await route.fetch();
    const json = await response.json();
    const d = json.envelope.data;
    d.fetchedAt = NEW_AT;
    if (d.after != null) d.after += 500;
    if (d.delta != null) d.delta += 500;
    await new Promise((done) => setTimeout(done, 800));
    await route.fulfill({ response, json });
  });
  await page.route("**/api/characters?*", async (route) => {
    if (state.phase !== "gone") return route.continue();
    const response = await route.fetch();
    const json = await response.json();
    json.envelope.data.fetchedAt = NEW_AT;
    if (worn != null) json.envelope.data.loadout.equipment.find((item) => item.type === "투구").detail.advancedRefineLevel = worn;
    state.phase = "new";
    await route.fulfill({ response, json });
  });
  const first = page.waitForResponse((r) => simulate(r.request()) && r.ok());
  await page.goto(tab);
  await first;
  await expect(bandValue(page)).not.toHaveText("—");
  const old = (await bandValue(page).textContent()).trim();
  if (saveFirst) {
    await page.getByRole("button", { name: "입력 저장" }).click();
    await expect(page.getByRole("status").filter({ hasText: SAVED })).toBeVisible();
  }
  if (pinFirst) await page.getByRole("button", { name: "이 상태 고정" }).click();
  state.phase = "gone";
  await chooseOption(page, page.getByRole("combobox", { name: REFINE }), "12");
  await expect(page.getByRole("alert").filter({ hasText: "캐릭터 정보를 받은 지 오래되었어요" })).toBeVisible({ timeout: 15_000 });
  return { state, old };
}

for (const width of [320, 1280])
  test(`${width}: 새 정보로 다시 받으면 옛 정보의 값은 한 프레임도 보이지 않고 '—' 뒤에 새 값 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const { state, old } = await expiredAfterAnswer(page);
    await recordFrames(page);
    const answered = page.waitForResponse((r) => simulate(r.request()) && r.ok());
    await page.getByRole("button", { name: "다시 불러오기" }).click();
    await answered;
    await expect(bandValue(page)).not.toHaveText("—");
    await expect(bandValue(page)).not.toHaveText(old);
    const frames = await stopFrames(page);
    expect(state.asked.map((body) => body.changes)).toEqual([[{ ...CHANGE, level: 12 }]]);
    expect(frames.filter((f) => f.includes(old)), "옛 정보의 값이 보인 프레임").toEqual([]);
    expect(frames.filter((f) => f.includes("|OUTDATED")), "'새로 갱신됐어요'가 보인 프레임").toEqual([]);
    // The held state was drawn between (the answer is held 800 ms).
    expect(frames.some((f) => f.includes("—")), "'—' 프레임").toBe(true);
  });

for (const width of [320, 1280])
  test(`${width}: 다시 받은 정보에 바꾼 대상이 없으면 409 없이 '바꾼 항목 1개를 뺐어요'가 다음 수정까지 남는다 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const { state } = await expiredAfterAnswer(page, 12);
    await recordFrames(page);
    const read = page.waitForResponse((r) => r.url().includes("/api/characters?"));
    await page.getByRole("button", { name: "다시 불러오기" }).click();
    await read;
    const said = page.getByRole("status").filter({ hasText: "캐릭터 정보가 바뀌어 바꾼 항목 1개를 뺐어요." });
    await expect(said).toBeVisible();
    // Every edit dropped: said once, in the room the old rows keep (not blank), not also in the notice slot.
    await expect(page.getByText("캐릭터 정보가 바뀌어 바꾼 항목 1개를 뺐어요.", { exact: true })).toHaveCount(1);
    // Held, not a flash; and the dropped edit is never asked on the new data.
    await page.waitForTimeout(1_000);
    await expect(said).toBeVisible();
    const frames = await stopFrames(page);
    expect(frames.filter((f) => f.includes("|409")), "409 문구가 보인 프레임").toEqual([]);
    expect(state.asked).toEqual([]);
    // The next edit clears it.
    await chooseOption(page, page.getByRole("combobox", { name: REFINE }), "13");
    await expect(said).toHaveCount(0);
  });
// PM-프론트 on #2306: the pinned answer is 409 after a re-read (a pinned edit's target is gone): the pin line keeps '—'
// and the held notice slot says why and points to 고정 풀기 — never a bare '—'. Gone once the pin is let go.
const PIN_GONE = "고정한 상태의 바꾼 항목이 지금 캐릭터 정보에 없어 비교할 수 없어요. ‘고정 풀기’를 누른 뒤 다시 고정해 주세요.";
for (const width of [320, 1280])
  test(`${width}: 고정한 상태의 대상이 다시 받은 정보에 없으면 '—' 옆에 이유와 고정 풀기 안내 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await expiredAfterAnswer(page, undefined, { pinFirst: true, pinnedGone: true });
    const pinned = page.waitForResponse((r) => simulate(r.request()) && r.status() === 409);
    await page.getByRole("button", { name: "다시 불러오기" }).click();
    await pinned;
    const band = page.locator('section[aria-labelledby="cp-result"]');
    await expect(band).toContainText("고정한 상태보다 —");
    const said = page.getByRole("status").filter({ hasText: PIN_GONE });
    await expect(said).toBeVisible();
    await page.waitForTimeout(500);
    await expect(said).toBeVisible();
    await page.getByRole("button", { name: "고정 풀기" }).click();
    await expect(said).toHaveCount(0);
  });
// PM-프론트 nit on #2318: an older 저장 notice gives way to the reason when it first shows, and a 저장 pressed while the
// reason shows is not silent — its own notice takes the slot (the reason was hiding it before). PM-프론트 on #2393: it
// hands the slot back to the reason after 5 s and at the next edit (never a bare '—' for long), and the same words
// said again in one minute change (a no-break space), so the status line reads them again. Codex P3 on #2393: the
// page's clock is the test's from the saves on, so the edit is seen giving the slot back with no time passing, the
// 5 s is exactly 5 s, and the two saves are surely in one minute.
for (const width of [320, 1280])
  test(`${width}: 고정 이유가 보일 때 누른 입력 저장도 저장했다고 알리고, 그 전의 저장 알림은 이유에 자리를 내준다 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.clock.install();
    await expiredAfterAnswer(page, undefined, { pinFirst: true, pinnedGone: true, saveFirst: true });
    const pinned = page.waitForResponse((r) => simulate(r.request()) && r.status() === 409);
    await page.getByRole("button", { name: "다시 불러오기" }).click();
    await pinned;
    const status = page.getByRole("status").filter({ hasText: /고정한 상태의 바꾼 항목|입력을 저장했어요/ });
    await expect(status).toHaveText(PIN_GONE);
    // From here the page's time moves only when the test moves it (timers, frames, Date). The two saves are 1 s apart
    // and must share a minute: past :58, the clock starts just after the next minute instead.
    const at = await page.evaluate(() => {
      const t = Date.now() + 500;
      return new Date(t).getSeconds() >= 58 ? Math.ceil(t / 60_000) * 60_000 + 500 : t;
    });
    await page.clock.pauseAt(at);
    const save = page.getByRole("button", { name: "입력 저장" });
    await save.click();
    await expect(status).toContainText(SAVED);
    await expect(status).not.toContainText("고정한 상태의 바꾼 항목");
    const first = await status.textContent();
    // 1 s later, same minute, same words: a no-break space added, nothing else.
    await page.clock.runFor(1_000);
    await save.click();
    await expect.poll(() => status.textContent()).toBe(`${first}\u00a0`);
    // The slot goes back to the reason 5 s after the LAST notice (the second save starts the 5 s again: a timer left
    // from the first save would end 4 s from here), not before.
    await page.clock.runFor(4_900);
    await expect(status).toContainText(SAVED);
    await page.clock.runFor(100);
    await expect(status).toHaveText(PIN_GONE);
    // An edit gives the slot back at once. The list's open and close run on frames, so the test moves them 0.3 s each
    // (0.6 s in all, far from the 5 s): the timer cannot be what brings the reason.
    await save.click();
    await expect(status).toContainText(SAVED);
    await page.getByRole("combobox", { name: REFINE }).click();
    await page.clock.runFor(300);
    await expect(status).toContainText(SAVED);
    await page.getByRole("option", { name: "13", exact: true }).click();
    await expect(status).toHaveText(PIN_GONE);
    await page.clock.runFor(300);
    await expect(page.getByRole("listbox")).toHaveCount(0);
    // 이전 / 다음 / 초기화 too, with no time passing at all.
    const history = page.getByRole("toolbar", { name: "입력 기록" });
    for (const name of ["이전", "다음", "초기화"]) {
      await save.click();
      await expect(status).toContainText(SAVED);
      await history.getByRole("button", { name }).click();
      await expect(status, name).toHaveText(PIN_GONE);
    }
  });
