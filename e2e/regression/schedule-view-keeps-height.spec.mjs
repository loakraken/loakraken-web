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

// Whether the page draws its text in the site's own face (Kraken Sans), not the system one. The face is display
// "optional": a page whose file came after the short block period keeps the system face for its whole life, and its
// text wraps differently, so two pages compared rect for rect must both have it (code review P3 #2521).
const ownFace = (page) =>
  page.evaluate(() => {
    const width = (family) => {
      const probe = document.createElement("span");
      probe.style.cssText = `position:absolute;visibility:hidden;white-space:nowrap;font-size:20px;font-family:${family}`;
      probe.textContent = "일정 보기 ABC 0123";
      document.body.append(probe);
      const w = probe.getBoundingClientRect().width;
      probe.remove();
      return w;
    };
    return width("var(--font-kraken), monospace") !== width("monospace");
  });

/** /schedule pinned (`pin`) at `width`, settled, in the site's own face, with the view chips scrolled near the top. */
async function open(page, pin, width) {
  const pinned = await pin(page);
  await page.setViewportSize({ width, height: SCREEN });
  await watchShifts(page);
  for (let load = 1; ; load++) {
    // The pinned day's answer in (before it the board is the server's copy of the real day), then settled.
    const answered = load === 1 ? pinned.answered : page.waitForResponse((r) => r.url().includes("/api/home/schedule") && r.url().includes(`date=${pinned.date}`));
    if (load === 1) await gotoReady(page, "/schedule");
    else {
      await page.reload();
      await page.waitForLoadState("networkidle");
    }
    await answered;
    await page.waitForTimeout(500);
    if (await ownFace(page)) break;
    // Load again: a miss is a slow first fetch of the file, and the next load usually has it within the block period.
    expect(load, "세 번 열어도 사이트 글꼴로 그리지 않음").toBeLessThan(3);
  }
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
    const moved = `${label} ${name}: ${JSON.stringify(before)} → ${JSON.stringify(after)}`;
    // What is under the board stays put on the screen. Read from the boxes, not only the layout-shift entries: a
    // block coming up from below the screen into it was not always reported as a shift (develop, 1139 → 387 at 360
    // with a shift of 0 here, while the a7 sweep's run caught it).
    expect(after.scroll, `${moved}: 스크롤 위치`).toBe(before.scroll);
    for (const key of ["side", "last"])
      if (seen(before[key]) || seen(after[key]))
        expect(after[key].top, `${moved}: ${key === "side" ? "옆 칸" : "맨 아래 칸"}이 화면에서 움직임`).toBe(before[key].top);
    // The side column keeps its own height: the kept board does not stretch its grid row (align-items: start).
    expect((await box(aside)).height, `${name}: 옆 칸 높이 그대로`).toBe(asideHeight);
    return shift;
  };
  return { chips, mine, board, press, toTop };
}

for (const [clock, pin] of DAYS)
  for (const width of [320, 360, 768, 1440])
    test(`@A7 /schedule ${clock} 일정 보기를 바꿔도 흔들림 0, 지킨 자리는 빈칸이 아니고 폭이 바뀌면 놓는다 @${width} @regression`, async ({ page }) => {
      const { chips, mine, board, press, toTop } = await open(page, pin, width);
      const label = `${clock} @${width}`;
      // The same resize history as the page the width change is measured against (resizedWithoutKept): a 1px round trip
      // there lets its kept height go, so this page makes the same round trip here, while nothing is kept yet.
      await roundTrip(page, board, width);
      await toTop();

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
      // itself may move with them (the view asked for). What is under the board never moves (press checks it).
      const direct = [];
      for (const name of ["내 일정", "전체"]) {
        const shift = await press(name, label);
        direct.push(`${name} ${shift.all}`);
        expect(shift.moved, `${name}: 옆 칸이 움직임`).not.toContain("aside");
      }

      const resized = await widthChange(page, pin, board, width, label);
      // One line per green run (code review P3 #2521); the details are in the failure messages.
      console.log(`${label}: data-kept ${kept === null ? "없음" : "있음"}, 전체↔내 일정 흔들림 ${direct.join(" / ")}, ${resized.summary}`);
    });

