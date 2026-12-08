// 경매 입찰가(web #72·#81). 계산 기준은 lib/tools/auction.ts 주석(분배 수수료는 낙찰액 전체의 5%, 2025-07-23 공식 공지):
// 거래소 수수료 5%(올림), 판매 손익 분기 = (가격 − 수수료) × (n−1) ÷ (n − 0.05), 직접 사용 = 가격 × (n−1) ÷ (n − 0.05),
// 선점 = 판매 손익 분기 ÷ 1.1, 금액은 골드 단위 내림. 기대값은 계산 검증 12-05 표와 같다.
import { test, expect, expectNoHorizontalOverflow } from "../support/fixtures.mjs";

const priceBox = (page) => page.getByRole("textbox", { name: "아이템 가격 (거래소 최저가)" });
const customParty = (page) => page.getByRole("textbox", { name: /직접 입력/ }).or(page.getByRole("spinbutton", { name: /직접 입력/ }));
const bidRow = (page, name) => page.getByRole("region", { name: "입찰가" }).getByRole("row").filter({ has: page.getByRole("rowheader", { name: new RegExp(`^${name}`) }) });

test.describe("경매 입찰가 @smoke", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/tools/auction");
    await expect(page.getByRole("heading", { level: 1, name: "경매 입찰가" })).toBeVisible();
    // 수화(hydration) 전에 입력하면 값이 덮일 수 있어, 로딩이 끝난 뒤 조작한다.
    await page.waitForLoadState("networkidle");
  });

  test("입찰 대조 100,000G·8인", async ({ page }) => {
    await priceBox(page).fill("100,000");
    const summary = page.getByRole("region", { name: "요약" });
    await expect(summary).toContainText("83,647G"); // 판매 손익 분기 = 95,000 × 7 ÷ 7.95 내림
    await expect(summary).toContainText("88,050G"); // 직접 사용 손익 분기 = 100,000 × 7 ÷ 7.95 내림
    await expect(summary).toContainText("95,000G"); // 판매하면 받는 골드
    await expect(summary).toContainText("5,000G"); // 수수료
    await expect(summary).toContainText("11,352G"); // 1인 분배금 = 83,647 × 0.95 ÷ 7 내림
    await expect(bidRow(page, "선점")).toContainText("76,042"); // 83,647 ÷ 1.1 내림
    await expectNoHorizontalOverflow(page);
  });

  test("수수료는 올림이다: 99,999G·8인", async ({ page }) => {
    await priceBox(page).fill("99999");
    const summary = page.getByRole("region", { name: "요약" });
    await expect(summary).toContainText("5,000G"); // 4,999.95 → 5,000
    await expect(summary).toContainText("83,646G"); // 94,999 × 7 ÷ 7.95 내림
    await expect(bidRow(page, "선점")).toContainText("76,041");
  });

  test("낙찰액 전체에서 5%를 떼고 나눈다: 280,000G·4인", async ({ page }) => {
    // 손익 분기 266,000 × 3 ÷ 3.95 = 202,025, 1인 202,025 × 0.95 ÷ 3 = 63,974, 직접 사용 280,000 × 3 ÷ 3.95 = 212,658.
    await priceBox(page).fill("280000");
    await page.getByRole("group", { name: "파티 인원" }).getByText("4인", { exact: true }).click();
    const summary = page.getByRole("region", { name: "요약" });
    await expect(summary).toContainText("202,025G");
    await expect(summary).toContainText("63,974G");
    await expect(summary).toContainText("212,658G");
    // The rule is folded under '자세히' (feedback #20), never removed.
    const more = page.locator("details").filter({ has: page.locator("summary", { hasText: "자세히" }) });
    await more.locator("summary").click();
    await expect(more.getByText("낙찰액 전체에서 5%를 떼고 나눠요.", { exact: false })).toBeVisible();
  });

  const PRESETS = [
    ["4인", 75_949, 72_151], // 직접 사용 100,000×3÷3.95, 판매 95,000×3÷3.95
    ["8인", 88_050, 83_647],
    ["16인", 94_043, 89_341], // 95,000×15÷15.95 = 89,341.7 내림
    ["30인", 96_828, 91_986], // 100,000×29÷29.95 = 96,828.0, 95,000×29÷29.95 = 91,986.6
  ];
  for (const [label, useMyself, breakEven] of PRESETS) {
    test(`프리셋 ${label}`, async ({ page }) => {
      await priceBox(page).fill("100000");
      await page.getByRole("group", { name: "파티 인원" }).getByText(label, { exact: true }).click();
      await expect(page.getByRole("radio", { name: label })).toBeChecked();
      const summary = page.getByRole("region", { name: "요약" });
      await expect(summary).toContainText(`${useMyself.toLocaleString("ko-KR")}G`);
      await expect(summary).toContainText(`${breakEven.toLocaleString("ko-KR")}G`);
    });
  }

  test("직접 입력: 범위 안이면 그 인원으로 계산한다", async ({ page }) => {
    await priceBox(page).fill("100000");
    await customParty(page).fill("6");
    // 6인: 직접 사용 100,000×5÷5.95 = 84,033, 판매 95,000×5÷5.95 = 79,831
    const summary = page.getByRole("region", { name: "요약" });
    await expect(summary).toContainText("84,033G");
    await expect(summary).toContainText("79,831G");
    await expect(customParty(page)).not.toHaveAttribute("aria-invalid", "true");
  });

  for (const value of ["1", "31", "abc"]) {
    test(`직접 입력 '${value}'은 범위 오류를 알리고 계산하지 않는다`, async ({ page }) => {
      await priceBox(page).fill("100000");
      await customParty(page).fill(value);
      await expect(page.getByRole("alert").filter({ hasText: "2~30명 사이로 입력해 주세요." })).toBeVisible();
      await expect(customParty(page)).toHaveAttribute("aria-invalid", "true");
      // The shown hint line, not its hidden sizer of the same words.
      await expect(page.locator("form p").filter({ hasText: "인원을 2~30명으로 고치면 계산해요." })).toBeVisible();
    });
  }

  const PRICE_ERRORS = [
    ["12a", "숫자만 입력해 주세요."],
    ["0", "1골드 이상 입력해 주세요."],
    ["100000000", "99,999,999골드 이하로 입력해 주세요."],
  ];
  for (const [value, message] of PRICE_ERRORS) {
    test(`가격 '${value}'은 '${message}'`, async ({ page }) => {
      await priceBox(page).fill(value);
      await expect(page.getByRole("alert").filter({ hasText: message })).toBeVisible();
      await expect(priceBox(page)).toHaveAttribute("aria-invalid", "true");
      await expect(page.getByRole("region", { name: "요약" })).toContainText("—");
    });
  }

  test("파티 인원을 화살표 키로 고른다", async ({ page }) => {
    await page.getByRole("radio", { name: "8인" }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("radio", { name: "16인" })).toBeChecked();
  });

  test("계산 조건이 주소에 남아 새로고침해도 유지된다", async ({ page }) => {
    await priceBox(page).fill("100000");
    await page.getByRole("group", { name: "파티 인원" }).getByText("4인", { exact: true }).click();
    await expect(page).toHaveURL(/price=100000/);
    await expect(page).toHaveURL(/party=4/);
    await page.reload();
    await expect(priceBox(page)).toHaveValue(/100,?000/);
    await expect(page.getByRole("radio", { name: "4인" })).toBeChecked();
    await expect(page.getByRole("region", { name: "요약" })).toContainText("72,151G");
  });
});
