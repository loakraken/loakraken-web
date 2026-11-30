// 회귀(백로그 15번 줄 PR2b, PM 총괄 11-29): 로아샵 효율의 '크리스탈 상품 골드 손익' 계산기. 거래소에서 사고팔 수 있는
// 품목과 개수, 게임 안 상점에 보이는 블루 크리스탈 가격을 넣으면, 같은 재료를 거래소에서 산 값과 (위의 교환소 시세로 셈한)
// 크리스탈 비용을 견줘 골드 손익과 손익분기 시세를 보여 준다. 상점 자료는 가져오지 않고, 교환소 시세는 게임 안 시세만.
// 개수를 넣기 전에는 시세를 묻지 않고, 결과 칸은 두 줄 그대로라 입력 · 시세가 와도 움직이지 않는다(320 · 1280).
// 목 서버 시세: 운명의 파편 주머니(대) 232, 빙하의 숨결 430, 용암의 숨결은 시세 없음.
import { test, expect, gotoReady, expectNoHorizontalOverflow, chooseOption } from "../support/fixtures.mjs";
import { shiftsSince, watchShifts } from "../support/shifts.mjs";

const RATE = /게임 안 크리스탈 교환소 시세\(블루 크리스탈 100개당 골드\)/;
const calc = (page) => page.getByRole("region", { name: "크리스탈 상품 골드 손익" });
// The two-line result (the wrong-entry line above it is a status too).
const result = (page) => calc(page).getByRole("status").last();
const itemAsked = (r) => {
  if (!r.url().includes("/api/markets/material-prices") || r.method() !== "POST") return false;
  try {
    const names = JSON.parse(r.postData() ?? "{}").names ?? [];
    return names.length === 1;
  } catch {
    return false;
  }
};

