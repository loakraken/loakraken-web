// 2부 page switches off (REFINING_TOOL=off, ACCESSORY_BOARD=off on this server; notice 13608, PM 총괄 12-01): the page
// keeps its title, says in one line why it is not shown, shows none of the tool, and is not indexed or in the sitemap.
import { test, expect } from "@playwright/test";

const PAUSED = "2부 업데이트로 바뀐 기능이라 지금은 보여 드리지 않아요.";

for (const [path, title] of [
  ["/tools/refining", "재련 기대 비용"],
  ["/market/accessories", "장신구 시세"],
])
  test(`${path}: 스위치를 끄면 제목과 안내 한 줄만, 검색에 안 잡힘`, async ({ page, request }) => {
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    const main = page.getByRole("main");
    await expect(main.locator("p")).toHaveText([PAUSED]);
    await expect(main.locator("input, select, button, table, ul")).toHaveCount(0);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    const sitemap = await (await request.get("/sitemap.xml")).text();
    expect(sitemap).not.toContain(`${path}<`);
  });