// A reflow on two pages that end the same (code review P2 #2521): after the resize, both pages get the same nudge in a
// later frame, the board down (it runs past the bottom of the screen at these widths, not at 768, so the rect Chrome
// reports for it is cut at the screen's edge) and a heading's text 12px in (a Text source, whose rect is the text's own).
// Nothing ends anywhere the other page does not, so nothing is counted.
// Chrome reports such a move only some of the time (#2605: none reported in 1 of 10 runs, 5 of 10 with the CPU 4x
// slower, while the measured rects show both moves). So the leg does not wait on the report: it measures the nudge on
// both pages (the precondition: the board down by what its margin grew and past the screen's bottom, the text 12px in),
// builds the two sources the way Chrome reports them (the board's rect cut at the screen's edge) and runs the same
// comparison on them (countedOf), every run. What Chrome did report goes through that comparison as well (widthChange), and is logged.
for (const width of [320, 360])
  test(`@A7 /schedule 폭을 바꾼 뒤 두 쪽이 같게 움직이면 화면 밖까지 긴 상자와 글자도 세지 않는다 @${width} @regression`, async ({ page }) => {
    const pin = (p) => pinScheduleDay(p);
    const { chips, board, press, toTop } = await open(page, pin, width);
    const label = `같게 움직임 @${width}`;
    await roundTrip(page, board, width);
    await toTop();
    await chips.getByRole("button", { name: "전체", exact: true }).click();
    for (const name of ["공식", "내 일정", "공식", "전체", "내 일정", "전체"]) await press(name, label);
    const resized = await widthChange(page, pin, board, width, label, nudge);
    const past = resized.shifts.filter((s) => !s.text && s.settled && s.settled.y + s.settled.h > SCREEN && s.now.h < s.settled.h);
    const text = resized.shifts.filter((s) => s.text);
    const moves = (side, nudged) =>
      nudged.map((n) => `${side} ${n.name} ${rectText(n.before)}→${rectText(n.after)} (화면 안 ${rectText(n.cut)}${n.down === undefined ? "" : `, 여백 +${n.down}`})`).join("; ");
    const measured = `${moves("이 쪽", resized.nudged)} / ${moves("지킨 자리 없는 쪽", resized.baseline.nudged)}`;
    console.log(
      `${label}: ${resized.summary}, Chrome 보고: 화면 밖까지 긴 상자 ${past.map((s) => s.name).join(" ") || "없음"}, 글자 ${text.map((s) => s.name).join(" ") || "없음"}; 잰 움직임: ${measured}`,
    );
    // The precondition, measured on both pages: the nudge moved the board down by what its top margin grew (to 24px from
    // its own), past the screen's bottom (so a rect cut at the screen's edge is shorter than its box), and the heading's
    // text 12px in.
    for (const [side, nudged] of [["이 쪽", resized.nudged], ["지킨 자리 없는 쪽", resized.baseline.nudged]]) {
      const [moved, indented] = nudged;
      expect(moved.down, `${label}: 전제 조건 — ${side} 일정판의 위 여백이 늘어남 (${measured})`).toBeGreaterThan(0);
      expect(moved.after.y - moved.before.y, `${label}: 전제 조건 — ${side} 일정판이 늘어난 여백 ${moved.down}px만큼 내려감 (${measured})`).toBe(moved.down);
      expect(moved.after.y + moved.after.h, `${label}: 전제 조건 — ${side} 일정판이 화면 아래로 넘침 (${measured})`).toBeGreaterThan(SCREEN);
      expect(moved.cut.h, `${label}: 전제 조건 — ${side} 일정판의 화면 안 부분이 상자보다 짧음 (${measured})`).toBeLessThan(moved.after.h);
      expect(indented.text, `${label}: 전제 조건 — 두 번째로 잰 것은 글자`).toBe(true);
      expect(indented.after.x - indented.before.x, `${label}: 전제 조건 — ${side} 제목 글자가 12px 들어감 (${measured})`).toBe(12);
    }
    // The comparison on the two sources as Chrome reports them, every run: neither is counted.
    const built = resized.nudged.map((n) => ({ key: n.key, name: n.name, text: n.text, prev: n.before, now: n.cut, settled: n.settled }));
    expect(
      countedOf(built, resized.baseline.rects).map((s) => `${s.name} 끝 ${rectText(s.settled)} / 지킨 자리 없는 쪽 끝 ${rectText(resized.baseline.rects[s.key])}`),
      `${label}: 같게 움직인 화면 밖까지 긴 상자 · 글자를 셈 (${measured})`,
    ).toEqual([]);
  });

