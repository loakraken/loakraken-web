// 스펙업 '재화 가치'(backlog row 8, api #1162 freeCurrencies): 가진 재료를 0골드로 세는 칩 여덟. 고른 칩은 주소(free)에
// 남고(replaceState, 기록 안 쌓임), 목록 · 줄 상세 · 추천 순서 · 목표 경로 요청에 같은 값(api 순서, 쉼표, 띄어 쓰기 없음)으로
// 간다. 하나도 안 고르면 그 키 자체가 없다(빈 값 없음). 주소의 모르는 값은 버리고, 목록이 돌려준 모르는 묶음은 무시한다.
// 누르는 동안과 새 목록이 와도 아무것도 움직이지 않는다. 320 터치에서 칩마다 44 × 44.
import { test, expect, characterPath, specUpListPath } from "../support/fixtures.mjs";
import { shiftsDuring, shiftsSince, watchShifts } from "../support/shifts.mjs";

const LIST = "/api/characters/spec-up";
const freeOf = (request) => new URL(request.url()).searchParams;
const listAsked = (r) => new URL(r.url()).pathname === LIST;
const chips = (page) => page.getByRole("group", { name: "0골드로 셀 재료" });
const chip = (page, name) => chips(page).getByRole("button", { name, exact: true });
// The chip row's box on the page (not the viewport): at 320 the row starts below the fold and a click scrolls it in.
/** The 재화 가치 status line: '고른 재료를 …' on screen in one line, read out with `names` in its place. */
const expectFreeLine = async (page, names) => {
  const line = page.getByRole("status").filter({ hasText: "0골드로 세어 다시 정렬했어요" });
  await expect(line.getByText(names, { exact: true })).toBeAttached();
  await expect(line.locator('[aria-hidden="true"]')).toHaveText("고른 재료를");
  expect(await line.evaluate((el) => el.scrollHeight <= el.clientHeight), "한 줄").toBe(true);
};
const pageBox = (page) =>
  chips(page).evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.x + scrollX, y: r.y + scrollY, width: r.width, height: r.height };
  });

test("칩 여덟, 안 고르면 목록 요청에 freeCurrencies 키가 없다 @regression", async ({ page }) => {
  const asked = page.waitForRequest(listAsked);
  await page.goto(specUpListPath("전투력계산"));
  expect(freeOf(await asked).has("freeCurrencies"), "빈 값도 보내지 않음").toBe(false);
  await expect(chips(page).getByRole("button")).toHaveText([
    "운명의 파편", "용암의 숨결", "빙하의 숨결", "재련 책", "융화 재료", "파괴석", "수호석", "돌파석",
  ]);
  for (const button of await chips(page).getByRole("button").all()) await expect(button).toHaveAttribute("aria-pressed", "false");
});

