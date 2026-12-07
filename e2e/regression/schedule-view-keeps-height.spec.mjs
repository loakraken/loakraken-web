// 회귀(A7): /schedule의 '일정 보기'(전체 / 공식 / 내 일정)를 바꿔도 화면이 밀리지 않는다(누른 직후 포함).
// 내 일정에 저장한 것이 없으면 내 일정 칸은 짧다. 공식 일정이 짧은 날(목 데이터의 홀수 날: 필드 보스 하나)에는 공식 →
// 내 일정에서 일정판이 줄면서, 한 단 화면(900px 아래)에서는 그 아래 '이번 주 모험 섬'이, 넓은 화면에서는 맨 아래 안내가
// 누른 사람 앞으로 끌려 올라왔다(a7-controls가 그런 날 밤에만 빨강). 이제 일정판은 바꾸기 직전 높이를 지킨다(data-kept).
// 지킨 자리는 빈칸이 아니다: 내 일정 칸이 그 자리를 채우고, 저장한 것이 없으면 안내 문구가 그 가운데에 온다. 폭이 바뀌면
// (창 크기, 폰 돌리기) 놓는다. 날짜와 시계는 고정한다(긴 날 10:00, 짧은 날 23:30). 누르기 전에 버튼을 화면 위쪽으로
// 스크롤해, 일정판 아래가 화면 안에 있게 한다.
import { test, expect, gotoReady } from "../support/fixtures.mjs";
import { shiftsDuring, watchShifts } from "../support/shifts.mjs";
import { pinScheduleDay, pinScheduleOddDay } from "../support/schedule-day.mjs";

const DAYS = [
  ["긴 날 10:00", (page) => pinScheduleDay(page)],
  ["짧은 날 23:30", (page) => pinScheduleOddDay(page, "23:30")],
];

const box = (locator) =>
  locator.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { top: Math.round(r.top + scrollY), bottom: Math.round(r.bottom + scrollY), height: Math.round(r.height) };
  });

