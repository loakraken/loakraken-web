// web #943: a sort header press on the compare table reorders its rows and nothing else. The rows are drawn anew per
// order, so the press logs no layout shift (it logged 0.0124 per press at 1280, the same tr nodes moving), and the
// boxes around the rows (the table, its header row, the page footer) are compared directly, so a redraw that moved
// them would still fail here.
import { test, expect, gotoReady } from "../support/fixtures.mjs";
import { watchShifts, shiftsDuring } from "../support/shifts.mjs";

const table = (page) => page.getByRole("region", { name: "캐릭터 비교 표" });
const order = (page) => table(page).getByRole("rowheader").locator("a").allTextContents();

const boxes = (page) =>
  page.evaluate(() => {
    const box = (el) => {
      const r = el?.getBoundingClientRect();
      return r ? [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)].join(",") : "none";
    };
    const region = document.querySelector('[aria-label="캐릭터 비교 표"]');
    return { table: box(region), head: box(region?.querySelector("thead tr")), footer: box(document.querySelector("footer")) };
  });

test("멀티서치: 정렬 머리글을 세 번 눌러도 줄 순서만 바뀌고 흔들림 0 @regression", async ({ page }) => {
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
    const shift = await shiftsDuring(page, () => header.getByRole("button").click());
    await expect(header).toHaveAttribute("aria-sort", sort);
    expect(shift.all, `정렬(${sort}) 흔들림 (${shift.moved})`).toBe(0);
    expect(await boxes(page), "표·머리글 줄·바닥글 자리").toEqual(before);
    orders.push(await order(page));
  }
  // The presses did reorder: high to low and low to high are each other's reverse, and the same order comes back.
  expect(orders[2]).toEqual([...orders[1]].reverse());
  expect(orders[3]).toEqual(orders[1]);
  expect(orders[1]).not.toEqual(orders[2]);
});