for (const width of [320, 1280])
  test(`${width}: 누른 칩이 api 순서로 목록 요청 · 주소에 가고, 기록은 쌓이지 않고, 아무것도 움직이지 않는다 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    // Every list request of the page, to check the param is never sent empty.
    const lists = [];
    page.on("request", (r) => listAsked(r) && lists.push(new URL(r.url()).searchParams));
    await page.goto(specUpListPath("전투력계산"));
    await expect(chips(page)).toBeVisible();
    const history = await page.evaluate(() => history.length);
    const box = await pageBox(page);
    // Pressed out of order: 재련 책, then 운명의 파편 → SHARD,BOOK.
    let asked = page.waitForRequest(listAsked);
    await chip(page, "재련 책").click();
    expect(freeOf(await asked).get("freeCurrencies")).toBe("BOOK");
    asked = page.waitForRequest(listAsked);
    await chip(page, "운명의 파편").click();
    expect(freeOf(await asked).get("freeCurrencies")).toBe("SHARD,BOOK");
    await expect(chip(page, "운명의 파편")).toHaveAttribute("aria-pressed", "true");
    await expect(chip(page, "재련 책")).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => new URL(page.url()).searchParams.get("free")).toBe("SHARD,BOOK");
    expect(await page.evaluate(() => history.length), "replaceState: 기록이 쌓이지 않음").toBe(history);
    // The status line: the short line shows (one 18px line, at 320 too) and the chosen names are read in place of
    // '고른 재료를' (#2033).
    await expectFreeLine(page, "운명의 파편, 재련 책을");
    // Both off again: the lists for 재련 책 alone and for none were asked a moment ago, so they come from the cache
    // (no new request); the address loses the key and no request ever carried an empty value. Each cached list is
    // still told, and by its own sentence.
    await chip(page, "운명의 파편").click();
    await expectFreeLine(page, "재련 책을");
    await chip(page, "재련 책").click();
    await expect(page.getByText("모든 재료를 시세로 세어 다시 정렬했어요", { exact: true }).first()).toBeAttached();
    await expect.poll(() => new URL(page.url()).searchParams.has("free"), "다 끄면 주소에 free 없음").toBe(false);
    for (const button of await chips(page).getByRole("button").all()) await expect(button).toHaveAttribute("aria-pressed", "false");
    expect(lists.length, "목록 요청").toBeGreaterThanOrEqual(3);
    for (const params of lists)
      if (params.has("freeCurrencies")) expect(params.get("freeCurrencies"), "빈 값을 보내지 않음").not.toBe("");
    expect(await pageBox(page), "칩 줄 상자 그대로").toEqual(box);
    await page.waitForTimeout(500);
    const { all, moved } = await shiftsSince(page);
    expect(all, `흔들림 (${moved})`).toBe(0);
  });

test("다시 불러오면 주소의 칩이 그대로, 첫 목록 요청부터 그 값 @regression", async ({ page }) => {
  const asked = page.waitForRequest(listAsked);
  await page.goto(`${specUpListPath("전투력계산")}&free=BOOK,SHARD`);
  expect(freeOf(await asked).get("freeCurrencies")).toBe("SHARD,BOOK");
  await expect(chip(page, "운명의 파편")).toHaveAttribute("aria-pressed", "true");
  await expect(chip(page, "재련 책")).toHaveAttribute("aria-pressed", "true");
  await expect(chip(page, "파괴석")).toHaveAttribute("aria-pressed", "false");
});

test("주소의 모르는 값은 버린다: 모두 모르면 키 없음, 섞이면 아는 것만 @regression", async ({ page }) => {
  let asked = page.waitForRequest(listAsked);
  await page.goto(`${specUpListPath("전투력계산")}&free=GOLD,SILVER,FUTURE_GROUP`);
  expect(freeOf(await asked).has("freeCurrencies"), "모르는 값뿐이면 키 없음").toBe(false);
  for (const button of await chips(page).getByRole("button").all()) await expect(button).toHaveAttribute("aria-pressed", "false");
  await expect.poll(() => new URL(page.url()).searchParams.has("free"), "주소도 정리").toBe(false);
  asked = page.waitForRequest(listAsked);
  await page.goto(`${specUpListPath("전투력계산")}&free=FUTURE_GROUP,GUARDIAN,GUARDIAN`);
  expect(freeOf(await asked).get("freeCurrencies")).toBe("GUARDIAN");
});

test("목록이 모르는 묶음을 돌려줘도 무시하고, 오류 없이 칩 그대로 @regression", async ({ page }) => {
  await page.goto(`${specUpListPath("재화새값")}&free=SHARD`);
  await expect(chip(page, "운명의 파편")).toHaveAttribute("aria-pressed", "true");
  await expect(chips(page).getByRole("button")).toHaveCount(8);
  await page.waitForTimeout(500);
});

test("줄 상세 요청에 목록과 같은 값 @regression", async ({ page }) => {
  await page.goto(`${specUpListPath("전투력계산")}&free=LAVA_BREATH,LEAPSTONE`);
  await expect(chip(page, "용암의 숨결")).toHaveAttribute("aria-pressed", "true");
  const asked = page.waitForRequest((r) => r.url().includes("/api/characters/spec-up/candidates/"));
  await page.getByRole("table").first().locator("tbody tr").first().getByRole("button").first().click();
  expect(freeOf(await asked).get("freeCurrencies")).toBe("LAVA_BREATH,LEAPSTONE");
});

test("목표 경로 요청에 같은 값 @regression", async ({ page }) => {
  await page.goto(`${specUpListPath("전투력계산")}&free=FUSION`);
  const goal = page.getByRole("region", { name: "목표 전투력" });
  const asked = page.waitForRequest((r) => r.url().includes("/api/characters/spec-up/goal?"));
  await goal.getByRole("textbox", { name: "목표 전투력" }).fill("12451.5");
  await goal.getByRole("button", { name: "경로 찾기" }).click();
  expect(freeOf(await asked).get("freeCurrencies")).toBe("FUSION");
});

test("추천 순서 요청에 같은 값, 칩을 바꾸면 그 값으로 다시 @regression", async ({ page }) => {
  let asked = page.waitForRequest((r) => r.url().includes("/api/characters/spec-up/path?"));
  await page.goto(`${characterPath("스펙순서", "specup")}&free=DESTRUCTION`);
  expect(freeOf(await asked).get("freeCurrencies")).toBe("DESTRUCTION");
  asked = page.waitForRequest((r) => r.url().includes("/api/characters/spec-up/path?"));
  await chip(page, "수호석").click();
  expect(freeOf(await asked).get("freeCurrencies")).toBe("DESTRUCTION,GUARDIAN");
});

test.describe("320 터치", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 320, height: 800 } });
  /** Every point of the 44 × 44 round the control's centre (3 × 3) lands on the control itself. */
  const expectTap44 = async (button) => {
    await button.evaluate((el) => el.scrollIntoView({ block: "center" }));
    const misses = await button.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const out = [];
      for (const dx of [-21, 0, 21])
        for (const dy of [-21, 0, 21]) {
          const hit = document.elementFromPoint(r.left + r.width / 2 + dx, r.top + r.height / 2 + dy);
          if (!hit || !(hit === el || el.contains(hit))) out.push(`(${dx},${dy}) → ${hit?.tagName} '${(hit?.textContent ?? "").trim().slice(0, 8)}'`);
        }
      return out;
    });
    expect(misses, await button.textContent()).toEqual([]);
  };
  test("칩마다 가운데 44 × 44 어디를 눌러도 그 칩 @regression", async ({ page }) => {
    await page.goto(specUpListPath("전투력계산"));
    await expect(chips(page)).toBeVisible();
    for (const button of await chips(page).getByRole("button").all()) await expectTap44(button);
  });
  // #2033 P2-3: the chip row sat right under the bar, so the 32px rule buttons' area (6px below) and the chips'
  // (4px above) overlapped. Now 12px apart: each rule button and each chip has its own 44.
  test("추천 순서 기준 단추와 칩의 44가 겹치지 않는다 @regression", async ({ page }) => {
    await page.goto(characterPath("점수순서딜러", "specup"));
    await expect(rule(page).getByRole("button")).toHaveCount(3);
    for (const button of await rule(page).getByRole("button").all()) await expectTap44(button);
    for (const button of await chips(page).getByRole("button").all()) await expectTap44(button);
  });
});

// #2033 P2-2: whether 추천 순서 by score runs (supportOrderAvailable) comes from the tab's first answer. Read with
// the new choice, it was missing until that choice's list came, so a supporter's 추천 순서 went to the 서포터 점수
// list and back (the path drawn anew), and a dealer on 점수 효율 lost that rule and asked an EFFICIENCY path for
// nothing. And the tab asked its hidden first list again on every press (a list seat each, #2033 P3).
const rule = (page) => page.getByRole("group", { name: "추천 순서 고르는 기준" });
const answer = (page) => page.getByRole("region", { name: "추천 순서", exact: true });
const pathAsked = (r) => r.url().includes("/api/characters/spec-up/path?");

/**
 * Presses 재련 책 (a choice not asked for yet) under 추천 순서 and waits for its path. Returns every view and rule
 * state the page showed meanwhile, whether the 추천 순서 answer was drawn anew, the requests and the shifts.
 */
async function pressUncached(page) {
  await answer(page).evaluate((el) => {
    el.__kept = true;
  });
  await page.evaluate(() => {
    const states = new Set();
    const snap = () => {
      const pressed = (sel) =>
        [...document.querySelectorAll(`${sel} button`)].map((b) => `${b.textContent.trim()}${b.getAttribute("aria-pressed") === "true" ? "*" : ""}`).join("|");
      states.add(`${pressed('[role=group][aria-label="정렬"]')} / ${pressed('[role=group][aria-label="추천 순서 고르는 기준"]')}`);
    };
    snap();
    new MutationObserver(snap).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-pressed"] });
    window.__states = states;
  });
  const sent = [];
  page.on("request", (r) => {
    if (pathAsked(r)) sent.push(`path ${freeOf(r).get("sort")} ${freeOf(r).get("freeCurrencies")}`);
    else if (listAsked(r)) sent.push(`list ${freeOf(r).get("sort")} ${freeOf(r).get("freeCurrencies")}`);
  });
  const asked = page.waitForRequest((r) => pathAsked(r) && freeOf(r).get("freeCurrencies") === "BOOK");
  const shifts = await shiftsDuring(
    page,
    async () => {
      await chip(page, "재련 책").click();
      await asked;
      await expect(answer(page)).not.toHaveAttribute("aria-busy", "true");
    },
    1500,
  );
  return {
    states: await page.evaluate(() => [...window.__states]),
    kept: await answer(page).evaluate((el) => el.__kept === true),
    sent,
    shifts,
  };
}

test("딜러 · 점수 효율: 처음 고르는 값이어도 기준 · 보기가 그대로, 경로는 KRAKEN 한 번, 목록 요청 없음 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await watchShifts(page);
  await page.goto(characterPath("점수순서딜러", "specup"));
  const kraken = rule(page).getByRole("button", { name: "점수 효율" });
  const first = page.waitForRequest((r) => pathAsked(r) && freeOf(r).get("sort") === "KRAKEN");
  await kraken.click();
  await first;
  await expect(answer(page)).not.toHaveAttribute("aria-busy", "true");
  const { states, kept, sent, shifts } = await pressUncached(page);
  expect(states, "보기 · 기준이 한 번도 바뀌지 않음").toHaveLength(1);
  expect(states[0]).toMatch(/^추천 순서\*.* \/ .*점수 효율\*$/);
  expect(kept, "추천 순서를 다시 그리지 않음").toBe(true);
  expect(sent, "KRAKEN 경로 하나, 목록 요청 없음").toEqual(["path KRAKEN BOOK"]);
  expect(shifts.all, `흔들림 (${shifts.moved})`).toBe(0);
});

test("서포터: 처음 고르는 값이어도 추천 순서 그대로(서포터 점수 목록으로 갔다 오지 않음), 목록 요청 없음 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await watchShifts(page);
  await page.goto(characterPath("점수순서서폿", "specup"));
  await expect(page.getByRole("group", { name: "정렬" }).getByRole("button", { name: "추천 순서" })).toHaveAttribute("aria-pressed", "true");
  await expect(answer(page)).not.toHaveAttribute("aria-busy", "true");
  await expect(answer(page).getByRole("table")).toBeVisible();
  const { states, kept, sent, shifts } = await pressUncached(page);
  expect(states, "보기 · 기준이 한 번도 바뀌지 않음").toHaveLength(1);
  expect(states[0]).toMatch(/^추천 순서\*.* \/ 점수 효율\*$/);
  expect(kept, "추천 순서를 다시 그리지 않음").toBe(true);
  expect(sent, "KRAKEN 경로 하나, 목록 요청 없음").toEqual(["path KRAKEN BOOK"]);
  expect(shifts.all, `흔들림 (${shifts.moved})`).toBe(0);
});

// #2033 (delta): the guide reads whether 추천 순서 runs under the tab's kept key, not the address again. The 스펙업
// tab link pressed while the first list loads drops `free` from the address before the guide mounts; read from the
// address, that key had no answer and a supporter opened on 서포터 점수 기준.
test("첫 목록을 기다리는 동안 스펙업 탭을 다시 눌러 free가 빠져도, 서포터는 추천 순서로 연다 @regression", async ({ page }) => {
  let release = () => {};
  const held = new Promise((resolve) => {
    release = resolve;
  });
  await page.route((url) => url.pathname === LIST, async (route) => {
    await held;
    await route.continue();
  });
  // The tab's first list request: the page is hydrated and the guide waits for that answer.
  const first = page.waitForRequest(listAsked);
  await page.goto(`${characterPath("점수순서서폿", "specup")}&free=BOOK`);
  expect(freeOf(await first).get("freeCurrencies")).toBe("BOOK");
  await page.getByRole("navigation", { name: "캐릭터 정보 탭" }).getByRole("link", { name: "스펙업", exact: true }).click();
  await expect.poll(() => new URL(page.url()).searchParams.has("free"), "탭 링크가 free를 뺌").toBe(false);
  release();
  await expect(page.getByRole("group", { name: "정렬" }).getByRole("button", { name: "추천 순서" })).toHaveAttribute("aria-pressed", "true");
  await expect(answer(page).getByRole("table")).toBeVisible();
});

// #2033 P2-1: a 추천 순서 step's detail is counted with the path's own choice, as the step's cost was.
test("추천 순서 단계 상세 요청에 경로와 같은 값 @regression", async ({ page }) => {
  await page.goto(`${characterPath("스펙순서", "specup")}&free=FUSION`);
  await expect(answer(page).getByRole("table")).toBeVisible();
  await expect(answer(page)).not.toHaveAttribute("aria-busy", "true");
  // api #1208: the step's own detail, asked with the path's choice.
  const asked = page.waitForRequest((r) => r.url().includes("/api/characters/spec-up/path/steps/"));
  await answer(page).locator("tbody tr").first().locator('[data-cell="target"]').getByRole("button").first().click();
  expect(freeOf(await asked).get("freeCurrencies")).toBe("FUSION");
});

// #2033 P3: on another sort a press asks the list on screen only, not the tab's hidden first list (DELTA) again.
test("다른 정렬에서 칩을 눌러도 보이는 목록만 다시 묻는다 @regression", async ({ page }) => {
  await page.goto(`${specUpListPath("전투력계산")}`);
  await expect(chips(page)).toBeVisible();
  const sorts = page.getByRole("group", { name: "정렬" });
  let asked = page.waitForRequest((r) => listAsked(r) && freeOf(r).get("sort") === "EFFICIENCY");
  await sorts.getByRole("button", { name: /^전투력 \/ 1만G/ }).click();
  await asked;
  const sent = [];
  page.on("request", (r) => listAsked(r) && sent.push(`${freeOf(r).get("sort")} ${freeOf(r).get("freeCurrencies")}`));
  asked = page.waitForRequest((r) => listAsked(r) && freeOf(r).get("freeCurrencies") === "GUARDIAN");
  await chip(page, "수호석").click();
  await asked;
  await page.waitForTimeout(800);
  expect(sent, "보이는 목록(EFFICIENCY) 하나").toEqual(["EFFICIENCY GUARDIAN"]);
});