for (const [clock, pin] of DAYS)
  for (const width of [360, 768, 1440])
    test(`@A7 /schedule ${clock} 일정 보기를 바꿔도 흔들림 0, 지킨 자리는 빈칸이 아니고 폭이 바뀌면 놓는다 @${width} @regression`, async ({ page }) => {
      const { answered } = await pin(page);
      await page.setViewportSize({ width, height: 900 });
      await watchShifts(page);
      await gotoReady(page, "/schedule");
      // The pinned day's answer in (before it the board is the server's copy of the real day), then settled.
      await answered;
      await page.waitForTimeout(500);
      const chips = page.getByRole("group", { name: "일정 보기" });
      // The board: the official groups' and 내 일정's common parent.
      const mine = page.locator("section[aria-labelledby='my-schedule-heading']");
      const board = mine.locator("xpath=..");
      const aside = page.getByRole("complementary", { name: "이번 주 모험 섬" });
      await expect(aside.getByRole("heading", { name: "이번 주 모험 섬" })).toBeVisible();
      const asideHeight = (await box(aside)).height;
      // Read from the chips (scrolled near the top, as after reading the day's list): what is under the board is then
      // on the screen. The a7 sweep got here by its earlier presses, which is why it went red only some nights.
      await chips.evaluate((el) => window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 80, behavior: "instant" }));
      await expect.poll(() => chips.evaluate((el) => Math.round(el.getBoundingClientRect().top))).toBeLessThan(120);

      // The side column and the page's last block (under the board on one column; the last block on any width), in
      // screen coordinates, and the scroll position.
      const under = () =>
        page.evaluate(() => {
          const rect = (el) => {
            const r = el?.getBoundingClientRect();
            return r ? { top: Math.round(r.top), bottom: Math.round(r.bottom) } : null;
          };
          const last = [...document.body.children].filter((el) => el instanceof HTMLElement && el.offsetHeight > 0).at(-1);
          return { side: rect(document.querySelector("aside[aria-label='이번 주 모험 섬']")), last: rect(last), scroll: Math.round(scrollY) };
        });
      const seen = (r) => !!r && r.top < 900 && r.bottom > 0;
      const press = async (name) => {
        const chip = chips.getByRole("button", { name, exact: true });
        const before = await under();
        const shift = await shiftsDuring(page, () => chip.click());
        const after = await under();
        console.log(`${clock} @${width} ${name}: ${JSON.stringify(before)} → ${JSON.stringify(after)}`);
        await expect(chip).toHaveAttribute("aria-pressed", "true");
        // What is under the board stays put on the screen. Read from the boxes, not only the layout-shift entries: a
        // block coming up from below the screen into it was not always reported as a shift (develop, 1139 → 387 at 360
        // with a shift of 0 here, while the a7 sweep's run caught it).
        expect(after.scroll, `${name}: 스크롤 위치`).toBe(before.scroll);
        for (const key of ["side", "last"])
          if (seen(before[key]) || seen(after[key]))
            expect(after[key].top, `${name}: ${key === "side" ? "옆 칸" : "맨 아래 칸"}이 화면에서 움직임`).toBe(before[key].top);
        // The side column keeps its own height: the kept board does not stretch its grid row (align-items: start).
        expect((await box(aside)).height, `${name}: 옆 칸 높이 그대로`).toBe(asideHeight);
        return shift;
      };

      // The a7 sweep's order (전체 is pressed at first), then back: nothing moves at all. One block leaves and another
      // comes in its place, and the kept board holds what is under it.
      for (const name of ["공식", "내 일정"]) {
        const shift = await press(name);
        expect(shift.all, `${name} 누른 뒤 흔들림 (${shift.moved})`).toBe(0);
      }

      // 내 일정 with nothing saved: the no-entries line, and the kept room is the 내 일정 block's own (no gap under it).
      const empty = mine.getByText("아직 내 일정이 없어요.", { exact: false });
      await expect(empty).toBeVisible();
      const kept = await board.getAttribute("data-kept");
      console.log(`${clock} @${width}: 일정판 data-kept ${kept === null ? "없음(줄지 않음)" : "있음"}`);
      if (kept !== null) {
        const [b, m] = [await box(board), await box(mine)];
        expect(m.bottom, "내 일정 칸이 지킨 자리 끝까지").toBe(b.bottom);
        // The line in the middle of the room under the note (its text box, not the stretched paragraph).
        const centred = await empty.evaluate((el) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          const text = range.getBoundingClientRect();
          const own = el.getBoundingClientRect();
          return Math.abs((text.top + text.bottom) / 2 - (own.top + own.bottom) / 2);
        });
        expect(centred, "안내 문구가 지킨 자리 가운데").toBeLessThanOrEqual(2);
      }
      for (const name of ["공식", "전체"]) {
        const shift = await press(name);
        expect(shift.all, `${name} 누른 뒤 흔들림 (${shift.moved})`).toBe(0);
      }

      // 전체 ↔ 내 일정 directly: 내 일정 stays and the official groups above it go or come back, so the 내 일정 block
      // itself may move with them (the view asked for). Logged; what is under the board never moves (press checks it).
      for (const name of ["내 일정", "전체"]) {
        const shift = await press(name);
        console.log(`${clock} @${width}: 전체↔내 일정 ${name}: 흔들림 ${shift.all} (${shift.moved})`);
        expect(shift.moved, `${name}: 옆 칸이 움직임`).not.toContain("aside");
      }

      // A width change lets go of the kept height (the page reflows for the new width anyway). Logged: what moves in
      // a resize is the browser's own reflow, the same on a board that kept nothing.
      const resized = await shiftsDuring(page, () => page.setViewportSize({ width: width + 30, height: 900 }));
      console.log(`${clock} @${width}: 폭 바꿈 흔들림 ${resized.all} (${resized.moved})`);
      await expect(board).not.toHaveAttribute("data-kept");
    });
