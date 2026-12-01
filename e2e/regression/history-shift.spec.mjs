// 회귀(PM 총괄 12-02): 캐릭터 통계 탭의 기록 그래프 — 기록이 오기 전 모양(그래프 세 칸 · 기록 표가 자리를 잡음)에서
// 기록이 온 뒤로 아무것도 움직이지 않는다: 기록 없음 · 기록 하나 · 기록 여럿, 320 · 1280. 기록이 하나뿐이면 그래프
// 자리에 '기록이 하나뿐이라 변화는 값이 바뀐 뒤부터 보여요.'(새 기록은 값이 바뀔 때만 생기므로 '다음 조회부터'가 아님).
import { test, expect, characterPath } from "../support/fixtures.mjs";
import { watchShifts, shiftMark, shiftsSince } from "../support/shifts.mjs";

const SINGLE = "기록이 하나뿐이라 변화는 값이 바뀐 뒤부터 보여요.";
const METRICS = ["아이템 레벨", "전투력", "원정대 레벨"];
/** One rendered frame after an answer: the state it sets is painted. */
const nextFrame = (page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));

const CASES = [
  // [mock name, what the answer draws]
  [
    "기록없음",
    async (page) => {
      // Every chart box says so (none left blank), the longer sentence once; the table toggle held, disabled.
      await expect(page.getByRole("region", { name: "아이템 레벨", exact: true })).toContainText("아직 기록이 없어요. 조회가 쌓이면 변화 그래프가 표시돼요.");
      for (const label of METRICS.slice(1))
        await expect(page.getByRole("region", { name: label, exact: true }).getByText("아직 기록이 없어요.", { exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: "기록 보기" })).toBeDisabled();
    },
  ],
  [
    "기록하나",
    async (page) => {
      for (const label of METRICS) {
        const panel = page.getByRole("region", { name: label, exact: true });
        await expect(panel).toContainText(SINGLE);
        // One record shows no change ('0' once re-confirmed later, '—' if never), never a rise or fall; no chart drawn.
        await expect(panel.locator("dl dd").nth(2)).toHaveText(/^(0|—)$/);
        await expect(panel.locator("svg")).toHaveCount(0);
      }
    },
  ],
  [
    "상세",
    async (page) => {
      for (const label of METRICS) {
        const panel = page.getByRole("region", { name: label, exact: true });
        await expect(panel.locator("svg").first()).toBeVisible();
        await expect(panel).not.toContainText(SINGLE);
      }
    },
  ],
];

for (const width of [320, 1280])
  for (const [name, drawn] of CASES)
    test(`${width} ${name}: 통계 탭 기록이 와도 아무것도 움직이지 않는다 @regression`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      let release;
      const held = new Promise((r) => (release = r));
      await page.route("**/api/characters/history**", async (route) => {
        await held;
        await route.continue();
      });
      await watchShifts(page);
      const asked = page.waitForRequest((r) => r.url().includes("/api/characters/history"));
      // Not gotoReady: the held request keeps the network busy.
      await page.goto(characterPath(name, "stats"), { waitUntil: "domcontentloaded" });
      // The charts' own loading line (the title-record panel below says the same words).
      await expect(page.getByRole("region", { name: "아이템 레벨", exact: true }).getByText("기록을 불러오고 있어요.")).toBeVisible();
      await asked;
      const mark = await shiftMark(page);
      release();
      await drawn(page);
      await nextFrame(page);
      const shift = await shiftsSince(page, mark);
      expect(shift.all, `흔들림 (${shift.moved})`).toBe(0);
    });
