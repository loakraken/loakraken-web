// #2572 diag: are digits tabular in the site font (tabular-nums on, as the table cells have it)?
import { test, gotoReady } from "../support/fixtures.mjs";

test("zz-2572 digit widths", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await gotoReady(page, "/tools/auction");
  const out = await page.locator("main table tbody td[data-sign]").first().evaluate((cell) => {
    const probe = (text, numeric, weight) => {
      const s = document.createElement("span");
      s.textContent = text;
      Object.assign(s.style, { position: "absolute", whiteSpace: "nowrap", fontVariantNumeric: numeric, fontWeight: weight, fontSize: "13px" });
      cell.append(s);
      const w = s.getBoundingClientRect().width;
      s.remove();
      return Math.round(w * 100) / 100;
    };
    const rows = [];
    for (const weight of ["400", "600", "700"])
      for (const numeric of ["tabular-nums", "normal"])
        rows.push(`${weight} ${numeric}: ${[..."0123456789"].map((d) => `${d}=${probe(d.repeat(10), numeric, weight)}`).join(" ")}`);
    return { family: getComputedStyle(cell).fontFamily.slice(0, 60), kraken: document.fonts.check('600 13px "Kraken Sans"'), rows };
  });
  console.log(`[zz-2572d] family ${out.family} kraken ${out.kraken}`);
  for (const row of out.rows) console.log(`[zz-2572d] ${row}`);
});
