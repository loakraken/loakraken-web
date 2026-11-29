// 전투력 시뮬레이터 아바타 등급(api #1169, AVATAR_GRADE). api 스위치(combat-power-sim.avatar-grade.enabled)가 꺼져 있으면
// 선택지의 avatarParts · avatarTargetGrades가 빈 목록이라 카드도 자리도 없고 AVATAR_GRADE 요청도 나가지 않는다. 켜지면 부위별
// 지금 등급과 바꿀 등급(전설 · 영웅 · 없음), '모두'는 ALL 하나로 보낸다. 웹이 모르는 등급은 코드 대신 '다른 등급'.
// 목 '아바타등급': 무기 덧입기만(없음) · 머리 웹이 모르는 등급 · 상의 전설 · 하의 희귀. 목의 선택지는 꺼진 상태라, 켠 다리는
// 화면이 받는 선택지 응답에 두 목록을 더한다(이름 없이 열고 이름을 넣어, 선택지를 화면이 받게).
import { test, expect, gotoReady, expectNoHorizontalOverflow, chooseOption } from "../support/fixtures.mjs";
import { shiftsSince, watchShifts } from "../support/shifts.mjs";

const NAME = "아바타등급";
const simulate = (r) => r.url().includes("/api/combat-power/simulate") && r.method() === "POST";
const PARTS = ["WEAPON", "HEAD", "TOP", "BOTTOM", "ALL"];
const TARGETS = ["LEGENDARY", "HERO", "NONE"];

/** The api with its switch on: the options answer offers the parts and the target grades. */
async function switchOn(page) {
  await page.route("**/api/combat-power/options", async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    json.envelope.data.avatarParts = PARTS;
    json.envelope.data.avatarTargetGrades = TARGETS;
    await route.fulfill({ response, json });
  });
}

/** Opens the simulator with no name (so the options come from the screen) and loads one. */
async function load(page, name) {
  await gotoReady(page, "/tools/combat-power");
  await page.getByRole("textbox", { name: "캐릭터 이름" }).fill(name);
  await page.getByRole("button", { name: "불러오기" }).click();
}

/** Every point of the 44 × 44 square round the control's centre lands on it (tap-targets-320's check). */
async function expectTap44(locator) {
  await locator.evaluate((el) => el.scrollIntoView({ block: "center", inline: "center" }));
  const misses = await locator.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const out = [];
    for (const dx of [-21, -10, 0, 10, 21])
      for (const dy of [-21, -10, 0, 10, 21]) {
        const hit = document.elementFromPoint(r.left + r.width / 2 + dx, r.top + r.height / 2 + dy);
        if (!hit || !(hit === el || el.contains(hit))) out.push(`(${dx},${dy})`);
      }
    return out;
  });
  expect(misses, "44 × 44 밖").toEqual([]);
}

