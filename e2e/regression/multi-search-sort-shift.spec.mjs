// web #943: a sort header press on the compare table reorders its rows and nothing else. The browser logs the kept
// tr nodes moving to their new places as a layout shift right after the press (0.0124 per press at 1280); that move is
// the sort itself, not a jump, so it is the one move allowed: every shift entry of a press must be tbody rows only,
// the rows after the sort sit in exactly the boxes the rows had before (same heights, same places, another order),
// and the boxes around them (the table, its header row, the page footer) do not move. A sort that changed a row's
// height, or moved anything else, fails here.
import { test, expect, gotoReady } from "../support/fixtures.mjs";
import { watchShifts, shiftMark } from "../support/shifts.mjs";

const table = (page) => page.getByRole("region", { name: "캐릭터 비교 표" });
const order = (page) => table(page).getByRole("rowheader").locator("a").allTextContents();

const boxes = (page) =>
  page.evaluate(() => {
    const box = (el) => {
      const r = el?.getBoundingClientRect();
      return r ? [Math.round(r.x + scrollX), Math.round(r.y + scrollY), Math.round(r.width), Math.round(r.height)].join(",") : "none";
    };
    const region = document.querySelector('[aria-label="캐릭터 비교 표"]');
    return {
      table: box(region),
      head: box(region?.querySelector("thead tr")),
      footer: box(document.querySelector("footer")),
      // The row boxes as a set (sorted): a sort may only swap which row is in which box.
      rows: [...(region?.querySelectorAll("tbody tr") ?? [])].map(box).sort(),
    };
  });

// The shift entries since `mark`, each with what moved (the recorder's boxes: element path, before → after).
const entriesSince = (page, mark) =>
  page.evaluate((from) => window.__shiftLog.filter((entry) => entry.t >= from).map((entry) => ({ v: entry.v, boxes: entry.boxes })), mark);
// A moved element that is a row of a tbody: "…>tbody>tr 10,20 300x40→…" (classes may follow the tag names).
const ROW = /(^|>)tbody(\.[^>\s]*)?>tr(\.[^>\s]*)?\s/;

test("멀티서치: 정렬 머리글을 세 번 눌러도 줄 순서만 바뀌고, 움직인 것은 표의 줄뿐이며 줄 자리 · 높이는 그대로 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await watchShifts(page);
  await gotoReady(page, "/multi-search?names=비교1,비교2,비교3");
  await expect(table(page)).toContainText("1,717.5");
  // Every row answered (a row still loading changes height when it lands): the first boxes are taken after.
  await expect(table(page).locator("tbody tr")).toHaveCount(3);
  await expect(table(page).locator("tbody tr[aria-busy]")).toHaveCount(0);
  const header = table(page).getByRole("columnheader", { name: "보석" });
  const before = await boxes(page);
  const orders = [await order(page)];

  for (const sort of ["descending", "ascending", "descending"]) {
    const mark = await shiftMark(page);
    await header.getByRole("button").click();
    await expect(header).toHaveAttribute("aria-sort", sort);
    await page.waitForTimeout(1_200);
    const entries = await entriesSince(page, mark);
    // Each entry moved tbody rows only (the reorder); anything else that moved fails with what it was.
    const others = entries.filter((entry) => !(entry.boxes.length > 0 && entry.boxes.every((moved) => ROW.test(moved))));
    expect(others.map((entry) => `${entry.v.toFixed(4)} ${entry.boxes.join(", ")}`), `정렬(${sort}) 줄 말고 움직인 것`).toEqual([]);
    expect(await boxes(page), "표·머리글 줄·바닥글 자리, 줄 상자 모음").toEqual(before);
    orders.push(await order(page));
  }
  // The presses did reorder: high to low and low to high are each other's reverse, and the same order comes back.
  expect(orders[2]).toEqual([...orders[1]].reverse());
  expect(orders[3]).toEqual(orders[1]);
  expect(orders[1]).not.toEqual(orders[2]);
});