/**
 * The nudge of the leg above, in the page: the board down, then a heading's text in, each in a frame of its own. It
 * records what it moved in `window.__nudged` (read by resizeAndRecord): each node's key and name, its whole rect before
 * and after, and the part of it on the screen after (the rect Chrome reports for a move, cut at the screen's edge).
 */
async function nudge(page) {
  await page.evaluate(async () => {
    const frame = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
    const board = document.querySelector("section[aria-labelledby='my-schedule-heading']").parentElement;
    const heading = board.querySelector("h3");
    const words = [...heading.childNodes].find((n) => n.nodeType === Node.TEXT_NODE && n.textContent.trim());
    const own = (node) => {
      if (node.nodeType !== Node.TEXT_NODE) return node.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(node);
      return range.getBoundingClientRect();
    };
    const onScreen = (r) => {
      const [left, top] = [Math.max(r.left, 0), Math.max(r.top, 0)];
      const [right, bottom] = [Math.min(r.right, innerWidth), Math.min(r.bottom, innerHeight)];
      return { x: Math.round(left), y: Math.round(top), w: Math.round(Math.max(0, right - left)), h: Math.round(Math.max(0, bottom - top)) };
    };
    const nodes = [board, words];
    const before = nodes.map((node) => window.__lkWhole(node));
    // How far the margin below moves the board: from its own top margin to 24px.
    const down = Math.round(24 - parseFloat(getComputedStyle(board).marginTop));
    // Nothing on the screen is held still by the browser (scroll anchoring): the move is a shift on both pages.
    document.documentElement.style.overflowAnchor = "none";
    board.style.marginTop = "24px";
    await frame();
    heading.style.textIndent = "12px";
    await frame();
    window.__nudged = nodes.map((node, i) => ({
      key: window.__lkKey(node),
      name: window.__lkName(node),
      text: node.nodeType === Node.TEXT_NODE,
      before: before[i],
      after: window.__lkWhole(node),
      cut: onScreen(own(node)),
      ...(i === 0 ? { down } : {}),
    }));
  });
}

const rectText = (r) => (r ? `${r.x},${r.y} ${r.w}x${r.h}` : "없음");

/**
 * The sources counted: each one's whole rect once settled (never the reported rect, cut at the screen's edge: code
 * review P2 #2521) held against the same node's on the page that kept nothing; one that ends anywhere else is counted.
 */
const countedOf = (sources, rects) => {
  const off = (a, b) => !a || !b || ["x", "y", "w", "h"].some((k) => Math.abs(a[k] - b[k]) > 1);
  return sources.filter((s) => off(s.settled, rects[s.key]));
};

/**
 * The width change (+30px) at the end of a test, checked. It lets go of the kept height before the next frame: in the
 * first frame after the resize event the board is already free and as tall as it ends up (let go late, a frame or more,
 * or not at all, it is still kept there). And nothing ends anywhere a page that kept nothing puts it.
 *
 * What a resize moves is mostly the browser's own reflow for the new width, and Chrome reports that reflow as a shift
 * only some of the time (#2513: the same boxes, on a page that kept nothing as well, in about 3 of 100 runs). So a
 * shift is not counted by its score: each moved box or text is held against the same box or text on a page that kept
 * nothing (the same pin, width, presses and resize history, scrolled to the same place), after the same resize, and
 * like with like: both settled, both whole (an element's box, a text's own rect), never the reported rect, which is
 * cut at the screen's edge (code review P2 #2521). One that ends where that page puts it is the reflow; one that ends
 * anywhere else is counted. The board and what is under it must end where that page has them too.
 * `nudge(page)`, if given, runs on both pages 300ms after the resize.
 */
