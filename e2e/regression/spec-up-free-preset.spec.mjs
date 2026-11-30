// 스펙업 '재화 가치' 저장한 선택(backlog row 8, presets): 칩 아래 두 단추. '이 선택 저장'은 지금 고른 칩을 이 브라우저에 두고,
// '저장한 선택 불러오기'는 그것을 다시 고른다. 저장한 선택은 단추를 눌러야만 쓰인다: free 없는 링크는 저장한 것이 있어도 모든 재료를
// 시세로 센다(보낸 사람과 같은 답). 아무 일도 하지 않을 단추는 꺼져 있다(이미 저장한 선택, 저장한 것 없음). 두 단추는 첫
// 화면부터 그 자리라, 저장한 것을 읽어도 · 누르고 새 목록이 와도 아무것도 움직이지 않는다. 저장이 막힌 브라우저에서도 오류 없이.
import { test, expect, characterPath, expectNoHorizontalOverflow, specUpListPath } from "../support/fixtures.mjs";
import { shiftsSince, watchShifts } from "../support/shifts.mjs";

const LIST = "/api/characters/spec-up";
const listAsked = (r) => new URL(r.url()).pathname === LIST;
const chips = (page) => page.getByRole("group", { name: "0골드로 셀 재료" });
const chip = (page, name) => chips(page).getByRole("button", { name, exact: true });
const preset = (page) => page.getByRole("group", { name: "저장한 선택" });
const saveButton = (page) => preset(page).getByRole("button", { name: "이 선택 저장", exact: true });
const loadButton = (page) => preset(page).getByRole("button", { name: "저장한 선택 불러오기", exact: true });
const KEY = "loakraken:spec-up-free";
const pageBox = (locator) =>
  locator.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.x + scrollX, y: r.y + scrollY, width: r.width, height: r.height };
  });