for (const width of [320, 1280]) {
  test(`${width} 스위치 꺼짐: 아바타 카드 · 자리 없음, AVATAR_GRADE 요청 없음 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const sent = [];
    page.on("request", (r) => {
      if (simulate(r)) sent.push(r.postData() ?? "");
    });
    // As production opens it: the name in the address, the options (empty lists) in the first HTML.
    await gotoReady(page, `/tools/combat-power?character=${encodeURIComponent(NAME)}`);
    await expect(page.getByRole("region", { name: "보석", exact: true })).toBeVisible();
    await expect(page.getByRole("region", { name: "아바타 등급" })).toHaveCount(0);
    await expect(page.getByRole("combobox", { name: /아바타/ })).toHaveCount(0);
    // Another edit goes out on its own: no AVATAR_GRADE beside it.
    const asked = page.waitForRequest(simulate);
    await chooseOption(page, page.getByRole("combobox", { name: "보석 모두 같은 레벨로" }), "10레벨");
    await asked;
    await expect(page.getByRole("region", { name: "바꾼 것" })).toBeVisible();
    expect(sent.length).toBeGreaterThan(0);
    expect(sent.filter((body) => body.includes("AVATAR_GRADE"))).toEqual([]);
    await expectNoHorizontalOverflow(page);
  });

  test(`${width} 스위치 켜짐: 부위별 등급 · 모두 · 바꾼 것 줄 · 저장한 입력, 모르는 등급은 '다른 등급', 흔들림 0 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await switchOn(page);
    await watchShifts(page);
    await load(page, NAME);
    const card = page.getByRole("region", { name: "아바타 등급" });
    await expect(card).toBeVisible();
    const row = (part) => card.getByRole("listitem").filter({ hasText: part });
    await expect(row("무기")).toContainText("없음 · 덧입기만");
    await expect(row("머리")).toContainText("다른 등급");
    await expect(row("상의")).toContainText("전설");
    await expect(row("하의")).toContainText("희귀");
    // Never a code on screen (the api's grade field is open).
    await expect(card).not.toContainText(/MYTHIC|LEGENDARY|HERO|RARE|NONE/);
    const top = card.getByRole("combobox", { name: "상의 아바타 등급", exact: true });
    const head = card.getByRole("combobox", { name: "머리 아바타 등급", exact: true });
    const all = card.getByRole("combobox", { name: "아바타 모두 같은 등급으로" });
    await expect(head).toHaveText("다른 등급(지금)");
    if (width === 320) for (const control of [top, head, all]) await expectTap44(control);
    // One width per select (the longest name fits): nothing cut, at either width (A37). The label span is the one
    // that truncates (the button's own scrollWidth also counts its hit-44 area on a phone).
    for (const control of [top, head, all]) {
      const cut = await control.evaluate((el) => {
        const label = el.querySelector("span");
        return label.scrollWidth > label.clientWidth ? `${label.textContent} ${label.scrollWidth}/${label.clientWidth}` : "";
      });
      expect(cut, "선택 상자 글자 잘림").toBe("");
    }
    const mark = await page.evaluate(() => performance.now());

    // One part: only that change, in the api's shape.
    let asked = page.waitForRequest((r) => simulate(r) && r.postData()?.includes("AVATAR_GRADE"));
    await chooseOption(page, top, "영웅");
    expect((await asked).postDataJSON()).toEqual({ characterName: NAME, changes: [{ kind: "AVATAR_GRADE", part: "TOP", grade: "HERO" }] });
    const changes = page.getByRole("region", { name: "바꾼 것" });
    await expect(changes).toContainText("아바타 등급");
    await expect(changes).toContainText("상의 아바타");
    await expect(changes).toContainText("2% → 영웅 1%");

    // 모두: ALL alone (never beside parts).
    asked = page.waitForRequest((r) => simulate(r) && r.postData()?.includes('"part":"ALL"'));
    await chooseOption(page, all, "없음");
    expect((await asked).postDataJSON().changes).toEqual([{ kind: "AVATAR_GRADE", part: "ALL", grade: "NONE" }]);
    await expect(top).toHaveText("없음");
    // One part after 모두: 모두 spreads to the rows, so each row's grade is what goes out.
    asked = page.waitForRequest((r) => simulate(r) && r.postData()?.includes('"part":"HEAD"'));
    await chooseOption(page, head, "전설");
    // 무기 already wears 없음 (덧입기만): no change for it.
    expect((await asked).postDataJSON().changes).toEqual([
      { kind: "AVATAR_GRADE", part: "HEAD", grade: "LEGENDARY" },
      { kind: "AVATAR_GRADE", part: "TOP", grade: "NONE" },
      { kind: "AVATAR_GRADE", part: "BOTTOM", grade: "NONE" },
    ]);
    await expect(changes).toContainText("머리 아바타");
    await page.waitForTimeout(400);
    // Every shift counts, a pick's own included (PM-프론트 #2037 P3).
    const { all: shifts, moved } = await shiftsSince(page, mark);
    expect(shifts, `흔들림 (${moved})`).toBe(0);
    await expectNoHorizontalOverflow(page);

    // Saved inputs come back for the same avatars worn.
    await page.getByRole("button", { name: "입력 저장" }).click();
    await expect(page.getByText(/입력을 저장했어요/)).toBeVisible();
    await load(page, NAME);
    await expect(card).toBeVisible();
    await expect(head).toHaveText("다른 등급(지금)");
    asked = page.waitForRequest((r) => simulate(r) && r.postData()?.includes('"part":"HEAD"'));
    await page.getByRole("button", { name: "저장한 입력 불러오기" }).click();
    // 무기 already wears 없음 (덧입기만): no change for it.
    expect((await asked).postDataJSON().changes).toEqual([
      { kind: "AVATAR_GRADE", part: "HEAD", grade: "LEGENDARY" },
      { kind: "AVATAR_GRADE", part: "TOP", grade: "NONE" },
      { kind: "AVATAR_GRADE", part: "BOTTOM", grade: "NONE" },
    ]);
    await expect(head).toHaveText("전설");
  });
}

