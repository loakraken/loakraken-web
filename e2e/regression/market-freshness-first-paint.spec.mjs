// 회귀(bot-notes:22 CI 흔들림 12-02, #2282 e2e): 시세판 아래 '… 기준 · 등락: 전일 평균가 대비' 줄은 오른쪽의 44px 갱신
// 단추에 가운데 맞춰지는데, 첫 HTML이 그 말과 갱신 단추 사이에서 끊겨 그려지면 말이 13px 위에 있다가 단추가 오며 내려갔다
// (CI: +13.422px = (44 − 17.2) / 2, 깨기 전). 단추 자리는 줄의 시작 태그부터, 단추 상자는 자기 시작 태그부터 잡혀 있어
// 어디서 끊겨도 말과 줄은 그대로. 넓은 화면(한 줄)과 휴대폰(단추가 다음 줄)에서 본다.
import { test, expect, gotoReady } from "../support/fixtures.mjs";

// The cuts a split first HTML can show, replayed on the live row (measured and put back in the same task, so React
// never sees them): the control not yet there; its start tag only; its words without the button.
const CUTS = ["갱신 단추 전", "갱신 단추 시작 태그만", "갱신 단추의 말만"];

for (const width of [1280, 860, 390, 320])
  test(`${width}: 시세판 갱신 줄 — 첫 HTML이 말과 갱신 단추 사이 · 단추 안에서 끊겨도 말과 줄이 그대로 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await gotoReady(page, "/market?q=zzz");
    const row = page.locator('[class*="freshness"]').filter({ hasText: "등락: 전일 평균가 대비" });
    await expect(row.locator('[data-slot="data-refresh-state"] button')).toBeVisible();
    const moved = await row.evaluate((row, cuts) => {
      const note = row.querySelector("p");
      const control = row.querySelector(':scope > [data-slot="data-refresh-state"]');
      const box = (el) => {
        const r = el.getBoundingClientRect();
        return `${r.x.toFixed(1)},${r.y.toFixed(1)} ${r.width.toFixed(1)}x${r.height.toFixed(1)}`;
      };
      const whole = { note: box(note), row: box(row) };
      const out = [];
      for (const cut of cuts) {
        const taken = [];
        if (cut === "갱신 단추 전") taken.push([row, control]);
        else if (cut === "갱신 단추 시작 태그만") for (const kid of [...control.childNodes]) taken.push([control, kid]);
        else {
          // The button is the control's last part (the words come first), so it goes back at the end.
          const button = control.querySelector("button");
          taken.push([button.parentElement, button]);
        }
        for (const [, node] of taken) node.remove();
        const now = { note: box(note), row: box(row) };
        for (const [parent, node] of taken) parent.append(node);
        for (const key of ["note", "row"])
          if (now[key] !== whole[key]) out.push(`${cut}: ${key} ${now[key]} → ${whole[key]}`);
      }
      return out;
    }, CUTS);
    expect(moved, "끊긴 첫 그림에서 바뀐 상자").toEqual([]);
  });
