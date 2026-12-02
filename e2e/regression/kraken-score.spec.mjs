// 크라켄 점수(backend #561) 배너 바로 아래 줄: 점수·티어·티어 안 진행 막대·다음 티어까지 남은 점수(정수).
// 최고 티어는 막대가 꽉 차고 '최고 티어', 계산 못 함은 '준비 중'(같은 크기), 공개 전·없음은 항목 자체가 없다.
// 첫 로드 흔들림 0, 360에서도 한 줄(말줄임 없음).
import { test, expect, gotoReady, characterPath } from "../support/fixtures.mjs";
import { shiftsSince, watchShifts } from "../support/shifts.mjs";

// The strip right under the banner (the band has a fixed height).
const item = (page) => page.getByRole("region", { name: "크라켄 점수" });
const barWidth = (page) =>
  item(page).evaluate((el) => {
    const track = el.querySelector("span[aria-hidden]");
    return Math.round((track.firstElementChild.getBoundingClientRect().width / track.getBoundingClientRect().width) * 100);
  });

for (const width of [1280, 360]) {
  test(`@크라켄점수 ${width} 점수·티어·진행·다음 티어까지, 첫 로드 흔들림 0 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await gotoReady(page, characterPath("상세"));
    const box = item(page);
    await expect(box).toBeVisible();
    await expect(box).toContainText("5,658.62");
    await expect(box).toContainText("다이아");
    await expect(box).toContainText("마스터 티어까지 1,041점");
    expect(await barWidth(page), "티어 안 38%").toBe(38);
    // Read as one sentence with its progress, the bar itself hidden.
    await expect(box).toContainText("다이아 티어 38% 진행");
    await page.waitForTimeout(800);
    expect((await shiftsSince(page)).all, "첫 로드 흔들림").toBe(0);
  });

  test(`@크라켄점수 ${width} 가장 긴 줄도 화면 안에서 잘리지 않음 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await gotoReady(page, characterPath("크라켄긴줄"));
    const box = item(page);
    await expect(box).toContainText("그랜드마스터 티어까지 12,346점");
    // Every line inside the strip and the screen, nothing cut (A37).
    const out = await box.evaluate((el) => {
      const list = el.getBoundingClientRect();
      return [...el.querySelectorAll(":scope > span, :scope small")]
        .map((n) => ({ text: n.textContent, r: n.getBoundingClientRect() }))
        .filter(({ r }) => r.right > Math.min(list.right, document.documentElement.clientWidth) + 1)
        .map(({ text, r }) => `${text} right ${Math.round(r.right)} > ${Math.round(list.right)}`);
    });
    expect(out, "밖으로 나간 줄").toEqual([]);
    await expect(box).not.toContainText("…");
  });

  test(`@크라켄점수 ${width} '준비 중'은 같은 크기, 최고 티어는 막대 꽉 참 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await gotoReady(page, characterPath("상세"));
    const ready = await item(page).boundingBox();
    await gotoReady(page, characterPath("크라켄준비중"));
    await expect(item(page)).toContainText("준비 중");
    await expect(item(page)).not.toContainText("티어까지");
    const pending = await item(page).boundingBox();
    expect(Math.round(pending.height), "'준비 중' 높이 = 점수 있을 때").toBe(Math.round(ready.height));
    await gotoReady(page, characterPath("크라켄에스더"));
    await expect(item(page)).toContainText("10,183.94");
    await expect(item(page)).toContainText("에스더");
    await expect(item(page)).toContainText("최고 티어");
    expect(await barWidth(page), "최고 티어 막대").toBe(100);
  });
}

test("@크라켄점수 공개 전(DISABLED)이나 점수가 없는 응답은 항목이 없다 @regression", async ({ page }) => {
  for (const name of ["크라켄꺼짐", "전투력계산"]) {
    await gotoReady(page, characterPath(name));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
    await expect(item(page)).toHaveCount(0);
  }
});

// QA v0.3.1 P2-6·7: what the score is (not the official combat power) and
// where the tiers start behind ⓘ; '준비 중' says why, with no empty bar that
// reads as 0 points (backend 1팀's reason sentences, the page's '갱신').
/**
 * The strip's parts whose text runs past their box: text nodes only (not scrollWidth: the ⓘ's 44px tap area, an
 * invisible ::after on phones, reaches past the row without cutting anything; nor the ⓘ's own box; QA live 11-28).
 */
const cutParts = (box) =>
  box.evaluate((el) =>
    [...el.querySelectorAll("small, :scope > span")]
      .filter((n) => {
        const r = n.getBoundingClientRect();
        const walker = document.createTreeWalker(n, NodeFilter.SHOW_TEXT);
        for (let t = walker.nextNode(); t; t = walker.nextNode()) {
          if (!t.textContent.trim()) continue;
          const range = document.createRange();
          range.selectNodeContents(t);
          const b = range.getBoundingClientRect();
          if (b.right > r.right + 1 || b.left < r.left - 1) return true;
        }
        return false;
      })
      .map((n) => n.textContent),
  );

// The check itself (A37): a part cut by a one-line ellipsis is still reported, so a no-cut pass above means something.
test("@크라켄점수 360 잘림 확인은 말줄임으로 잘린 글자를 잡는다 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 900 });
  await gotoReady(page, characterPath("크라켄준비중"));
  const box = item(page);
  await expect(box).toContainText("준비 중");
  const long = "갱신하면 계산돼요 갱신하면 계산돼요 갱신하면 계산돼요 갱신하면 계산돼요";
  await box.evaluate((el, text) => {
    const n = el.querySelector("small") ?? el.querySelector(":scope > span");
    n.textContent = text;
    Object.assign(n.style, { display: "block", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: "120px" });
  }, long);
  expect(await cutParts(box), "말줄임 잘림").toContain(long);
});

for (const width of [1280, 360])
  test(`@크라켄점수 ${width} ⓘ 안내와 '준비 중' 이유, 빈 막대 없음, 잘림 없음 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await gotoReady(page, characterPath("상세"));
    await item(page).getByRole("button", { name: "크라켄 점수 안내" }).click();
    const help = page.getByRole("dialog");
    await expect(help).toContainText("공식 전투력과는 다른 값");
    await expect(help).toContainText("다이아 티어는 5,000점부터, 마스터 티어는 6,700점부터예요.");
    await page.keyboard.press("Escape");
    await expect(help).toHaveCount(0);

    for (const [name, short, long] of [
      ["크라켄준비중", "갱신하면 계산돼요", "이전에 조회한 기록이라 점수를 아직 계산하지 않았어요."],
      ["크라켄실패", "계산하지 못했어요", "점수를 계산하지 못했어요. 잠시 뒤 갱신해 주세요."],
    ]) {
      await gotoReady(page, characterPath(name));
      const box = item(page);
      await expect(box).toContainText("준비 중");
      await expect(box).toContainText(short);
      // No bar at all: an empty one read as 0 points.
      await expect(box.locator("span[aria-hidden]")).toHaveCount(0);
      const cut = await cutParts(box);
      expect(cut, "잘린 줄").toEqual([]);
      await box.getByRole("button", { name: "크라켄 점수 안내" }).click();
      await expect(page.getByRole("dialog")).toContainText(long);
      await page.keyboard.press("Escape");
    }
  });
