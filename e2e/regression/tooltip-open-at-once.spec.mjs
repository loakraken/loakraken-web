// 회귀(JS 바닥 줄이기 (a)): 툴팁 프로바이더가 루트 레이아웃에서 빠졌다. 모든 페이지가 받던 툴팁 코드(팝업 · 위치 계산)를
// 툴팁이 있는 페이지만 받게 하려는 것. 프로바이더가 없으면 Base UI는 마우스를 올린 뒤 600ms를 기다려 여는데, 지금까지는
// 루트의 프로바이더(지연 0)로 바로 열렸다. 영역(캐릭터 페이지 · 도구)으로 감싸지 않은 툴팁도 제 프로바이더로 바로 열린다:
// 시세판 갱신 버튼(영역 밖), 전투력 시뮬레이터 결과 띠(영역 밖), 캐릭터 팔찌 효율(캐릭터 페이지 영역 안).
import { test, expect, characterPath, gotoReady } from "../support/fixtures.mjs";

const tip = (page) => page.locator("[data-slot=tooltip-content]");

// Hover, and the popup is there well before Base UI's own 600 ms wait.
const opensAtOnce = async (page, trigger) => {
  await trigger.scrollIntoViewIfNeeded();
  await expect(tip(page)).toHaveCount(0);
  await trigger.hover();
  await expect(tip(page)).toBeVisible({ timeout: 250 });
};

test("시세판 갱신 버튼: 마우스를 올리면 바로 열린다 @regression", async ({ page }) => {
  await gotoReady(page, "/market");
  await opensAtOnce(page, page.getByRole("button", { name: "시세 갱신" }));
});

test("전투력 시뮬레이터 결과 띠: 마우스를 올리면 바로 열린다 @regression", async ({ page }) => {
  await gotoReady(page, `/tools/combat-power?character=${encodeURIComponent("전투력젬바꿈")}`);
  await opensAtOnce(page, page.getByText(/^지금 아크 그리드 효율/).getByRole("button", { name: /^보스 피해 환산/ }));
});

test("캐릭터 팔찌 효율: 마우스를 올리면 바로 열린다 @regression", async ({ page }) => {
  await gotoReady(page, characterPath("상세"));
  await opensAtOnce(page, page.getByRole("button", { name: /^팔찌 효율/ }));
});