async function widthChange(page, pin, board, width, label, nudge) {
  const scroll = await page.evaluate(() => Math.round(scrollY));
  const resized = await resizeAndRecord(page, board, width + 30, nudge);
  await expect(board, `${label}: 폭을 바꿨는데 지킨 높이를 놓지 않음`).not.toHaveAttribute("data-kept");
  const first = `첫 프레임 ${JSON.stringify(resized.first)} / 끝 높이 ${resized.settled}`;
  expect(resized.first.kept, `${label}: 폭 바꾼 첫 프레임에 아직 지킨 높이 (${first})`).toBe(false);
  expect(resized.first.height, `${label}: 폭 바꾼 첫 프레임의 일정판 높이가 끝 높이와 다름 (${first})`).toBe(resized.settled);

  const keys = [...resized.shifts, ...resized.blocks, ...(resized.nudged ?? [])].map((s) => s.key);
  const baseline = await resizedWithoutKept(page, pin, width, scroll, keys, nudge);
  const counted = countedOf(resized.shifts, baseline.rects);
  const line = (s) => `${s.name} ${rectText(s.prev)}→${rectText(s.now)} 끝 ${rectText(s.settled)} (resize 뒤 ${s.after}ms, 점수 ${s.v})`;
  const all = [
    ...resized.shifts.map((s) => `이 쪽 ${line(s)} / 지킨 자리 없는 쪽 끝 ${rectText(baseline.rects[s.key])}`),
    ...baseline.shifts.map((s) => `지킨 자리 없는 쪽 ${line(s)}`),
  ].join("; ");
  for (const s of counted) console.log(`${label}: 셈 ${line(s)} / 지킨 자리 없는 쪽 끝 ${rectText(baseline.rects[s.key])}`);
  expect(counted.map((s) => `${s.name} 끝 ${rectText(s.settled)} / 지킨 자리 없는 쪽 끝 ${rectText(baseline.rects[s.key])}`), `${label}: 폭 바꿈에 지킨 자리 없는 쪽과 다른 자리로 간 상자 (${all})`).toEqual([]);
  expect(baseline.scroll, `${label}: 폭 바꾼 뒤 스크롤`).toBe(resized.scroll);
  for (const block of resized.blocks)
    expect(rectText(block.rect), `${label}: 폭 바꾼 뒤 ${block.name} 자리 (${all})`).toBe(rectText(baseline.rects[block.key]));
  return {
    shifts: resized.shifts,
    nudged: resized.nudged,
    baseline,
    all,
    summary: `폭 바꿈 ${first}, 흔들림 이 쪽 ${resized.shifts.length} / 지킨 자리 없는 쪽 ${baseline.shifts.length}, 셈 0`,
  };
}

/** A 1px width round trip, waited out (the release a kept board has; a no-op on one that keeps nothing). */
async function roundTrip(page, board, width) {
  await page.setViewportSize({ width: width + 1, height: SCREEN });
  await expect(board, "1px 폭 왕복에 지킨 높이를 놓지 않음").not.toHaveAttribute("data-kept");
  await page.setViewportSize({ width, height: SCREEN });
  await page.waitForTimeout(300);
}

/**
 * Resizes to `to` and records: the board in the first frame after the resize event (kept or not, height), its height
 * once settled, every layout shift source from the resize on (the moved node's key, see below; the rect Chrome
 * reported before and after, in screen coordinates; the node's whole rect once settled; the time against the resize
 * event; the score), the scroll, and the boxes of the board, the side column and the page's last block once settled.
 * A node's key is its element's path from body, plus `~` and its index among the element's child nodes for a text;
 * its whole rect is the element's box, or a text's own rect (a Range over it). Reported rects are cut at the screen's
 * edge, so they are logged, never compared. `nudge(page)`, if given, runs 300ms after the resize.
 */
