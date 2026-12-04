// ERA_FILLING_NOTICE는 정확히 on일 때만 보인다(fail-closed, PM 총괄 12-04). 기본 서버는 이 값을 주지 않아
// 랭킹 · 통계에 그 줄이 없다(켜진 경우는 armor-off/era-filling-notice.spec).
import { test, expect } from "@playwright/test";

const LINE = "2부 개편 뒤 기록을 새로 모으고 있어";
const on = (process.env.ERA_FILLING_NOTICE ?? "").trim().toLowerCase() === "on";

for (const path of ["/rankings", "/rankings?type=roster", "/stats"]) {
  test(`${path}: 스위치가 없으면 채워지는 중 줄도 없다`, async ({ request }) => {
    test.skip(on, "ERA_FILLING_NOTICE is on for this server");
    const html = await (await request.get(path)).text();
    expect(html.includes(LINE)).toBe(false);
  });
}
