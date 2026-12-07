// 회귀(A7): /schedule의 '일정 보기'(전체 / 공식 / 내 일정)를 바꿔도 화면이 밀리지 않는다(누른 직후 포함).
// 내 일정에 저장한 것이 없으면 내 일정 칸은 짧다. 공식 일정이 짧은 날(목 데이터의 홀수 날: 필드 보스 하나)에는 공식 →
// 내 일정에서 일정판이 줄면서, 한 단 화면(900px 아래)에서는 그 아래 '이번 주 모험 섬'이, 넓은 화면에서는 맨 아래 안내가
// 누른 사람 앞으로 끌려 올라왔다(a7-controls가 그런 날 밤에만 빨강). 이제 일정판은 바꾸기 직전 화면에 보이던 높이를
// 지킨다(data-kept). 화면 아래로 넘친 부분은 지키지 않는다: 내 일정이 길어도 공식으로 바꾸면 화면보다 큰 빈칸이 남지 않는다.
// 지킨 자리는 빈칸이 아니다: 내 일정 칸이 그 자리를 채우고, 저장한 것이 없으면 안내 문구가 그 가운데에 온다. 이미 보이는
// 보기를 다시 누르면 아무것도 지키지 않는다. 폭이 바뀌면(창 크기, 폰 돌리기) 놓는다. 날짜와 시계는 고정한다(긴 날 10:00,
// 짧은 날 23:30). 누르기 전에 버튼을 화면 위쪽으로 스크롤해, 일정판 아래가 화면 안에 있게 한다.
import { test, expect, gotoReady } from "../support/fixtures.mjs";
import { shiftsDuring, watchShifts } from "../support/shifts.mjs";
import { pinScheduleDay, pinScheduleOddDay } from "../support/schedule-day.mjs";

const SCREEN = 900;
const DAYS = [
  ["긴 날 10:00", (page) => pinScheduleDay(page)],
  ["짧은 날 23:30", (page) => pinScheduleOddDay(page, "23:30")],
];

const box = (locator) =>
  locator.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { top: Math.round(r.top + scrollY), bottom: Math.round(r.bottom + scrollY), height: Math.round(r.height) };
  });

// The side column and the page's last block (under the board on one column; the last block on any width), in screen
// coordinates, and the scroll position.
const under = (page) =>
  page.evaluate(() => {
    const rect = (el) => {
      const r = el?.getBoundingClientRect();
      return r ? { top: Math.round(r.top), bottom: Math.round(r.bottom) } : null;
    };
    const last = [...document.body.children].filter((el) => el instanceof HTMLElement && el.offsetHeight > 0).at(-1);
    return { side: rect(document.querySelector("aside[aria-label='이번 주 모험 섬']")), last: rect(last), scroll: Math.round(scrollY) };
  });
const seen = (r) => !!r && r.top < SCREEN && r.bottom > 0;

/** /schedule pinned (`pin`) at `width`, settled, with the view chips scrolled near the top of the screen. */
async function open(page, pin, width) {
  const pinned = await pin(page);
  await page.setViewportSize({ width, height: SCREEN });
  await watchShifts(page);
  await gotoReady(page, "/schedule");
  // The pinned day's answer in (before it the board is the server's copy of the real day), then settled.
  await pinned.answered;
  await page.waitForTimeout(500);
  const chips = page.getByRole("group", { name: "일정 보기" });
  // The board: the official groups' and 내 일정's common parent.
  const mine = page.locator("section[aria-labelledby='my-schedule-heading']");
  const board = mine.locator("xpath=..");
  const aside = page.getByRole("complementary", { name: "이번 주 모험 섬" });
  await expect(aside.getByRole("heading", { name: "이번 주 모험 섬" })).toBeVisible();
  const asideHeight = (await box(aside)).height;
  const toTop = async () => {
    // Read from the chips (scrolled near the top, as after reading the day's list): what is under the board is then
    // on the screen. The a7 sweep got here by its earlier presses, which is why it went red only some nights.
    await chips.evaluate((el) => window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 80, behavior: "instant" }));
    await expect.poll(() => chips.evaluate((el) => Math.round(el.getBoundingClientRect().top))).toBeLessThan(120);
  };
  await toTop();
  const press = async (name, label) => {
    const chip = chips.getByRole("button", { name, exact: true });
    const before = await under(page);
    const shift = await shiftsDuring(page, () => chip.click());
    // The view is in before anything is read (codex P3 #2495).
    await expect(chip).toHaveAttribute("aria-pressed", "true");
    const after = await under(page);
    console.log(`${label} ${name}: ${JSON.stringify(before)} → ${JSON.stringify(after)}`);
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
  return { chips, mine, board, press, toTop };
}

