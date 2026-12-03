// 2부 날의 상점 교환 효율(WEB_REMOVED_KINDS BLOODSTONE_SHOP): 길드 혈석 교환이 통째로 없다 — 상점 칸, 장바구니 줄, 시세
// 요청, 설명 글. 예전 주소(?shop=guild)는 첫 상점으로 열린다. 다른 상점은 그대로, 흔들림 없음(320 · 1280).
import { test, expect } from "@playwright/test";
import { shiftsSince, watchShifts } from "../support/shifts.mjs";

for (const width of [320, 1280])
  test(`${width}: 길드 혈석 교환이 없고, 예전 주소 · 장바구니도 그 줄 없이 열린다, 흔들림 없음`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    const asked = [];
    page.on("request", (r) => r.url().includes("/api/") && r.method() === "POST" && asked.push(r.postData() ?? ""));
    // An address saved before 2부: the guild shop open and a guild row in the cart, beside a raid row.
    await page.goto("/tools/shop-exchange?shop=guild&cart=guild-01:2,raid-01:1");
    const shops = page.getByRole("radiogroup", { name: "상점" });
    await expect(shops.getByRole("radio")).toHaveText(["레이드 재화", "싱글 상점"]);
    await expect(page.getByText("길드 혈석", { exact: false })).toHaveCount(0);
    await expect(page.getByText("실마엘 혈석", { exact: false })).toHaveCount(0);
    await page.waitForLoadState("networkidle");
    expect(asked.join("\n")).not.toContain("실마엘 혈석");
    await expect(page.locator('meta[name="description"]')).not.toHaveAttribute("content", /길드 혈석/);
    // The old cart is read against the shops on screen: its guild line is dropped from the address too, not kept
    // and written back (codex P3 on #2178); the raid line stays.
    await expect.poll(() => new URL(page.url()).searchParams.get("cart")).toBe("raid-01:1");
    await page.waitForTimeout(400);
    const { all, moved } = await shiftsSince(page, 0);
    expect(all, `흔들림 (${moved})`).toBe(0);
  });
