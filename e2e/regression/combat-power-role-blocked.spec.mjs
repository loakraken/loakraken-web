// 회귀(PM 총괄 12-08): 역할로 막힌 캐릭터(서포터 SUPPORTER_MODEL_PENDING, 역할 판정 불가 ROLE_UNKNOWN)는 우리 계산이 하나도 없다.
// 그래서 시뮬레이터 결과 띠는 값을 바꿔도 '예상 전투력'이 아니라 '공식 전투력'과 그 날짜를 보이고, 변화는 '—'다('+0.00'이나 고정한
// 상태보다 0.00은 '변화 없음'으로 읽힌다). 고정할 수 없고, 띠 아래 한 줄이 이유를 말한다: 서포터는 아직 계산하지 않음, 역할 판정 불가는
// 역할을 읽지 못해 계산하지 않음(서포터라고 부르지 않는다). api #1434 전(after = before, delta 0.00)과 뒤(after·delta null) 모두.
import { test, expect, gotoReady } from "../support/fixtures.mjs";

const REASONS = [
  ["상세서포터", "서포터", "서포터 전투력은 아직 계산하지 않아, 바꾼 값을 반영하지 않았어요."],
  ["역할판정불가", "역할 판정 불가", "딜러인지 서포터인지 읽지 못해 전투력을 계산하지 않아, 바꾼 값을 반영하지 않았어요."],
];

for (const [name, label, line] of REASONS)
  for (const shape of ["api 지금(after = before, delta 0.00)", "api #1434 뒤(after·delta null)"])
    for (const width of [320, 360, 1440])
      test(`${label}, ${shape} @${width}: 값을 바꾸면 '공식 전투력'과 날짜, 변화는 '—', 고정 없음, 이유 한 줄 @regression`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        // The api after #1434: the same answer with after · delta · deltaPercent emptied (only answers that carry data).
        const emptied = [];
        if (shape.includes("null"))
          await page.route("**/api/combat-power/simulate", async (route) => {
            const response = await route.fetch();
            const body = await response.json().catch(() => null);
            // The web's route answers { envelope: the api's answer }.
            const data = body?.envelope?.data;
            if (!data) return route.fulfill({ response });
            emptied.push(data.contributions?.[0]?.reasonCode ?? null);
            Object.assign(data, { after: null, delta: null, deltaPercent: null });
            await route.fulfill({ response, json: body });
          });
        await gotoReady(page, `/tools/combat-power?character=${encodeURIComponent(name)}`);
        const band = page.locator("section[aria-labelledby='cp-result']");
        const head = band.locator("#cp-result");
        await expect(head).toHaveText("전투력");
        const official = (await band.locator("p").nth(1).innerText()).trim();

        // Any change: the first gem one step down.
        await page.getByRole("combobox", { name: / 레벨$/ }).first().click();
        await page.getByRole("option").first().click();

        // The label first: it changes once the answer is in, and before this fix it read '예상 전투력' here.
        await expect(head).toHaveText(/^공식 전투력 · \d{1,2}월 \d{1,2}일 \d{2}:\d{2} 기준$/);
        await expect(band).not.toContainText("예상");
        // The value is today's official one; the change is '—', never a number.
        await expect(band.locator("p").nth(1)).toHaveText(official);
        await expect(band).toContainText("지금 캐릭터보다 —");
        await expect(page.getByText(line, { exact: true })).toHaveCount(1);
        // Read out when it comes (a live region, as the note above the band was).
        await expect(band.getByRole("status")).toHaveText(line);
        await expect(band).not.toContainText(/0\.00|▲|▼/);
        // Nothing of ours to pin.
        const pin = band.getByRole("button", { name: "이 상태 고정" });
        await expect(pin).toHaveAttribute("aria-disabled", "true");
        // aria-disabled keeps it focusable and pressable; a press does nothing (force: Playwright waits on it otherwise).
        await pin.click({ force: true });
        await expect(band).not.toContainText("고정한 상태보다");
        await expect(band.getByText(line, { exact: true })).toBeVisible();
        // A role not read is never called a supporter anywhere on the page.
        if (name === "역할판정불가") await expect(page.locator("main")).not.toContainText("서포터 전투력");
        // The null shape was really what the page read.
        if (shape.includes("null")) expect(emptied.length, "after·delta를 비운 답").toBeGreaterThan(0);
        console.log(`역할 막힘 ${label} ${shape.slice(0, 9)} @${width}: ${(await band.innerText()).replace(/\s+/g, " ").slice(0, 160)}`);

        // Offline, one more change (code review P2 on #2510): the role is the character's, so the band still says
        // '공식 전투력' with today's value and the reason, never '예상' or 'computed once connected'.
        await page.context().setOffline(true);
        const second = page.getByRole("combobox", { name: / 레벨$/ }).nth(1);
        await second.click();
        await page.getByRole("option").first().click();
        await expect(second).toHaveText("빼기");
        // The edits are settled into their ask, which waits for the connection (paused, so not fetching: not dimmed).
        await expect(band).not.toHaveAttribute("data-stale", /.*/);
        await expect(head).toHaveText(/^공식 전투력 · \d{1,2}월 \d{1,2}일 \d{2}:\d{2} 기준$/);
        await expect(band.locator("p").nth(1)).toHaveText(official);
        await expect(band).toContainText("지금 캐릭터보다 —");
        await expect(band.getByText(line, { exact: true })).toBeVisible();
        await expect(band).not.toContainText(/예상|인터넷 연결/);
        console.log(`역할 막힘 ${label} ${shape.slice(0, 9)} @${width} 오프라인: ${(await band.innerText()).replace(/\s+/g, " ").slice(0, 160)}`);
        await page.context().setOffline(false);

        // The label holds one line at a phone's width (it says more than '예상 전투력'), with the widest date it can
        // print (two-digit day; the label is written over at the very end, after every check on it).
        const lines = await head.evaluate((el) => {
          el.textContent = "공식 전투력 · 12월 28일 20:00 기준";
          return Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight));
        });
        expect(lines, "가장 넓은 라벨 줄 수").toBe(1);
      });
