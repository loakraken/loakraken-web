// 회귀(#2435): 폰(699px 이하)에서 캐릭터 전투 탭의 첫 화면 아래 패널 아홉 개는 화면 가까이 올 때까지 레이아웃과 그리기를
// 미룬다(content-visibility: auto). 한 번에 다 그리던 일이 첫 화면을 그리는 긴 작업의 대부분이었다. 첫 화면에 걸친 장비 패널과
// 넓은 화면은 그대로이고, 끝까지 내렸다가 다시 올려도 흔들림이 없으며, 다 그린 뒤의 패널 위치는 미루지 않을 때와 같다.
import { test, expect, gotoReady, characterPath } from "../support/fixtures.mjs";
import { watchShifts, shiftsSince } from "../support/shifts.mjs";

const DEFERRED = ["보석", "아크 그리드", "카드", "순위", "특성", "각인", "아크 패시브", "조회수", "스킬"];

/** Each combat panel's content-visibility, by title. */
const visibility = (page) =>
  page.evaluate(
    (names) =>
      Object.fromEntries(
        ["장비", ...names].map((name) => {
          const panel = document.querySelector(`#character-main section[aria-label="${name}"]`);
          return [name, panel ? getComputedStyle(panel).contentVisibility : "없음"];
        }),
      ),
    DEFERRED,
  );

/** Each combat panel's top on the page, by title. */
const tops = (page) =>
  page.evaluate(
    (names) =>
      Object.fromEntries(
        ["장비", ...names].map((name) => {
          const panel = document.querySelector(`#character-main section[aria-label="${name}"]`);
          return [name, panel ? Math.round(panel.getBoundingClientRect().top + scrollY) : null];
        }),
      ),
    DEFERRED,
  );

/** Walks the page to its end and back in 300px steps (set scroll, as a finger does), then waits for it to settle. */
async function walk(page) {
  for (const step of [300, -300])
    for (let i = 0; i < 100; i += 1) {
      const end = await page.evaluate((by) => {
        scrollBy(0, by);
        return by > 0 ? scrollY + innerHeight >= document.documentElement.scrollHeight - 2 : scrollY <= 0;
      }, step);
      await page.waitForTimeout(50);
      if (end) break;
    }
  await page.waitForTimeout(500);
}

test.describe("캐릭터 패널 그리기 미루기 @regression", () => {
  for (const width of [320, 360, 390]) {
    test(`${width}: 첫 화면 아래 패널만 미루고, 끝까지 내렸다 올려도 흔들림 0`, async ({ page }, testInfo) => {
      test.skip(testInfo.project.name !== "desktop-1440", "폭은 각 시험이 정한다");
      await page.setViewportSize({ width, height: 800 });
      await watchShifts(page);
      await gotoReady(page, characterPath("상세"));
      expect(await visibility(page)).toEqual(
        Object.fromEntries([["장비", "visible"], ...DEFERRED.map((name) => [name, "auto"])]),
      );
      await walk(page);
      const shifts = await shiftsSince(page);
      expect(shifts.all, `흔들림: ${shifts.moved}`).toBe(0);
      // 다 그린 뒤의 위치는 미루지 않은 같은 화면과 같다(미룬 높이는 처음 그릴 때까지만 쓴다).
      const drawn = await tops(page);
      await page.addStyleTag({ content: "section[data-defer] { content-visibility: visible !important; }" });
      expect(drawn).toEqual(await tops(page));
    });
  }

  test("1440 · 768: 미루지 않는다", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-1440", "폭은 각 시험이 정한다");
    for (const width of [1440, 768]) {
      await page.setViewportSize({ width, height: 900 });
      await gotoReady(page, characterPath("상세"));
      expect(Object.values(await visibility(page)).every((value) => value === "visible"), `${width}px`).toBe(true);
    }
  });

  test("360: 아직 그리지 않은 패널의 글도 페이지 안 찾기로 닿는다", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-1440", "폭은 각 시험이 정한다");
    await page.setViewportSize({ width: 360, height: 800 });
    await gotoReady(page, characterPath("상세"));
    const views = page.getByRole("region", { name: "조회수" });
    // 미룬 패널의 글은 innerText에 없지만 textContent와 찾기에는 있다.
    const text = (await views.locator("p").last().textContent()).trim().slice(0, 12);
    expect(text.length).toBeGreaterThan(5);
    const found = await page.evaluate((needle) => {
      const ok = window.find(needle);
      const rect = getSelection().getRangeAt(0).getBoundingClientRect();
      return { ok, inView: rect.height > 0 && rect.top >= 0 && rect.bottom <= innerHeight };
    }, text);
    expect(found).toEqual({ ok: true, inView: true });
  });
});
