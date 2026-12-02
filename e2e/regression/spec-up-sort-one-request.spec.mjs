// 회귀(QA 11-08 v0.3.9.1 prod: '크라켄 점수' 정렬 한 번 누르면 같은 후보 요청이 4번): 정렬 칩을 한 번 누르면 후보 목록 요청은
// 그 정렬로 딱 한 번, 이미 받은 정렬로 돌아가면 0번(캐시). 합성 캐릭터와 실제 원본 캐릭터, 1280 · 390.
import { test, expect, characterPath } from "../support/fixtures.mjs";

for (const name of ["전투력계산", "실목록2"])
  for (const width of [1280, 390])
    test(`${width} ${name}: 정렬 칩 한 번에 후보 요청 한 번, 받은 정렬로 돌아가면 0번 @regression`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      const lists = [];
      page.on("request", (r) => {
        const url = new URL(r.url());
        if (url.pathname === "/api/characters/spec-up") lists.push(url.search);
      });
      await page.goto(characterPath(name, "specup"));
      const bar = page.getByRole("group", { name: "정렬" });
      await expect(bar).toBeVisible();
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(500);

      const press = async (label) => {
        const mark = lists.length;
        await bar.getByRole("button", { name: label, exact: true }).click();
        await expect(bar.getByRole("button", { name: label, exact: true })).toHaveAttribute("aria-pressed", "true");
        await page.waitForLoadState("networkidle");
        await page.waitForTimeout(500);
        return lists.slice(mark);
      };
      for (const [label, sort] of [
        ["크라켄 / 10만G", "KRAKEN"],
        ["전투력 / 1만G", "EFFICIENCY"],
      ]) {
        const sent = await press(label);
        expect(sent, `${label} 한 번에 보낸 요청`).toHaveLength(1);
        expect(new URLSearchParams(sent[0]).get("sort")).toBe(sort);
      }
      // Back to the first sort: already in hand, no request.
      expect(await press("전투력 증가"), "받은 정렬로 돌아갈 때 요청").toHaveLength(0);
    });
