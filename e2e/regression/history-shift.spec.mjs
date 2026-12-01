// 회귀(PM 총괄 12-02, #2229 리뷰): 캐릭터 통계 탭의 기록 그래프 — 기록이 오기 전 모양(그래프 세 칸 · 기록 표가 자리를
// 잡음)에서 답이 온 뒤로 아무것도 움직이지 않는다: 기록 없음 · 기록 하나 · 기록 여럿 · 기록 꺼짐(503) · 오류(500),
// 320 · 1280. 기록이 하나뿐이면 그래프 자리에 '기록이 하나뿐이라 변화는 값이 바뀐 뒤부터 보여요.'(새 기록은 값이 바뀔
// 때만 생기므로 '다음 조회부터'가 아님) — 스크린 리더에는 한 번. 누를 수 없는 '기록 보기'는 첫 칸의 줄이 이유.
import { test, expect, characterPath } from "../support/fixtures.mjs";
import { watchShifts, shiftMark, shiftsSince } from "../support/shifts.mjs";

const SINGLE = "기록이 하나뿐이라 변화는 값이 바뀐 뒤부터 보여요.";
const METRICS = ["아이템 레벨", "전투력", "원정대 레벨"];
const region = (page, label) => page.getByRole("region", { name: label, exact: true });
/** One rendered frame after an answer: the state it sets is painted. */
const nextFrame = (page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));

/** A problem in the first box (role alert, the site's own words); the other boxes say its title, hidden from readers. */
async function problemHeld(page, title) {
  const alert = region(page, "아이템 레벨").getByRole("alert");
  await expect(alert).toBeVisible();
  if (title) await expect(alert.locator("strong")).toHaveText(title);
  const said = await alert.locator("strong").innerText();
  for (const label of METRICS.slice(1)) {
    const line = region(page, label).locator('p[aria-hidden="true"]');
    await expect(line).toHaveText(said);
  }
  await expect(page.getByRole("button", { name: "기록 보기" })).toBeDisabled();
}

const CASES = [
  {
    name: "기록없음",
    drawn: async (page) => {
      // Every chart box says so (none left blank), the longer sentence once; the table toggle held, disabled, with
      // the first box's line as its reason.
      await expect(region(page, "아이템 레벨")).toContainText("아직 기록이 없어요. 조회가 쌓이면 변화 그래프가 표시돼요.");
      for (const label of METRICS.slice(1)) await expect(region(page, label).getByText("아직 기록이 없어요.", { exact: true })).toBeVisible();
      const button = page.getByRole("button", { name: "기록 보기" });
      await expect(button).toBeDisabled();
      await expect(button).toHaveAccessibleDescription("아직 기록이 없어요. 조회가 쌓이면 변화 그래프가 표시돼요.");
    },
  },
  {
    name: "기록하나",
    drawn: async (page) => {
      for (const label of METRICS) {
        const panel = region(page, label);
        await expect(panel).toContainText(SINGLE);
        // One record shows no change ('0' once re-confirmed later, '—' if never), never a rise or fall; no chart drawn.
        await expect(panel.locator("dl dd").nth(2)).toHaveText(/^(0|—)$/);
        await expect(panel.locator("svg")).toHaveCount(0);
      }
      // Read once: the copies in the other two panels are hidden from screen readers.
      await expect(page.locator('[aria-hidden="true"]').filter({ hasText: SINGLE })).toHaveCount(2);
    },
  },
  {
    name: "상세",
    drawn: async (page) => {
      for (const label of METRICS) {
        const panel = region(page, label);
        await expect(panel.locator("svg").first()).toBeVisible();
        await expect(panel).not.toContainText(SINGLE);
      }
    },
  },
  // History off (the mock answers 503 CHARACTER_HISTORY_DISABLED): every 통계 visit where history is off.
  { name: "기록끔", label: "기록끔", drawn: (page) => problemHeld(page, "기록 기능이 꺼져 있어요") },
  // A server failure (500): the generic problem, held the same way.
  { name: "상세", label: "오류 500", fail: 500, drawn: (page) => problemHeld(page, null) },
];

for (const width of [320, 1280])
  for (const { name, label = name, fail, drawn } of CASES)
    test(`${width} ${label}: 통계 탭 기록이 와도 아무것도 움직이지 않는다 @regression`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      let release;
      const held = new Promise((r) => (release = r));
      await page.route("**/api/characters/history**", async (route) => {
        await held;
        if (fail) await route.fulfill({ status: fail, contentType: "application/json", body: JSON.stringify({ code: "INTERNAL_ERROR", message: "error" }) });
        else await route.continue();
      });
      await watchShifts(page);
      const asked = page.waitForRequest((r) => r.url().includes("/api/characters/history"));
      // Not gotoReady: the held request keeps the network busy.
      await page.goto(characterPath(name, "stats"), { waitUntil: "domcontentloaded" });
      // The charts' own loading line (the title-record panel below says the same words).
      await expect(region(page, "아이템 레벨").getByText("기록을 불러오고 있어요.")).toBeVisible();
      await asked;
      const mark = await shiftMark(page);
      release();
      await drawn(page);
      await nextFrame(page);
      const shift = await shiftsSince(page, mark);
      expect(shift.all, `흔들림 (${shift.moved})`).toBe(0);
    });