test("1280 스위치 켜짐이어도 등급을 받지 못한 캐릭터는 아바타 카드가 없다 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await switchOn(page);
  // An api before #1169 (no avatarGrades) or the 2부 guard (an empty list): nothing to edit.
  await load(page, "전투력계산");
  await expect(page.getByRole("region", { name: "보석", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "아바타 등급" })).toHaveCount(0);
});

// A one-piece avatar (api #1169): one '상의·하의(한벌)' row that sends TOP (it changes both); a 전설 one-piece target
// is the api's UNSUPPORTED (MODEL_UNCONFIRMED), said in its own sentence, never a code.
for (const width of [320, 1280])
  test(`${width} 스위치 켜짐: 한벌 아바타는 한 줄, TOP 하나로 보내고, 계산하지 않는 줄은 문장으로 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await switchOn(page);
    await load(page, "아바타한벌");
    const card = page.getByRole("region", { name: "아바타 등급" });
    await expect(card.getByRole("listitem")).toHaveText([/^무기/, /^머리/, /^상의·하의\(한벌\)/]);
    await expect(card.getByRole("combobox", { name: "하의 아바타 등급" })).toHaveCount(0);
    const onePiece = card.getByRole("combobox", { name: "상의·하의(한벌) 아바타 등급", exact: true });
    if (width === 320) await expectTap44(onePiece);
    let asked = page.waitForRequest((r) => simulate(r) && r.postData()?.includes("AVATAR_GRADE"));
    await chooseOption(page, onePiece, "없음");
    expect((await asked).postDataJSON().changes).toEqual([{ kind: "AVATAR_GRADE", part: "TOP", grade: "NONE" }]);
    const changes = page.getByRole("region", { name: "바꾼 것" });
    await expect(changes).toContainText("한벌 아바타(상의·하의)");
    await expect(changes).toContainText("합계 2% → 없음");
    asked = page.waitForRequest((r) => simulate(r) && r.postData()?.includes('"grade":"LEGENDARY"'));
    await chooseOption(page, onePiece, "전설");
    expect((await asked).postDataJSON().changes).toEqual([{ kind: "AVATAR_GRADE", part: "TOP", grade: "LEGENDARY" }]);
    const row = changes.getByRole("listitem").filter({ hasText: "한벌 아바타(상의·하의)" });
    await expect(row).toContainText("전설 한벌 아바타는 계산식을 확인하고 있어 아직 계산하지 않습니다.");
    await expect(row).toContainText("계산 준비 중");
    await expect(changes).not.toContainText(/MODEL_UNCONFIRMED|AVATAR_GRADE|LEGENDARY/);
    await expectNoHorizontalOverflow(page);
  });

// A hand-made request with a grade this kind does not take, or a malformed change, is refused by the proxy (400),
// before it reaches the api (PM-프론트 #2037 P3).
test("손으로 만든 아바타 등급 요청: 받지 않는 등급 · 형식은 프록시가 거절 @regression", async ({ request }) => {
  // As this site's own page sends it (the proxy refuses other sites first, 403).
  const post = (changes) =>
    request.post("/api/combat-power/simulate", { data: { characterName: NAME, changes }, headers: { "Sec-Fetch-Site": "same-origin" } });
  for (const changes of [
    [{ kind: "AVATAR_GRADE", part: "TOP", grade: "RARE" }],
    [{ kind: "AVATAR_GRADE", part: "TOP", grade: "전설" }],
    [{ kind: "AVATAR_GRADE", part: "CAPE", grade: "HERO" }],
    [{ kind: "AVATAR_GRADE", part: "TOP", grade: "HERO", level: 3 }],
    [{ kind: "AVATAR_GRADE", part: "ALL", grade: "HERO" }, { kind: "AVATAR_GRADE", part: "TOP", grade: "NONE" }],
  ]) {
    const response = await post(changes);
    expect(response.status(), JSON.stringify(changes)).toBe(400);
    expect(await response.json()).toMatchObject({ ok: false, error: { code: "INVALID_REQUEST" } });
  }
  // A well-formed one goes through.
  expect((await post([{ kind: "AVATAR_GRADE", part: "TOP", grade: "HERO" }])).status()).toBe(200);
});
// A part the api could not read (UNKNOWN 상의 · 하의, api #1169's final rule): it refuses every avatar edit for the
// character, so the card is read-only with one line saying why, no select, no AVATAR_GRADE in any request, and a
// saved avatar edit is skipped (PM-프론트 #2037 P2). The rows keep their height; nothing moves.
for (const width of [320, 1280])
  test(`${width} 스위치 켜짐: 읽지 못한 부위가 있으면 카드는 보기만, 보내지 않음, 저장한 아바타 입력은 건너뜀 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const sent = [];
    page.on("request", (r) => {
      if (simulate(r)) sent.push(r.postData() ?? "");
    });
    await switchOn(page);
    await watchShifts(page);
    await gotoReady(page, "/tools/combat-power");
    // A saved input from an earlier day, aimed at the 무기 avatar as worn now.
    await page.evaluate(() =>
      localStorage.setItem(
        "loakraken:combat-power:saved:아바타읽지못함",
        JSON.stringify({ edits: { avatar: { WEAPON: "NONE" } }, savedAt: "2026-11-29T12:00:00Z", targets: { avatar: { WEAPON: "HERO" } } }),
      ),
    );
    await page.getByRole("textbox", { name: "캐릭터 이름" }).fill("아바타읽지못함");
    await page.getByRole("button", { name: "불러오기" }).click();
    const card = page.getByRole("region", { name: "아바타 등급" });
    await expect(card).toContainText("아바타 효과를 읽지 못한 부위가 있어 이 캐릭터는 아바타 등급을 바꿔 볼 수 없어요.");
    await expect(card.getByRole("listitem")).toHaveText([/^무기\s*영웅$/, /^머리\s*전설$/, /^상의\s*읽지 못함$/, /^하의\s*읽지 못함$/]);
    await expect(card.getByRole("combobox")).toHaveCount(0);
    await expect(card).not.toContainText(/UNKNOWN|HERO|LEGENDARY/);
    // The rows keep the editable card's height (a select row is 44px at least).
    for (const height of await card.getByRole("listitem").evaluateAll((items) => items.map((li) => li.getBoundingClientRect().height)))
      expect(height).toBeGreaterThanOrEqual(44);
    // The saved 무기 edit is not restored, and is counted.
    await page.getByRole("button", { name: "저장한 입력 불러오기" }).click();
    await expect(page.getByText(/1개는 불러오지 않았어요/)).toBeVisible();
    // From here every shift counts. (The toolbar notice holds one line since #509; this two-sentence notice wraps at
    // 320 and moves what is below it, for any load that skips an entry: reported apart, not this card.)
    const mark = await page.evaluate(() => performance.now());
    // Another edit still goes out, with no AVATAR_GRADE beside it.
    const asked = page.waitForRequest(simulate);
    await chooseOption(page, page.getByRole("combobox", { name: "보석 모두 같은 레벨로" }), "10레벨");
    await asked;
    await expect(page.getByRole("region", { name: "바꾼 것" })).toBeVisible();
    expect(sent.length).toBeGreaterThan(0);
    expect(sent.filter((body) => body.includes("AVATAR_GRADE"))).toEqual([]);
    await page.waitForTimeout(400);
    const { all: shifts, moved } = await shiftsSince(page, mark);
    expect(shifts, `흔들림 (${moved})`).toBe(0);
    await expectNoHorizontalOverflow(page);
  });