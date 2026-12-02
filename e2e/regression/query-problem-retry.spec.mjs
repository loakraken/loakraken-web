// 회귀(#2229 리뷰 P3): 캐릭터 화면의 '불러오지 못했어요' 칸(QueryProblem)은 다시 눌러도 소용없는 경우 '다시 시도'를 두지
// 않는다 — 기록 기능이 꺼짐(CHARACTER_HISTORY_DISABLED), 연결 설정 전(LOST_ARK_NOT_CONFIGURED · FRONTEND_API_NOT_CONFIGURED).
// 다시 해 볼 만한 실패(일시 오류)에는 그대로 있다. 이 칸을 쓰는 화면마다 한 판: 통계 탭 기록 · 칭호 기록, 원정대 탭 칭호.
import { test, expect, characterPath } from "../support/fixtures.mjs";

const RETRY = { name: "다시 시도" };
/** The browser route's own failure shape (lib/character/client.ts getJson): no envelope, the error's code and status. */
const failWith = (code, status) => async (route) =>
  route.fulfill({ status, contentType: "application/json", body: JSON.stringify({ ok: false, error: { code, status } }) });

test.use({ allowConsoleErrors: true });

test("통계 탭 기록: 꺼짐이면 '다시 시도' 없음, 일시 오류면 있음 @regression", async ({ page }) => {
  // The mock answers 503 CHARACTER_HISTORY_DISABLED for '기록끔'.
  await page.goto(characterPath("기록끔", "stats"));
  const off = page.getByRole("region", { name: "아이템 레벨", exact: true });
  await expect(off.getByRole("alert")).toContainText("기록 기능이 꺼져 있어요");
  await expect(off.getByRole("button", RETRY)).toHaveCount(0);
  // The disabled table toggle's reason (the first box) no longer offers a retry either.
  await expect(page.getByRole("button", { name: "기록 보기" })).not.toHaveAccessibleDescription(/다시 시도/);

  await page.route("**/api/characters/history**", failWith("LOST_ARK_API_ERROR", 502));
  await page.goto(characterPath("상세", "stats"));
  const failed = page.getByRole("region", { name: "아이템 레벨", exact: true });
  await expect(failed.getByRole("alert")).toBeVisible();
  await expect(failed.getByRole("button", RETRY)).toBeVisible();
});

test("통계 탭 칭호 기록: 연결 설정 전이면 '다시 시도' 없음 @regression", async ({ page }) => {
  await page.route("**/api/characters/titles**", failWith("FRONTEND_API_NOT_CONFIGURED", 503));
  await page.goto(characterPath("상세", "stats"));
  const titles = page.getByRole("region", { name: "칭호 기록", exact: true });
  await expect(titles.getByRole("alert")).toContainText("조회 서비스 연결을 준비하고 있어요");
  await expect(titles.getByRole("button", RETRY)).toHaveCount(0);
});

// 원정대 탭: the 칭호 view's titles come from the browser (the 캐릭터 view's roster comes inside the character answer,
// so its own failure path is not one a browser test can reach; it is the same QueryProblem).
test("원정대 탭 칭호: 연결 설정 전이면 '다시 시도' 없음, 일시 오류면 있음 @regression", async ({ page }) => {
  await page.route("**/api/characters/titles**", failWith("LOST_ARK_NOT_CONFIGURED", 503));
  await page.goto(characterPath("상세", "siblings"));
  await page.getByRole("tab", { name: "칭호", exact: true }).click();
  const titles = page.getByRole("region", { name: "원정대 칭호", exact: true });
  await expect(titles.getByRole("alert")).toContainText("조회 서비스 연결을 준비하고 있어요");
  await expect(titles.getByRole("button", RETRY)).toHaveCount(0);

  await page.unroute("**/api/characters/titles**");
  await page.route("**/api/characters/titles**", failWith("LOST_ARK_API_ERROR", 502));
  await page.goto(characterPath("상세", "siblings"));
  await page.getByRole("tab", { name: "칭호", exact: true }).click();
  const failed = page.getByRole("region", { name: "원정대 칭호", exact: true });
  await expect(failed.getByRole("alert")).toContainText("칭호 기록을 불러오지 못했어요");
  await expect(failed.getByRole("button", RETRY)).toBeVisible();
});