for (const [clock, pin] of DAYS)
  for (const width of [360, 768, 1440])
    test(`@A7 /schedule ${clock} 일정 보기를 바꿔도 흔들림 0, 지킨 자리는 빈칸이 아니고 폭이 바뀌면 놓는다 @${width} @regression`, async ({ page }) => {
      const { chips, mine, board, press } = await open(page, pin, width);
      const label = `${clock} @${width}`;

      // The view already shown (전체, at first): pressing it again keeps nothing (codex P3 #2495).
      await chips.getByRole("button", { name: "전체", exact: true }).click();
      await expect(board).not.toHaveAttribute("data-kept");

      // The a7 sweep's order (전체 is pressed at first), then back: nothing moves at all. One block leaves and another
      // comes in its place, and the kept board holds what is under it.
      for (const name of ["공식", "내 일정"]) {
        const shift = await press(name, label);
        expect(shift.all, `${name} 누른 뒤 흔들림 (${shift.moved})`).toBe(0);
      }

      // 내 일정 with nothing saved: the no-entries line, and the kept room is the 내 일정 block's own (no gap under it).
      const empty = mine.getByText("아직 내 일정이 없어요.", { exact: false });
      await expect(empty).toBeVisible();
      const kept = await board.getAttribute("data-kept");
      console.log(`${label}: 일정판 data-kept ${kept === null ? "없음(줄지 않음)" : "있음"}`);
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
        const shift = await press(name, label);
        expect(shift.all, `${name} 누른 뒤 흔들림 (${shift.moved})`).toBe(0);
      }

      // 전체 ↔ 내 일정 directly: 내 일정 stays and the official groups above it go or come back, so the 내 일정 block
      // itself may move with them (the view asked for). Logged; what is under the board never moves (press checks it).
      for (const name of ["내 일정", "전체"]) {
        const shift = await press(name, label);
        console.log(`${label}: 전체↔내 일정 ${name}: 흔들림 ${shift.all} (${shift.moved})`);
        expect(shift.moved, `${name}: 옆 칸이 움직임`).not.toContain("aside");
      }

      // A width change lets go of the kept height (the page reflows for the new width anyway). What moves in a resize
      // is the browser's own reflow, so it is measured against a board that kept nothing (PM-프론트 #2495): the same
      // pin, width and presses on a second page, whose kept height is let go by a 1px width round trip before the
      // same resize from the same scroll position. The branch moves no more than that, and never 내 일정.
      const scroll = await page.evaluate(() => Math.round(scrollY));
      const mineClass = await mine.evaluate((el) => `section.${el.className.split(" ")[0]}`);
      const resized = await shiftsDuring(page, () => page.setViewportSize({ width: width + 30, height: SCREEN }));
      await expect(board).not.toHaveAttribute("data-kept");
      const baseline = await resizedWithoutKept(page, pin, width, scroll);
      console.log(`${label}: 폭 바꿈 흔들림 이 브랜치 ${resized.all} (${resized.moved}) / 지킨 자리 없음 ${baseline.all} (${baseline.moved})`);
      expect(resized.all, `${label}: 폭 바꿈 흔들림이 지킨 자리 없는 일정판보다 큼`).toBeLessThanOrEqual(baseline.all);
      expect(resized.moved, `${label}: 폭 바꿈에 내 일정이 움직임`).not.toContain(mineClass);
    });

/**
 * The resize on a board that kept nothing: a second page with the same pin, width and presses as the test, the kept
 * height let go (a 1px width round trip, the release the page itself has), then scrolled to `scroll` and resized to
 * width + 30 as the test was.
 */
