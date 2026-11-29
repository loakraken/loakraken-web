// 회귀(백로그 15번 줄, PM 총괄 11-29): 로아샵 효율에 판매 방식 거르기 — 전체 · 기간 판매 · 상시 판매. 상시 판매는 공지의
// 판매 기간이 '별도 안내 시'(끝나는 날 없음), 기간 판매는 끝나는 날이 있는 것. 판매 중 · 확인 못 함 · 지난 상품 묶음이 모두
// 거르기를 따르고, 카드마다 판매 방식을 글로 적는다. 고른 값은 주소(sale)에 남고(replaceState), 다시 불러와도 첫 화면부터
// 걸러져 있다. 누를 때 거르기 단추는 움직이지 않고, 첫 화면 흔들림 0(320).
import { test, expect, gotoReady, expectNoHorizontalOverflow } from "../support/fixtures.mjs";
import { shiftsSince, watchShifts } from "../support/shifts.mjs";

const kinds = (page) => page.getByRole("radiogroup", { name: "판매 방식" });
const kind = (page, name) => kinds(page).getByRole("radio", { name, exact: true });
const list = (page) => page.getByRole("region", { name: "판매 중인 패키지" });
const unconfirmed = (page) => page.getByRole("region", { name: "판매하는지 확인하지 못한 패키지" });
// The folded past group's summary (the page's '자세히' note is a details too).
const pastSummary = (page) => list(page).locator("summary", { hasText: /^지난 상품 \d+개$/ });
const boxOf = (locator) =>
  locator.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.x + scrollX, y: r.y + scrollY, width: r.width, height: r.height };
  });

test.beforeEach(async ({ page }) => {
  // After the 한가위 packages ended (2026-10-21 06:00 KST): 2 on sale, 1 unconfirmed, 4 past, all 상시 but the 한가위 four.
  await page.clock.setFixedTime(new Date("2026-11-29T21:00:00+09:00"));
});

for (const width of [320, 1280])
  test(`${width}: 전체 · 기간 판매 · 상시 판매로 거르고, 묶음 셋이 따르고, 주소에 남고, 흔들림 0 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await gotoReady(page, "/tools/loa-shop");
    await expect(kinds(page).getByRole("radio")).toHaveText(["전체", "기간 판매", "상시 판매"]);
    await expect(kind(page, "전체")).toBeChecked();
    // 전체: the two on sale, the unconfirmed one and the four past ones (folded).
    await expect(list(page).getByRole("region", { name: "[한정] 아이템 레벨 1,700 달성" })).toBeVisible();
    await expect(list(page).getByRole("region", { name: "[한정] 아이템 레벨 1,700 달성" }).getByText("상시 판매 · 1회 구매 기준")).toBeVisible();
    await expect(unconfirmed(page).getByText("상시 판매 · 3회 구매 + 보너스 = 4세트 기준 (1회 33,000)")).toBeVisible();
    await expect(pastSummary(page)).toHaveText("지난 상품 4개");
    expect((await shiftsSince(page)).all, "첫 화면 흔들림").toBe(0);
    const history = await page.evaluate(() => window.history.length);
    const box = await boxOf(kinds(page));
    // One polite status line, there from the first paint (#2035): what the list holds after each press.
    const result = page.getByRole("status").filter({ hasText: /패키지: 판매 중/ });
    await expect(result).toHaveText("전체 패키지: 판매 중 2개, 판매 확인 안 됨 1개, 지난 상품 4개");

    // 기간 판매: nothing on sale now, said for that kind; the unconfirmed (상시) group goes; the four past stay.
    await kind(page, "기간 판매").click();
    await expect(kind(page, "기간 판매")).toBeChecked();
    await expect(result, "카드가 없어도 결과를 읽어 줌").toHaveText("기간 판매 패키지: 판매 중 0개, 지난 상품 4개");
    await expect(list(page).getByText("지금 판매 중인 기간 판매 패키지가 없어요. 지난 상품은 아래에서 볼 수 있어요.")).toBeVisible();
    await expect(unconfirmed(page)).toHaveCount(0);
    await expect(pastSummary(page)).toHaveText("지난 상품 4개");
    await expect.poll(() => new URL(page.url()).searchParams.get("sale")).toBe("LIMITED");
    await pastSummary(page).click();
    await expect(list(page).getByRole("region", { name: "한가위 미니 전투 지원 패키지" }).getByText("기간 판매 · 1회 구매 기준")).toBeVisible();

    // 상시 판매: the two on sale and the unconfirmed one; no past group.
    await kind(page, "상시 판매").click();
    await expect(result).toHaveText("상시 판매 패키지: 판매 중 2개, 판매 확인 안 됨 1개");
    await expect(list(page).getByRole("region", { name: "[한정] 지역 클리어팩 - 카다룸 제도" })).toBeVisible();
    await expect(unconfirmed(page).getByRole("region", { name: "[3+1] 월간 운명의 성장 패키지+" })).toBeVisible();
    await expect(pastSummary(page)).toHaveCount(0);
    await expect.poll(() => new URL(page.url()).searchParams.get("sale")).toBe("ALWAYS");

    // Back to 전체: the key leaves the address; no history entries were added; the control never moved.
    await kind(page, "전체").click();
    await expect(result).toHaveText("전체 패키지: 판매 중 2개, 판매 확인 안 됨 1개, 지난 상품 4개");
    await expect.poll(() => new URL(page.url()).searchParams.has("sale")).toBe(false);
    await expect(pastSummary(page)).toHaveText("지난 상품 4개");
    expect(await page.evaluate(() => window.history.length), "replaceState: 기록이 쌓이지 않음").toBe(history);
    expect(await boxOf(kinds(page)), "거르기 단추 자리 그대로").toEqual(box);
    await expectNoHorizontalOverflow(page);
  });

test("주소의 sale로 다시 열면 첫 HTML부터 걸러져 있고, 모르는 값은 전체 @regression", async ({ page, request }) => {
  // The server HTML itself (no script): 상시 판매 only, so no 한가위 package in it.
  const html = await (await request.get("/tools/loa-shop?sale=ALWAYS")).text();
  expect(html).toContain("[한정] 아이템 레벨 1,700 달성");
  expect(html).not.toContain("한가위 미니 전투 지원 패키지");
  await watchShifts(page);
  await gotoReady(page, "/tools/loa-shop?sale=ALWAYS");
  await expect(kind(page, "상시 판매")).toBeChecked();
  await expect(pastSummary(page)).toHaveCount(0);
  expect((await shiftsSince(page)).all, "첫 화면 흔들림").toBe(0);
  await gotoReady(page, "/tools/loa-shop?sale=SOMETHING");
  await expect(kind(page, "전체")).toBeChecked();
  await expect(pastSummary(page)).toHaveText("지난 상품 4개");
});
