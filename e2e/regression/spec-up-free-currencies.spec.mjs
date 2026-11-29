// 스펙업 '재화 가치'(backlog row 8, api #1162 freeCurrencies): 가진 재료를 0골드로 세는 칩 여덟. 고른 칩은 주소(free)에
// 남고(replaceState, 기록 안 쌓임), 목록 · 줄 상세 · 추천 순서 · 목표 경로 요청에 같은 값(api 순서, 쉼표, 띄어 쓰기 없음)으로
// 간다. 하나도 안 고르면 그 키 자체가 없다(빈 값 없음). 주소의 모르는 값은 버리고, 목록이 돌려준 모르는 묶음은 무시한다.
// 누르는 동안과 새 목록이 와도 아무것도 움직이지 않는다. 320 터치에서 칩마다 44 × 44.
import { test, expect, characterPath, specUpListPath } from "../support/fixtures.mjs";
import { shiftsSince, watchShifts } from "../support/shifts.mjs";

const LIST = "/api/characters/spec-up";
const freeOf = (request) => new URL(request.url()).searchParams;
const listAsked = (r) => new URL(r.url()).pathname === LIST;
const chips = (page) => page.getByRole("group", { name: "0골드로 셀 재료" });
const chip = (page, name) => chips(page).getByRole("button", { name, exact: true });
// The chip row's box on the page (not the viewport): at 320 the row starts below the fold and a click scrolls it in.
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
    // The status line names the chosen ones (#2033).
    await expect(page.getByText("운명의 파편, 재련 책을 0골드로 세어 다시 정렬했어요", { exact: true }).first()).toBeAttached();
    // Both off again: the lists for 재련 책 alone and for none were asked a moment ago, so they come from the cache
    // (no new request); the address loses the key and no request ever carried an empty value. Each cached list is
    // still told, and by its own sentence.
    await chip(page, "운명의 파편").click();
    await expect(page.getByText("재련 책을 0골드로 세어 다시 정렬했어요", { exact: true }).first()).toBeAttached();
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
  test("칩마다 가운데 44 × 44 어디를 눌러도 그 칩 @regression", async ({ page }) => {
    await page.goto(specUpListPath("전투력계산"));
    await expect(chips(page)).toBeVisible();
    for (const button of await chips(page).getByRole("button").all()) {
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
    }
  });
});
