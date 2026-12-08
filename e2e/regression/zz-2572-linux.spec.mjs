// #2572 diag (Linux CI): which table content grows when the price 99,999,999 comes in at 320/360 (cells moved 1px).
import { test, gotoReady } from "../support/fixtures.mjs";

const PRICE = "아이템 가격 (거래소 최저가)";

const snap = (page) =>
  page.locator("main table").first().evaluate((table) => {
    const ink = (el) => {
      const r = document.createRange();
      r.selectNodeContents(el);
      return Math.round(r.getBoundingClientRect().width * 100) / 100;
    };
    const rows = [...table.querySelectorAll("tr")].map((tr, ri) =>
      [...tr.children]
        .map((cell, ci) => {
          const w = Math.round(cell.getBoundingClientRect().width * 100) / 100;
          const parts = [...cell.querySelectorAll("*")]
            .filter((el) => el.children.length === 0 || el.hasAttribute("data-hidden"))
            .filter((el) => el.textContent.trim())
            .map((el) => `${el.closest("[data-hidden]") ? "H" : "S"}:${JSON.stringify(el.textContent.trim().slice(0, 18))}=${ink(el)}`);
          return `r${ri}c${ci} w${w} [${parts.join(" ")}]`;
        })
        .join(" | "),
    );
    const fonts = [...document.fonts].filter((f) => f.status === "loaded").map((f) => `${f.family} ${f.weight}`);
    return { rows, fonts: [...new Set(fonts)].join(", "), kraken: document.fonts.check('600 13px "Kraken Sans"') };
  });

for (const width of [320, 360])
  test(`zz-2572 linux table @${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await gotoReady(page, "/tools/auction");
    const a = await snap(page);
    await page.getByRole("textbox", { name: PRICE }).fill("99999999");
    await page.locator("tbody tr[data-pick]").waitFor();
    const b = await snap(page);
    console.log(`[zz-2572] ${width} fonts: ${a.fonts} | kraken ${a.kraken}`);
    a.rows.forEach((row, i) => {
      console.log(`[zz-2572] ${width} before ${row}`);
      console.log(`[zz-2572] ${width} after  ${b.rows[i]}`);
    });
  });