async function resizeAndRecord(page, board, to, nudge) {
  await board.evaluate((el) => {
    const path = (node) => {
      const parts = [];
      for (let n = node; n && n !== document.body; n = n.parentElement) parts.unshift([...n.parentElement.children].indexOf(n));
      return parts.join("/");
    };
    const text = (node) => node.nodeType === Node.TEXT_NODE;
    const key = (node) => (text(node) ? `${path(node.parentElement)}~${[...node.parentElement.childNodes].indexOf(node)}` : path(node));
    const rect = (r) => (r ? { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) } : null);
    const whole = (node) => {
      if (!node?.isConnected) return null;
      if (!text(node)) return rect(node.getBoundingClientRect());
      const range = document.createRange();
      range.selectNodeContents(node);
      return rect(range.getBoundingClientRect());
    };
    const find = (key) => {
      const [elementPath, textIndex] = key.split("~");
      let node = document.body;
      for (const i of elementPath.split("/").filter(Boolean)) node = node?.children[Number(i)];
      return textIndex === undefined ? node : node?.childNodes[Number(textIndex)];
    };
    const name = (node) => {
      const element = text(node) ? node.parentElement : node;
      const own = `${element.tagName.toLowerCase()}${typeof element.className === "string" && element.className ? `.${element.className.split(" ")[0]}` : ""}`;
      return text(node) ? `${own}>"${node.textContent.trim().slice(0, 12)}"` : `${element.parentElement ? `${name(element.parentElement)}>` : ""}${own}`;
    };
    const log = (window.__resized = { at: null, first: null, sources: [] });
    Object.assign(window, { __lkKey: key, __lkWhole: whole, __lkFind: find, __lkName: name, __nudged: null });
    const take = (entries) => {
      for (const entry of entries)
        for (const s of entry.sources ?? [])
          if (s.node) log.sources.push({ t: entry.startTime, v: +entry.value.toFixed(4), node: s.node, prev: rect(s.previousRect), now: rect(s.currentRect) });
    };
    const observer = new PerformanceObserver((list) => take(list.getEntries()));
    observer.observe({ type: "layout-shift" });
    // Drained before the snapshot: an entry not yet delivered is not lost (code review P3 #2521).
    log.drain = () => {
      take(observer.takeRecords());
      observer.disconnect();
      return log.sources.map((s) => ({ t: s.t, v: s.v, prev: s.prev, now: s.now, key: key(s.node), name: name(s.node), text: text(s.node), settled: whole(s.node) }));
    };
    window.addEventListener(
      "resize",
      (event) => {
        log.at = event.timeStamp;
        requestAnimationFrame(() => (log.first = { kept: el.hasAttribute("data-kept"), height: Math.round(el.getBoundingClientRect().height) }));
      },
      { once: true },
    );
  });
  await page.setViewportSize({ width: to, height: SCREEN });
  await page.waitForTimeout(300);
  if (nudge) await nudge(page);
  await page.waitForTimeout(900);
  return board.evaluate((el) => {
    const log = window.__resized;
    const sources = log.drain();
    const last = [...document.body.children].filter((c) => c instanceof HTMLElement && c.offsetHeight > 0).at(-1);
    const blocks = [
      ["일정판", el],
      ["옆 칸", document.querySelector("aside[aria-label='이번 주 모험 섬']")],
      ["맨 아래 칸", last],
    ]
      .filter(([, node]) => node)
      .map(([name, node]) => ({ name, key: window.__lkKey(node), rect: window.__lkWhole(node) }));
    return {
      first: log.first,
      settled: Math.round(el.getBoundingClientRect().height),
      // What the nudge moved (if it ran), with each node's whole rect once settled.
      nudged: window.__nudged?.map((n) => ({ ...n, settled: window.__lkWhole(window.__lkFind(n.key)) })) ?? null,
      scroll: Math.round(scrollY),
      shifts: sources.filter((s) => s.t >= log.at - 1).map((s) => ({ ...s, after: Math.round(s.t - log.at) })),
      blocks,
    };
  });
}

/**
 * The same resize on a board that kept nothing: a second page with the same pin, width, presses and resize history as
 * the test (its 1px round trip comes after the presses and lets its kept height go), scrolled to `scroll` and resized
 * to width + 30 (with the same `nudge`). Returns its shifts (as resizeAndRecord) and, once settled, the whole rect of
 * the node at each of `keys` (as resizeAndRecord's).
 */
async function resizedWithoutKept(page, pin, width, scroll, keys, nudge) {
  const other = await page.context().newPage();
  try {
    const { chips, board, press } = await open(other, pin, width);
    await chips.getByRole("button", { name: "전체", exact: true }).click();
    for (const name of ["공식", "내 일정", "공식", "전체", "내 일정", "전체"]) await press(name, "지킨 자리 없음");
    await roundTrip(other, board, width);
    await other.evaluate((top) => window.scrollTo({ top, behavior: "instant" }), scroll);
    await expect.poll(() => other.evaluate(() => Math.round(scrollY))).toBe(scroll);
    await other.waitForTimeout(500);
    await expect(board).not.toHaveAttribute("data-kept");
    const { shifts, nudged, scroll: after } = await resizeAndRecord(other, board, width + 30, nudge);
    const rects = await other.evaluate((keys) => Object.fromEntries(keys.map((key) => [key, window.__lkWhole(window.__lkFind(key))])), keys);
    return { shifts, nudged, scroll: after, rects };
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
    console.log(`${label}: 내 일정 높이 ${tall}, 공식으로 바꾼 뒤 ${JSON.stringify(room)}`);
    expect(room.kept, "지킨 높이는 화면 안의 부분만").toBeLessThanOrEqual(SCREEN);
    // Room under the official list (if any) ends on the screen: no blank below it.
    if (room.blank > 2) expect(room.bottom, "공식 목록 아래 빈칸이 화면 밖까지").toBeLessThanOrEqual(SCREEN);
  });