// 2부 guard (api #1127): '업데이트로 계산 안 함' where the score goes, PM 총괄's sentence behind ⓘ (11-29). Never
// '준비 중' (reads as 'soon'), never a line asking for a refresh, never a 0 or an empty bar; its line keeps its box.
for (const width of [320, 1280])
  test(`@크라켄점수 ${width} 2부 막기: 업데이트로 계산 안 함, 갱신하라는 말 없음, 잘림·흔들림 없음 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await gotoReady(page, characterPath("효율업데이트가드"));
    const box = item(page);
    await expect(box).toContainText("업데이트로 계산 안 함");
    await expect(box).not.toContainText(/준비 중|갱신|\d점/);
    await expect(box.locator("span[aria-hidden]")).toHaveCount(0);
    expect(await cutParts(box), "잘린 줄").toEqual([]);
    await page.waitForTimeout(800);
    expect((await shiftsSince(page)).all, "첫 로드 흔들림").toBe(0);
    await box.getByRole("button", { name: "크라켄 점수 안내" }).click();
    const help = page.getByRole("dialog");
    await expect(help).toContainText("게임 업데이트로 캐릭터 정보가 바뀌어 지금은 계산하지 않아요. 바뀐 정보를 확인하면 다시 보여 드려요.");
    await expect(help).not.toContainText("갱신");
    await page.keyboard.press("Escape");
  });
// Codex QA v0.3.1 P3 #9: the strip sat 20px inside the banner and the tab row at 1280 (1124 + 20px against 1180 + 28px;
// x 98 against 78). Its content edge is the banner's at every width (tablet 24px, phones 16px) and, wide, the tab row's.
const contentLeft = (locator) =>
  locator.evaluate((el) => Math.round(el.getBoundingClientRect().left + parseFloat(getComputedStyle(el).paddingLeft)));
for (const width of [1280, 860, 740, 360])
  test(`@크라켄점수 ${width} 줄의 왼쪽 끝이 배너 · 탭 줄과 같다 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await gotoReady(page, characterPath("상세"));
    await expect(item(page)).toBeVisible();
    const strip = await contentLeft(item(page));
    expect(strip, "배너와 같은 왼쪽 끝").toBe(await contentLeft(page.locator('[class*="bannerInner"]').first()));
    if (width === 1280) {
      expect(strip, "탭 줄과 같은 왼쪽 끝").toBe(await contentLeft(page.locator('[class*="tabInner"]').first()));
      expect(strip).toBe(78);
    }
  });