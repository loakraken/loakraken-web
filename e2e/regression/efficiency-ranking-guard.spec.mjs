// 회귀(2부 날 막기 점검, PM 총괄 12-04; api #1333): CP_KILL_CARD로 비운 팔찌 · 젬 효율 랭킹은 unavailableReasonCode를
// GAME_UPDATE_UNSUPPORTED로 준다. 웹은 '0명 기준 · 아직 표본을 모으고 있어요'와 '조건에 맞는 캐릭터가 없어요', '집계 대상 0명'
// 대신 게임 업데이트 안내를 보인다(다른 막힌 화면과 같은 '업데이트로 계산 안 함'). 필드가 없는 답(환수사, 0명)은 오늘 그대로.
// 목 '도화가'가 막힌 답이다. 흔들림 없음(320 · 1280).
import { test, expect, expectNoHorizontalOverflow } from "../support/fixtures.mjs";
import { shiftsSince, watchShifts } from "../support/shifts.mjs";

const HELD = encodeURIComponent("도화가");

for (const width of [320, 1280])
  for (const [type, value] of [
    ["bracelets", "팔찌 효율"],
    ["gems", "젬 효율"],
  ])
    test(`${width} ${value}: 막힌 랭킹은 게임 업데이트 안내, 0명 · 표본 · 조건 문장 없음 @regression`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await watchShifts(page);
      await page.goto(`/rankings?type=${type}&className=${HELD}`);
      const main = page.locator("main");
      await expect(page.getByRole("status").filter({ hasText: "게임 업데이트로" })).toHaveText(
        `게임 업데이트로 바뀐 캐릭터 정보라 아직 ${value} 랭킹을 계산하지 않아요.`,
      );
      await expect(main).toContainText("공식 랭킹이 아니에요 · 업데이트로 계산 안 함");
      await expect(main).not.toContainText("표본");
      await expect(main).not.toContainText(/0명/);
      await expect(main).not.toContainText("조건에 맞는 캐릭터가 없어요");
      await page.waitForTimeout(500);
      const { all, moved } = await shiftsSince(page, 0);
      expect(all, `흔들림 (${moved})`).toBe(0);
      await expectNoHorizontalOverflow(page);
    });

test("필드가 없는 빈 랭킹(환수사)은 오늘 그대로: 표본 문장과 조건 문장 @regression", async ({ page }) => {
  await page.goto(`/rankings?type=gems&className=${encodeURIComponent("환수사")}`);
  const main = page.locator("main");
  await expect(main).toContainText("조건에 맞는 캐릭터가 없어요. 조건을 조금 넓혀 볼까요?");
  await expect(main).toContainText("아직 표본을 모으고 있어요");
  await expect(main).not.toContainText("업데이트로 계산 안 함");
});
