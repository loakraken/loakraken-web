// #2572 diag (Linux CI): at 390 and 1280 the 99,999,999 price moves the table's columns (profit column +4px at 1280).
// Logs each cell's width and its content's min-content / max-content (a clone of the cell's content laid out
// inside the same cell, out of flow), before and after the price, plus the table's own width and layout.
import { test, gotoReady } from "../support/fixtures.mjs";

const PRICE = "아이템 가격 (거래소 최저가)";

const snap = (page) =>
  page.locator("main table").first().evaluate((table) => {
    const r2 = (n) => Math.round(n * 100) / 100;
    const content = (cell, mode) => {
      const box = document.createElement("div");
      box.style.cssText = `position:absolute;left:0;top:0;visibility:hidden;width:${mode};`;
      for (const child of cell.childNodes) box.append(child.cloneNode(true));
      cell.append(box);
      const w = box.getBoundingClientRect().width;
      box.remove();
      return r2(w);
    };
    const rows = [...table.querySelectorAll("tr")].map((tr, ri) =>
      [...tr.children]
        .map((cell, ci) => `r${ri}c${ci} w${r2(cell.getBoundingClientRect().width)} min${content(cell, "min-content")} max${content(cell, "max-content")}`)
        .join(" | "),
    );
    const cs = getComputedStyle(table);
    return { rows, table: `w${r2(table.getBoundingClientRect().width)} layout ${cs.tableLayout} width ${cs.width}` };
  });

for (const width of [390, 1280])
  test(`zz-2572 wide table @${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await gotoReady(page, "/tools/auction");
    const a = await snap(page);
    await page.getByRole("textbox", { name: PRICE }).fill("99999999");
    await page.locator("tbody tr[data-pick]").waitFor();
    const b = await snap(page);
    console.log(`[zz-2572w] ${width} table before ${a.table} after ${b.table}`);
    a.rows.forEach((row, i) => {
      console.log(`[zz-2572w] ${width} before ${row}`);
      console.log(`[zz-2572w] ${width} after  ${b.rows[i]}`);
    });
  });