for (const width of [320, 1280])
  test(`${width}: 고른 칩을 저장하고 다 끈 뒤 저장한 선택으로 되돌리면 주소 · 칩이 그 값, 아무것도 움직이지 않는다 @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await page.goto(specUpListPath("전투력계산"));
    await expect(chips(page)).toBeVisible();
    // Nothing saved yet: saving is on, putting back is off.
    await expect(saveButton(page)).not.toHaveAttribute("aria-disabled", "true");
    await expect(loadButton(page)).toHaveAttribute("aria-disabled", "true");
    // An off button says why (codex P3 on #2053).
    await expect(loadButton(page)).toHaveAccessibleDescription("저장한 선택이 아직 없어요.");
    // Read only as that description, never also as page text in the group (codex P3 on #2053).
    expect(await preset(page).ariaSnapshot(), "이유 문장은 설명으로만").not.toContain("저장한 선택이 아직 없어요");
    const box = await pageBox(preset(page));
    await chip(page, "재련 책").click();
    await chip(page, "운명의 파편").click();
    await expect.poll(() => new URL(page.url()).searchParams.get("free")).toBe("SHARD,BOOK");
    await saveButton(page).click();
    await expect(page.getByRole("status").filter({ hasText: "지금 고른 재료를 이 브라우저에 저장했어요." })).toBeAttached();
    expect(await page.evaluate((key) => localStorage.getItem(key), KEY), "api 순서로 저장").toBe("SHARD,BOOK");
    // The choice on screen is the saved one: both off (what a sighted user sees after saving).
    await expect(saveButton(page)).toHaveAttribute("aria-disabled", "true");
    await expect(loadButton(page)).toHaveAttribute("aria-disabled", "true");
    await expect(saveButton(page)).toHaveAccessibleDescription("지금 고른 재료가 저장한 선택과 같아요.");
    await expect(loadButton(page)).toHaveAccessibleDescription("지금 고른 재료가 저장한 선택과 같아요.");
    // Both chips off: putting back is on; pressing it chooses the saved two again.
    await chip(page, "운명의 파편").click();
    await chip(page, "재련 책").click();
    await expect.poll(() => new URL(page.url()).searchParams.has("free")).toBe(false);
    await expect(loadButton(page)).not.toHaveAttribute("aria-disabled", "true");
    await loadButton(page).click();
    await expect(chip(page, "운명의 파편")).toHaveAttribute("aria-pressed", "true");
    await expect(chip(page, "재련 책")).toHaveAttribute("aria-pressed", "true");
    await expect(chip(page, "파괴석")).toHaveAttribute("aria-pressed", "false");
    await expect.poll(() => new URL(page.url()).searchParams.get("free")).toBe("SHARD,BOOK");
    // The list's own line tells what it was counted with, by name (the button adds no second line).
    await expect(page.getByRole("status").filter({ hasText: "0골드로 세어 다시 정렬했어요" }).getByText("운명의 파편, 재련 책을", { exact: true })).toBeAttached();
    await expect(loadButton(page)).toHaveAttribute("aria-disabled", "true");
    expect(await pageBox(preset(page)), "저장 단추 줄 상자 그대로").toEqual(box);
    if (width === 320) await expectNoHorizontalOverflow(page);
    await page.waitForTimeout(500);
    const { all, moved } = await shiftsSince(page);
    expect(all, `흔들림 (${moved})`).toBe(0);
  });

test("저장한 것이 있어도 free 없는 링크는 모든 재료를 시세로: 첫 목록 요청에 freeCurrencies 없음, 칩은 다 꺼짐 @regression", async ({ page }) => {
  await page.addInitScript((key) => localStorage.setItem(key, "LAVA_BREATH,GUARDIAN"), KEY);
  const asked = page.waitForRequest(listAsked);
  await page.goto(specUpListPath("전투력계산"));
  expect(new URL((await asked).url()).searchParams.has("freeCurrencies"), "저장한 선택을 스스로 쓰지 않음").toBe(false);
  for (const button of await chips(page).getByRole("button").all()) await expect(button).toHaveAttribute("aria-pressed", "false");
  await expect(loadButton(page)).not.toHaveAttribute("aria-disabled", "true");
  // Putting it back asks the list with the saved value (api order).
  const next = page.waitForRequest((r) => listAsked(r) && new URL(r.url()).searchParams.has("freeCurrencies"));
  await loadButton(page).click();
  expect(new URL((await next).url()).searchParams.get("freeCurrencies")).toBe("LAVA_BREATH,GUARDIAN");
});

test("저장한 값이 있어도 없어도 첫 화면의 두 단추 자리는 같다(저장한 것을 읽어도 움직이지 않음) @regression", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto(specUpListPath("전투력계산"));
  await expect(preset(page)).toBeVisible();
  const empty = await pageBox(preset(page));
  await page.evaluate((key) => localStorage.setItem(key, "BOOK"), KEY);
  await watchShifts(page);
  await page.reload();
  await expect(loadButton(page)).not.toHaveAttribute("aria-disabled", "true");
  expect(await pageBox(preset(page)), "저장한 값이 있는 첫 화면").toEqual(empty);
  await page.waitForTimeout(500);
  const { all, moved } = await shiftsSince(page);
  expect(all, `흔들림 (${moved})`).toBe(0);
});

test("저장이 막힌 브라우저: 오류 없이 단추는 그대로, 저장한 선택은 꺼진 채 @regression", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      get() {
        throw new DOMException("blocked", "SecurityError");
      },
    });
  });
  await page.goto(specUpListPath("전투력계산"));
  await expect(chips(page)).toBeVisible();
  await chip(page, "수호석").click();
  await saveButton(page).click();
  // Not kept, so not said as kept (codex P2 on #2053).
  await expect(page.getByRole("status").filter({ hasText: "이 브라우저에서는 저장하지 못했어요." })).toBeAttached();
  await expect(page.getByRole("status").filter({ hasText: "저장했어요." })).toHaveCount(0);
  await expect(loadButton(page)).toHaveAttribute("aria-disabled", "true");
  await expect(chip(page, "수호석")).toHaveAttribute("aria-pressed", "true");
  expect(errors, "페이지 오류 없음").toEqual([]);
});

// 추천 순서 shows no list status line, so a load there is said by the preset line (codex P2 on #2053).
test("추천 순서에서 불러오면 알림 한 줄, 순서 요청에 그 값 @regression", async ({ page }) => {
  await page.addInitScript((key) => localStorage.setItem(key, "DESTRUCTION,GUARDIAN"), KEY);
  await page.goto(characterPath("스펙순서", "specup"));
  await expect(loadButton(page)).not.toHaveAttribute("aria-disabled", "true");
  const asked = page.waitForRequest((r) => r.url().includes("/api/characters/spec-up/path?") && r.url().includes("freeCurrencies="));
  await loadButton(page).click();
  expect(new URL((await asked).url()).searchParams.get("freeCurrencies")).toBe("DESTRUCTION,GUARDIAN");
  await expect(page.getByRole("status").filter({ hasText: "저장한 선택을 불러왔어요." })).toBeAttached();
});

// The same words said again are a new node, so they are read again (codex P3 on #2053).
test("두 번 저장하면 두 번 다 알린다(같은 문장도 새로) @regression", async ({ page }) => {
  await page.goto(specUpListPath("전투력계산"));
  await expect(chips(page)).toBeVisible();
  await page.evaluate(() => {
    window.__presetSaid = 0;
    const region = [...document.querySelectorAll('[role="status"]')].find((el) => el.previousElementSibling?.getAttribute("aria-label") === "저장한 선택");
    new MutationObserver((records) => {
      for (const r of records) for (const n of r.addedNodes) if (n.textContent?.includes("저장했어요")) window.__presetSaid++;
    }).observe(region, { childList: true, subtree: true });
  });
  await chip(page, "파괴석").click();
  await saveButton(page).click();
  await chip(page, "수호석").click();
  await saveButton(page).click();
  await expect.poll(() => page.evaluate(() => window.__presetSaid)).toBe(2);
});

test.describe("320 터치", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 320, height: 800 } });
  test("두 단추마다 가운데 44 × 44 어디를 눌러도 그 단추, 칩의 44와 겹치지 않음 @regression", async ({ page }) => {
    await page.goto(specUpListPath("전투력계산"));
    await expect(preset(page)).toBeVisible();
    const buttons = [...(await chips(page).getByRole("button").all()), ...(await preset(page).getByRole("button").all())];
    for (const button of buttons) {
      await button.evaluate((el) => el.scrollIntoView({ block: "center" }));
      const misses = await button.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const out = [];
        for (const dx of [-21, 0, 21])
          for (const dy of [-21, 0, 21]) {
            const hit = document.elementFromPoint(r.left + r.width / 2 + dx, r.top + r.height / 2 + dy);
            if (!hit || !(hit === el || el.contains(hit))) out.push(`(${dx},${dy}) → ${hit?.tagName} '${(hit?.textContent ?? "").trim().slice(0, 8)}'`);
          }
        return out;
      });
      expect(misses, await button.textContent()).toEqual([]);
    }
  });
});
