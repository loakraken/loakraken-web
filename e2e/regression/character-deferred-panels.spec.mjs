// 회귀(#2435): 폰(699px 이하)에서 캐릭터 전투 탭의 첫 화면 아래 패널 아홉 개는 화면 가까이 올 때까지 레이아웃과 그리기를
// 미룬다(content-visibility: auto). 한 번에 다 그리던 일이 첫 화면을 그리는 긴 작업의 대부분이었다. 첫 화면에 걸친 장비 패널과
// 넓은 화면은 그대로이고, 끝까지 내렸다가 다시 올려도 흔들림이 없으며, 다 그린 뒤의 패널 위치는 미루지 않을 때와 같다.
// 리뷰(#2439): 정해 둔 높이는 내용이 다 찬 캐릭터 기준이다. 내용이 적은 캐릭터에서 위 패널을 그리지 않은 채 아래로 건너뛴 뒤
// 위로 올라와도, 읽던 자리는 스크롤한 만큼만 움직인다(스크롤 앵커링이 있는 브라우저에서만 미룬다. Safari는 webkit/ 쪽 spec).
import { test, expect, gotoReady, characterPath } from "../support/fixtures.mjs";
import { watchShifts, shiftsSince } from "../support/shifts.mjs";
import { jumpThenClimb, mark, rankSettled, readingSpot, scrollDownTo, undrawnAbove } from "../support/deferred-panels.mjs";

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

  // 희소(목): 아크 그리드 없음, 보석·카드 하나, 순위 없음, 카드 기록 없음. 정해 둔 높이와 실제 높이가 크게 다르다.
  for (const width of [320, 360, 390]) {
    test(`${width}: 내용이 적은 캐릭터도 아래로 건너뛴 뒤 올라오면 읽던 자리는 스크롤한 만큼만 움직인다`, async ({ page }, testInfo) => {
      test.skip(testInfo.project.name !== "desktop-1440", "폭은 각 시험이 정한다");
      await page.setViewportSize({ width, height: 800 });
      await gotoReady(page, characterPath("희소"));
      await rankSettled(page);
      expect(Object.values(await visibility(page)), "미루는 패널").toContain("auto");
      const { left, moved } = await jumpThenClimb(page);
      // The path really leaves panels above undrawn (else it would check nothing).
      expect(left.length, "건너뛴 뒤 그리지 않은 패널").toBeGreaterThan(0);
      expect(moved, `그리지 않고 지나친 패널: ${left.join(", ")}`).toEqual([]);
    });
  }

  // 리뷰(#2439): 뒤로 가기와 새로고침은 스크롤 위치(숫자)를 되살린다. 그 위의 패널이 아직 그려지지 않았으면 그 높이는 정해 둔
  // 값이라, 이 캐릭터의 내용에서 구한 높이가 맞아야 읽던 패널로 돌아온다(틀리면 다른 패널이 그 자리에 온다).
  for (const how of ["뒤로 가기", "새로고침"]) {
    test(`360: 내용이 적은 캐릭터를 읽다가 ${how}로 돌아오면 같은 패널이 같은 자리에 있다`, async ({ page }, testInfo) => {
      test.skip(testInfo.project.name !== "desktop-1440", "폭은 각 시험이 정한다");
      await page.setViewportSize({ width: 360, height: 800 });
      await gotoReady(page, characterPath("희소"));
      await rankSettled(page);
      await page.waitForLoadState("networkidle");
      // Down to 특성 (short of the page's end, where a restored offset would only be clamped).
      await scrollDownTo(page, "특성");
      await mark(page);
      const before = await readingSpot(page);
      expect(before.panel, "읽던 패널").not.toBeNull();
      if (how === "뒤로 가기") {
        await page.goto("/");
        await page.goBack();
      } else await page.reload();
      await page.waitForLoadState("networkidle");
      // The page was built anew (not kept whole by the back cache), and panels above the one being read were not drawn
      // on the way: the offset was read against their given heights (else the test would check nothing).
      expect(await undrawnAbove(page, before.panel), `${before.panel} 위의 그리지 않은 패널`).not.toEqual([]);
      const where = async () => {
        const now = await readingSpot(page);
        return { panel: now.panel, near: Math.abs(now.top - before.top) <= 2, y: now.y, marked: now.marked };
      };
      await expect.poll(where, { message: `돌아온 자리 (떠날 때 ${before.panel} ${before.top}px, y ${before.y})` }).toEqual({
        panel: before.panel,
        near: true,
        y: before.y,
        marked: false,
      });
    });
  }

  // 리뷰(#2439 · #2445): 순위 집계에 없는 캐릭터는 서버가 받은 404로 순위 패널이 처음부터 안내 한 줄이다. 그리기 전에
  // 잡아 둔 높이도 그 한 줄이어야 한다(순위 칸 자리를 잡으면 그리는 순간 ~700px 줄어든다).
  test("360: 순위 집계에 없는 캐릭터의 순위 패널은 그리기 전 높이와 그린 높이가 같다", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-1440", "폭은 각 시험이 정한다");
    await page.setViewportSize({ width: 360, height: 800 });
    // The browser's own rank ask is held until the end: the height comes from the server's answer alone (the
    // case that once kept the ranked boxes' room while the ask ran).
    let release;
    const held = new Promise((resolve) => (release = resolve));
    await page.route(/\/api\/characters\/rank\?/, async (route) => {
      await held;
      await route.continue().catch(() => {});
    });
    // Not gotoReady: network idle never comes while the ask is held.
    await page.goto(characterPath("미관측"));
    await page.getByRole("region", { name: "순위", exact: true }).getByText("아직 순위 집계에 들어가지 않은 캐릭터예요.").waitFor({ state: "attached" });
    await page.waitForLoadState("load");
    const rank = () =>
      page.evaluate(() => {
        const panel = document.querySelector('#character-main section[aria-label="순위"]');
        return {
          drawn: panel.querySelector("h2").checkVisibility({ contentVisibilityAuto: true }),
          height: Math.round(panel.getBoundingClientRect().height * 10) / 10,
        };
      });
    const before = await rank();
    // Below the first screen and not drawn yet: its height is the given one (else this would check nothing).
    expect(before.drawn, "그리기 전").toBe(false);
    await page.addStyleTag({ content: "section[data-defer] { content-visibility: visible !important; }" });
    const after = await rank();
    expect(after.drawn).toBe(true);
    expect(Math.abs(after.height - before.height), `잡아 둔 ${before.height}px, 그린 ${after.height}px`).toBeLessThanOrEqual(2);
    await expect(page.getByRole("region", { name: "순위", exact: true }).getByText("아직 순위 집계에 들어가지 않은 캐릭터예요.")).toBeVisible();
    release();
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
      const rect = ok && getSelection().rangeCount ? getSelection().getRangeAt(0).getBoundingClientRect() : null;
      return { ok, inView: !!rect && rect.height > 0 && rect.top >= 0 && rect.bottom <= innerHeight };
    }, text);
    expect(found).toEqual({ ok: true, inView: true });
  });
});
