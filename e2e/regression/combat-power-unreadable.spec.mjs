// 회귀(QA v0.3.17 P2-2): api가 캐릭터의 값을 읽지 못해 계산하지 않은 줄(팔 보호구의 기본 공격력(+N) 등,
// reasonCode CHARACTER_DATA_UNREADABLE, 백엔드와 11-30 맞춤)은 '계산하지 않음'과 api 문장이다. '계산 준비 중'도,
// 띠의 '계산식을 확인하고 있어'도 아니다(같은 종류의 어긋남: v0.3.15 RC P1-1). 목 '완갑읽지못함': 완갑 줄만 그 이유로
// 막히고 나머지는 계산된다.
import { test, expect, gotoReady, expectNoHorizontalOverflow, chooseOption } from "../support/fixtures.mjs";

const NAME = "완갑읽지못함";
const SENTENCE = "팔 보호구의 기본 공격력(+N)을 읽지 못해 계산하지 않았습니다.";

for (const width of [320, 1280])
  test(`${width} 읽지 못한 값으로 계산하지 않은 줄은 '계산하지 않음'과 api 문장, 띠도 같은 말 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await gotoReady(page, `/tools/combat-power?character=${encodeURIComponent(NAME)}`);
    const changes = page.getByRole("region", { name: "바꾼 것" });
    const band = page.getByRole("region", { name: /전투력$/ });

    // The arm guard alone: nothing computed, the band says why in the same words as the row.
    await chooseOption(page, page.getByRole("combobox", { name: "팔 보호구 단계" }), "15");
    const guard = changes.getByRole("listitem").filter({ hasText: "팔 보호구" });
    await expect(guard).toContainText("계산하지 않음");
    await expect(guard).toContainText(SENTENCE);
    await expect(band).toContainText("바꾼 1개 항목은 반영하지 않았어요 · 계산하지 않음 1개.");

    // With a computed change beside it: only that one counts, the arm guard stays '계산하지 않음'.
    await chooseOption(page, page.getByRole("combobox", { name: "투구 품질" }), "100");
    await expect(band).toContainText("바꾼 2개 중 계산된 항목만 반영했어요 · 계산하지 않음 1개.");
    await expect(guard).toContainText("계산하지 않음");
    for (const where of [changes, band]) {
      await expect(where).not.toContainText("계산 준비 중");
      await expect(where).not.toContainText("계산식을 확인하고 있어");
    }
    await expectNoHorizontalOverflow(page);
  });