for (const width of [320, 1280])
  test(`${width}: 품목 · 개수 · 크리스탈 가격으로 골드 손익과 손익분기 시세, 시세 없음 · 잘못된 값, 흔들림 0 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const asked = [];
    page.on("request", (r) => itemAsked(r) && asked.push(JSON.parse(r.postData()).names[0]));
    await watchShifts(page);
    await gotoReady(page, "/tools/loa-shop");
    await expect(calc(page).getByRole("heading", { name: "크리스탈 상품 골드 손익" })).toBeVisible();
    // The shared select (A1): a combobox named by its label, showing the first item.
    const item = calc(page).getByRole("combobox", { name: "품목" });
    await expect(item).toHaveText("용암의 숨결");
    await expect(result(page)).toContainText("개수와 크리스탈 가격을 넣으면 계산해요.");
    await expect(result(page)).toContainText("게임 안 상점에 보이는 개수와 블루 크리스탈 가격이에요.");
    expect((await shiftsSince(page)).all, "첫 화면 흔들림").toBe(0);
    expect(asked, "개수를 넣기 전에는 품목 시세를 묻지 않음").toEqual([]);
    const box = await result(page).boundingBox();
    // The result keeps its room in every state: a price arriving (not the player's own key) moves nothing below.
    const sameRoom = async (state) =>
      expect((await result(page).boundingBox())?.height, `결과 칸 높이 그대로: ${state}`).toBe(box?.height);

    // Its list: the five market-tradable items, in this order.
    await item.click();
    await expect(page.getByRole("listbox").getByRole("option")).toHaveText([
      "용암의 숨결",
      "빙하의 숨결",
      "운명의 파편 주머니(소)",
      "운명의 파편 주머니(중)",
      "운명의 파편 주머니(대)",
    ]);
    await page.getByRole("option", { name: "운명의 파편 주머니(대)", exact: true }).click();
    await expect(page.getByRole("listbox")).toHaveCount(0);
    await expect(item).toHaveText("운명의 파편 주머니(대)");
    // 운명의 파편 주머니(대) [35] for 44 crystals, no rate yet: the market value and the break-even rate.
    await calc(page).getByRole("textbox", { name: "개수" }).fill("35");
    await calc(page).getByRole("textbox", { name: "블루 크리스탈 가격" }).fill("44");
    await expect(result(page)).toContainText("거래소에서 사면 8,120G");
    await expect(result(page)).toContainText("교환소 시세가 18,454골드 이하면 크리스탈로 사는 게 이득이에요.");
    expect(asked).toEqual(["운명의 파편 주머니(대)"]);
    await sameRoom("시세 없이");
    // With the page's rate (27,300): 44 crystals cost 12,012G, a loss.
    await page.getByRole("textbox", { name: RATE }).fill("27300");
    await expect(result(page)).toContainText("크리스탈 비용 12,012G");
    await expect(result(page)).toContainText("골드 손익 −3,892G");
    await sameRoom("손해");

    // 빙하의 숨결 [30] for 45: 12,900G against 12,285G.
    await chooseOption(page, item, "빙하의 숨결");
    await calc(page).getByRole("textbox", { name: "개수" }).fill("30");
    await calc(page).getByRole("textbox", { name: "블루 크리스탈 가격" }).fill("45");
    await expect(result(page)).toContainText("골드 손익 +615G");
    await expect(result(page)).toContainText("교환소 시세 28,666골드 이하면 이득");
    await sameRoom("이득");

    // No market price now: said, never 0.
    await chooseOption(page, item, "용암의 숨결");
    await expect(result(page)).toContainText("용암의 숨결의 지금 거래소 시세가 없어 계산하지 않았어요.");
    await sameRoom("시세 없음");

    // A wrong entry: said on its own line, the field marked and pointed at it; the result does not move down (codex P2
    // on #2043: the longer message wrapped at 320 and pushed it), so its top is measured, not only its height.
    const top = () => result(page).evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
    const before = await top();
    // The live line (an unseen copy of the longer message sizes its slot, so match the status, not the text).
    const errorLine = calc(page).getByRole("status").first();
    const countBox = calc(page).getByRole("textbox", { name: "개수" });
    const priceBox = calc(page).getByRole("textbox", { name: "블루 크리스탈 가격" });
    const COUNT_BAD = "개수는 1 이상의 정수로 넣어 주세요.";
    const PRICE_BAD = "블루 크리스탈 가격은 1 이상의 정수로 넣어 주세요.";
    const BOTH_BAD = "개수와 가격은 1 이상의 정수로 넣어 주세요.";
    // The slot holds as many lines as the price message takes here, in whatever font the page has: a longer both-wrong
    // message once wrapped at 320 and added an empty line (codex P3 on #2051: compare with the price text, not with
    // "one line", which depends on the font). The text's own lines, not its copy's box: every copy shares the slot's
    // grid cell and is stretched to its height.
    const slot = await errorLine.evaluate((el, price) => {
      const box = el.parentElement;
      const copy = [...box.querySelectorAll('[aria-hidden="true"]')].find((s) => s.textContent === price);
      const range = document.createRange();
      range.selectNodeContents(copy);
      const lineTops = new Set([...range.getClientRects()].map((r) => Math.round(r.top)));
      return { slot: Math.round(box.getBoundingClientRect().height / parseFloat(getComputedStyle(box).lineHeight)), price: lineTops.size };
    }, PRICE_BAD);
    expect(slot.slot, "잘못된 값 자리는 가격 문장 줄 수").toBe(slot.price);
    await countBox.fill("0");
    await expect(errorLine).toHaveText(COUNT_BAD);
    await expect(countBox).toHaveAttribute("aria-invalid", "true");
    await expect(result(page)).toContainText("개수와 크리스탈 가격을 넣으면 계산해요.");
    await sameRoom("개수 잘못");
    expect(await top(), "결과 칸 위치 그대로: 개수 잘못").toBe(before);
    // The price's longer line (it wraps only when zoomed, see the 200% leg) moves nothing either.
    await countBox.fill("30");
    await priceBox.fill("0");
    await expect(errorLine).toHaveText(PRICE_BAD);
    await sameRoom("가격 잘못");
    expect(await top(), "결과 칸 위치 그대로: 가격 잘못").toBe(before);
    // A malformed price ('1,5') is invalid, never read as 15 (codex P2 on #2043).
    await priceBox.fill("1,5");
    await expect(errorLine).toHaveText(PRICE_BAD);
    await expect(priceBox).toHaveAttribute("aria-invalid", "true");
    await expect(result(page)).toContainText("개수와 크리스탈 가격을 넣으면 계산해요.");
    // Each wrong field points at the line that names it (last, so each P2 above fails on its own first).
    await expect(priceBox).toHaveAccessibleDescription(new RegExp(PRICE_BAD));
    // Both wrong: one line names both, and both fields point at it (codex P3 on #2043: only the count's line showed).
    await countBox.fill("0");
    await expect(errorLine).toHaveText(BOTH_BAD);
    await expect(countBox).toHaveAccessibleDescription(new RegExp(BOTH_BAD));
    await expect(priceBox).toHaveAccessibleDescription(new RegExp(BOTH_BAD));
    await sameRoom("둘 다 잘못");
    expect(await top(), "결과 칸 위치 그대로: 둘 다 잘못").toBe(before);
    // The count fixed: the line names the price only, and the count no longer points at it.
    await countBox.fill("30");
    await expect(errorLine).toHaveText(PRICE_BAD);
    await expect(countBox, "개수 칸은 가격 줄을 가리키지 않음").not.toHaveAccessibleDescription(new RegExp(PRICE_BAD));
    await expectNoHorizontalOverflow(page);
  });

// 320 zoomed to 200% (the rate field's case, codex P3 on #1899; the caption size is in px, so only a zoom grows it): the
// price's line takes more lines than when empty, yet its slot is already that tall (codex P2 on #2043), so the result
// below does not move.
test("320 · 화면 확대 200%: 잘못된 값 줄이 여러 줄이 돼도 결과 칸이 밀리지 않는다 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await gotoReady(page, "/tools/loa-shop");
  await page.evaluate(() => (document.documentElement.style.zoom = "2"));
  const errorLine = calc(page).getByRole("status").first();
  const top = () => result(page).evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
  await calc(page).getByRole("textbox", { name: "개수" }).fill("30");
  const before = await top();
  await calc(page).getByRole("textbox", { name: "블루 크리스탈 가격" }).fill("0");
  await expect(errorLine).toHaveText("블루 크리스탈 가격은 1 이상의 정수로 넣어 주세요.");
  const lines = await errorLine.evaluate((el) => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)));
  expect(lines, "이 판은 줄이 넘칠 때를 잰다").toBeGreaterThan(1);
  expect(await top(), "결과 칸 위치 그대로").toBe(before);
  // The both-wrong line fits its slot too.
  await calc(page).getByRole("textbox", { name: "개수" }).fill("0");
  await expect(errorLine).toHaveText("개수와 가격은 1 이상의 정수로 넣어 주세요.");
  expect(await top(), "결과 칸 위치 그대로: 둘 다 잘못").toBe(before);
});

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

// The price ask fails (retry is off): the result says so in its own two-line room, never stays on '불러오고 있어요', and
// its retry button (44px to tap at 320) asks again and calculates.
test("320: 품목 시세를 못 불러오면 그렇게 말하고, 다시 불러오기로 계산한다 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  let failOnce = true;
  await page.route("**/api/markets/material-prices", async (route) => {
    if (failOnce && itemAsked(route.request())) {
      failOnce = false;
      return route.fulfill({ status: 502, json: { ok: false, error: { code: "LOST_ARK_API_ERROR", status: 502 } } });
    }
    return route.continue();
  });
  await gotoReady(page, "/tools/loa-shop");
  const box = await result(page).boundingBox();
  const item = calc(page).getByRole("combobox", { name: "품목" });
  await chooseOption(page, item, "운명의 파편 주머니(대)");
  await calc(page).getByRole("textbox", { name: "개수" }).fill("35");
  await calc(page).getByRole("textbox", { name: "블루 크리스탈 가격" }).fill("44");
  await expect(result(page)).toContainText("거래소 시세를 불러오지 못했어요.");
  const retry = result(page).getByRole("button", { name: "시세 다시 불러오기" });
  await expect(retry).toBeVisible();
  expect((await result(page).boundingBox())?.height, "결과 칸 높이 그대로: 실패").toBe(box?.height);
  await expectTap44(retry);
  await retry.click();
  await expect(result(page)).toContainText("거래소에서 사면 8,120G");
  expect((await result(page).boundingBox())?.height, "결과 칸 높이 그대로: 다시 불러온 뒤").toBe(box?.height);
});

// A rate-limited ask (429): the button shows the wait ticking, but the result is a live region, so what a screen reader
// hears must not change every second (codex P2 on #2043): only when the wait starts and ends.
test("@429 320: 품목 시세가 막히면 남은 시간은 보이되 결과 칸이 매초 다시 읽히지 않는다 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  let limitOnce = true;
  await page.route("**/api/markets/material-prices", async (route) => {
    if (limitOnce && itemAsked(route.request())) {
      limitOnce = false;
      return route.fulfill({
        status: 429,
        headers: { "Retry-After": "4", "Cache-Control": "no-store" },
        json: { ok: false, error: { code: "LOST_ARK_RATE_LIMITED", status: 429, retryAt: Date.now() + 4000 } },
      });
    }
    return route.continue();
  });
  await gotoReady(page, "/tools/loa-shop");
  await chooseOption(page, calc(page).getByRole("combobox", { name: "품목" }), "운명의 파편 주머니(대)");
  await calc(page).getByRole("textbox", { name: "개수" }).fill("35");
  await calc(page).getByRole("textbox", { name: "블루 크리스탈 가격" }).fill("44");
  const waiting = result(page).getByRole("button", { name: "잠시 뒤 시세 다시 불러오기", exact: true });
  await expect(waiting).toHaveAttribute("aria-disabled", "true");
  await expect(waiting).toContainText(/초 뒤 시세 다시 불러오기/);
  // Across a tick the shown wait changes, what the live region exposes does not.
  const tick = waiting.locator('[aria-hidden="true"]');
  const shown = (await tick.textContent()) ?? "";
  const heard = await result(page).ariaSnapshot();
  await expect(tick).not.toHaveText(shown);
  expect(await result(page).ariaSnapshot(), "결과 칸이 읽히는 내용은 매초 바뀌지 않음").toBe(heard);
  // When the wait ends: the plain name, and it asks again.
  const retry = result(page).getByRole("button", { name: "시세 다시 불러오기", exact: true });
  await expect(retry).not.toHaveAttribute("aria-disabled", { timeout: 8_000 });
  await retry.click();
  await expect(result(page)).toContainText("거래소에서 사면 8,120G");
});