async function resizedWithoutKept(page, pin, width, scroll) {
  const other = await page.context().newPage();
  try {
    const { chips, board, press } = await open(other, pin, width);
    await chips.getByRole("button", { name: "전체", exact: true }).click();
    for (const name of ["공식", "내 일정", "공식", "전체", "내 일정", "전체"]) await press(name, "지킨 자리 없음");
    await other.setViewportSize({ width: width + 1, height: SCREEN });
    await expect(board).not.toHaveAttribute("data-kept");
    await other.setViewportSize({ width, height: SCREEN });
    await other.evaluate((top) => window.scrollTo({ top, behavior: "instant" }), scroll);
    await expect.poll(() => other.evaluate(() => Math.round(scrollY))).toBe(scroll);
    await other.waitForTimeout(500);
    await expect(board).not.toHaveAttribute("data-kept");
    return await shiftsDuring(other, () => other.setViewportSize({ width: width + 30, height: SCREEN }));
  } finally {
    await other.close();
  }
}

// A long 내 일정 (many entries on the day) → 공식 on the short day: the board keeps only what was on the screen at the
// press, so the room left under the short official list ends on the screen, never a blank taller than it that the
// reader would scroll through (codex P2 #2495). Nothing under the board moves either.
for (const width of [360, 1440])
  test(`@A7 /schedule 내 일정이 길 때 공식으로 바꾸면 화면에 보이던 높이만 지켜 화면보다 큰 빈칸이 없다 @${width} @regression`, async ({ page }) => {
    const label = `긴 내 일정 @${width}`;
    const { chips, mine, board, press, toTop } = await open(
      page,
      async (p) => {
        const pinned = await pinScheduleOddDay(p, "23:30");
        // 48 entries on the pinned day (one script: it runs before the page's own).
        await p.addInitScript(
          ({ key, date }) => {
            if (localStorage.getItem(key)) return;
            const pad = (n) => String(n).padStart(2, "0");
            const entries = Array.from({ length: 48 }, (_, i) => ({ id: `t${i}`, title: `긴 내 일정 ${i + 1}`, date, time: `${pad(8 + (i % 15))}:${pad((i * 7) % 60)}`, weekly: false }));
            localStorage.setItem(key, JSON.stringify({ version: 1, entries }));
          },
          { key: "loakraken-my-schedule", date: pinned.date },
        );
        return pinned;
      },
      width,
    );
    await chips.getByRole("button", { name: "내 일정", exact: true }).click();
    await expect(chips.getByRole("button", { name: "내 일정", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(mine.getByText("긴 내 일정 48", { exact: true })).toBeVisible();
    // The case is real: 내 일정 alone is taller than the screen.
    const tall = (await box(mine)).height;
    console.log(`${label}: 내 일정 높이 ${tall}`);
    expect(tall, "내 일정이 화면보다 길다").toBeGreaterThan(SCREEN * 1.5);
    await toTop();

    // The board itself, held across the switch: in 공식 the 내 일정 block (the locator's anchor) is gone.
    const held = await board.elementHandle();
    const shift = await press("공식", label);
    expect(shift.all, `공식 누른 뒤 흔들림 (${shift.moved})`).toBe(0);
    const room = await held.evaluate((el) => {
      const b = el.getBoundingClientRect();
      const last = [...el.children].filter((c) => c instanceof HTMLElement && c.offsetHeight > 0).at(-1);
      const end = last.getBoundingClientRect().bottom + parseFloat(getComputedStyle(last).marginBottom);
      return {
        kept: parseFloat(el.style.getPropertyValue("--kept")) || 0,
        bottom: Math.round(b.bottom),
        blank: Math.round(b.bottom - parseFloat(getComputedStyle(el).paddingBottom) - end),
      };
    });
    console.log(`${label}: 공식으로 바꾼 뒤 ${JSON.stringify(room)}`);
    expect(room.kept, "지킨 높이는 화면 안의 부분만").toBeLessThanOrEqual(SCREEN);
    // Room under the official list (if any) ends on the screen: no blank below it.
    if (room.blank > 2) expect(room.bottom, "공식 목록 아래 빈칸이 화면 밖까지").toBeLessThanOrEqual(SCREEN);
  });
