// 랭킹 역할(M19, api #1279): 역할(전체 · 딜러 · 서포터)은 직업군 · 서버 · 길드와 함께 요청에 가고, 주소에 모두 남아 새로 열어도
// 그대로다. 고르면 그 역할 캐릭터만 남는다(목도 역할을 따름). 바꿀 때 아무것도 움직이지 않는다(320).
import { test, expect, chooseOption, gotoReady, expectNoHorizontalOverflow } from "../support/fixtures.mjs";
import { shiftMark, shiftsSince, watchShifts } from "../support/shifts.mjs";

const asked = (page, role) =>
  page.waitForRequest((request) => {
    const url = new URL(request.url());
    return url.pathname === "/api/rankings" && url.searchParams.get("role") === role;
  });
const rows = (page) => page.locator("main table").first().locator("tbody tr");

test("320: 역할을 직업군 · 서버 · 길드와 함께 고르면 요청 · 주소에 모두 가고, 새로 열어도 그대로, 흔들림 0 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await watchShifts(page);
  await gotoReady(page, "/rankings");
  await chooseOption(page, page.getByRole("combobox", { name: "직업군" }), "마법사");
  await chooseOption(page, page.getByRole("combobox", { name: "서버" }), "아만");
  await page.getByRole("textbox", { name: "길드" }).fill("테스트길드");
  await expect(page).toHaveURL(/[?&]guild=/);
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(400);

  // 서포터: the request carries the role beside the other three; every row is a supporter.
  const role = page.getByRole("combobox", { name: "역할" });
  let mark = await shiftMark(page);
  let request = asked(page, "SUPPORT");
  await chooseOption(page, role, "서포터");
  let params = new URL((await request).url()).searchParams;
  expect(params.get("classGroup")).toBe("마법사");
  expect(params.get("server")).toBe("아만");
  expect(params.get("guild")).toBe("테스트길드");
  await expect(page).toHaveURL(/[?&]role=SUPPORT(&|$)/);
  await expect(page).toHaveURL(/[?&]classGroup=%EB%A7%88%EB%B2%95%EC%82%AC(&|$)/);
  await expect(page).toHaveURL(/[?&]server=%EC%95%84%EB%A7%8C(&|$)/);
  await expect(rows(page).first()).toContainText("서포터");
  const all = await rows(page).count();
  expect(all).toBeGreaterThan(0);
  await expect(rows(page).filter({ hasText: "서포터" })).toHaveCount(all);
  await page.waitForTimeout(400);
  let moved = await shiftsSince(page, mark);
  expect(moved.all, `서포터를 고른 뒤 흔들림 (${moved.moved})`).toBe(0);
  await expectNoHorizontalOverflow(page);

  // Reload: all four come back from the address.
  await page.reload();
  await expect(role).toHaveText("서포터");
  await expect(page.getByRole("combobox", { name: "직업군" })).toHaveText("마법사");
  await expect(page.getByRole("combobox", { name: "서버" })).toHaveText("아만");
  await expect(page.getByRole("textbox", { name: "길드" })).toHaveValue("테스트길드");
  await expect(rows(page).first()).toContainText("서포터");

  // 딜러: no supporter row; 전체: no role in the address or the request.
  await page.waitForLoadState("networkidle");
  mark = await shiftMark(page);
  request = asked(page, "DEALER");
  await chooseOption(page, role, "딜러");
  params = new URL((await request).url()).searchParams;
  expect(params.get("guild")).toBe("테스트길드");
  await expect(page).toHaveURL(/[?&]role=DEALER(&|$)/);
  await expect(rows(page).first()).toBeVisible();
  await expect(rows(page).filter({ hasText: "서포터" })).toHaveCount(0);
  await page.waitForTimeout(400);
  moved = await shiftsSince(page, mark);
  expect(moved.all, `딜러를 고른 뒤 흔들림 (${moved.moved})`).toBe(0);

  request = page.waitForRequest((r) => new URL(r.url()).pathname === "/api/rankings" && !new URL(r.url()).searchParams.has("role"));
  await chooseOption(page, role, "전체");
  params = new URL((await request).url()).searchParams;
  expect(params.get("server")).toBe("아만");
  await expect(page).not.toHaveURL(/[?&]role=/);
});
