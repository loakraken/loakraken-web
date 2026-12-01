// 회귀(web #2017 CI, React #418): 캐릭터 화면의 '11월 29일 오전 5:22' 같은 시각을 서버(Node)는 '오전', 한 WebKit은
// 'AM'으로 써서, 첫 클라이언트 그림이 서버 HTML과 달라 React가 그 부분을 버리고 다시 그렸다(아이폰, 흔들림 · 느림).
// 오전 · 오후를 엔진의 지역 자료가 아니라 우리 코드가 시(0~23)로 정한다. 여기서는 'AM'을 쓰는 엔진을 흉내 내고,
// 하이드레이션 오류는 fixture의 콘솔 확인이 잡는다(allowConsoleErrors 없음).
import { test, expect, characterPath, gotoReady } from "../support/fixtures.mjs";
import { fakeEnglishDayPeriod } from "../support/day-period.mjs";

for (const width of [390, 1280])
  test(`${width}: 'AM'을 쓰는 엔진에서도 캐릭터 화면 시각이 서버 HTML과 같다(하이드레이션 오류 없음) @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await fakeEnglishDayPeriod(page);
    await gotoReady(page, characterPath("상세"));
    // The fake is in: the engine's own Korean day period now reads AM / PM.
    expect(await page.evaluate(() => new Intl.DateTimeFormat("ko-KR", { hour: "numeric", timeZone: "UTC" }).format(0))).toMatch(/AM/);
    // Our clock text still says 오전 / 오후, as the server wrote it.
    const clock = page.getByText(/\d+월 \d+일 (오전|오후) \d+:\d\d/).first();
    await expect(clock).toBeVisible();
    await expect(page.getByText(/\d+월 \d+일 (AM|PM) \d+:\d\d/)).toHaveCount(0);
    await page.waitForTimeout(500);
  });
