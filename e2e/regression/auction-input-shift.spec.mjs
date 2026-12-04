// 회귀(web #2354): 경매 입찰가 계산에 가격을 넣어도 화면이 흔들리지 않는다. 고치기 전에는 입력 칸 아래 안내 줄(40px)이
// 사라지며 결과가 위로 올라가고, 입찰가 표의 행이 45 → 80px로 커지고, 추천 카드의 줄이 내려가고, 넓은 화면에서는 숫자 칸
// 폭이 바뀌었다. 지금은 처음부터 그 자리를 잡아 둔다: 안내 줄은 숨겨도 자리를 지키고, 표 · 추천 카드는 7자리 결과
// 크기의 숨은 자리 잡이 위에 그린다. 7자리 입찰가(아이템 가격 10,000,000)까지 같은 자리 안이다.
import { test, expect, gotoReady } from "../support/fixtures.mjs";
import { shiftsDuring, watchShifts } from "../support/shifts.mjs";

const PRICE = "아이템 가격 (거래소 최저가)";

for (const price of ["100000", "10000000"])
  for (const width of [320, 360, 390, 1280])
    test(`경매 입찰가: 가격 ${price} 입력에 흔들림 0 @${width} @regression`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await watchShifts(page);
      await gotoReady(page, "/tools/auction");
      const pick = page.getByRole("region", { name: "이 값까지 입찰하세요" });
      // Before a price: no copy button yet (the held boxes are not read or reached).
      await expect(pick.getByRole("button", { name: /복사$/ })).toHaveCount(0);
      await expect(page.locator("main table tbody").getByRole("button", { name: /복사$/ })).toHaveCount(0);

      const rows = () => page.locator("main table tbody tr").evaluateAll((all) => all.map((r) => Math.round(r.getBoundingClientRect().height)));
      const before = await rows();
      const shift = await shiftsDuring(page, async () => {
        await page.getByRole("textbox", { name: PRICE }).fill(price);
        await expect(page.locator("tbody tr[data-pick]")).toHaveCount(1);
      });
      if (process.env.SHOTS_DIR && (width === 320 || width === 1280))
        await page.locator("main").screenshot({ path: `${process.env.SHOTS_DIR}/auction-input-shift-${price}-${width}.png` });
      expect(shift.all, `흔들림 (${shift.moved})`).toBe(0);
      expect(await rows(), "표의 행 높이").toEqual(before);

      // One answer is read: the card's copy button and the six bid buttons, nothing from the held boxes.
      await expect(pick.getByRole("button", { name: /^추천 입찰 상한 [\d,]+G 복사$/ })).toHaveCount(1);
      await expect(page.locator("main table tbody").getByRole("button", { name: /입찰가 [\d,]+G 복사$/ })).toHaveCount(6);
      await expect(page.getByText("가격을 넣으면 인원에 맞는 입찰가를 계산해요.")).toBeHidden();
    });
