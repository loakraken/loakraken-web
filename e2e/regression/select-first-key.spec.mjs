// 회귀(QA 2026-11-13 10시 P2): 한 번도 쓰지 않은 공통 Select에 키보드 포커스가 가면, 가벼운 단추가
// 전체 Select로 바뀌는 동안 포커스가 <body>로 빠졌다. 그래서 첫 Enter·Space·ArrowDown이 사라지고,
// 바로 Tab을 다시 누르면 같은 칸에 다시 머물렀다. 전체 Select 코드가 늦게 와도(느린 연결) 포커스는
// 칸에 남고, 그 사이 누른 키로 목록이 열리며, 다음 Tab은 다음 칸으로 간다.
import { test, expect, gotoReady } from "../support/fixtures.mjs";

/**
 * Holds every script chunk asked for from now on (the full Select's code), as on a slow connection.
 * `arrived()` waits until every held chunk's response has fully arrived, then two frames for the
 * code to run and the swap to commit: the point after which the full Select can exist (codex #1576
 * P3: an event, not a fixed time). waitForLoadState("networkidle") does not do this here: the page
 * reached that state before, so it returns at once.
 */
async function slowChunks(page, ms = 800) {
  const held = [];
  await page.route(/\/_next\/static\/chunks\/.*\.js(\?|$)/, async (route) => {
    held.push(route.request());
    await new Promise((resolve) => setTimeout(resolve, ms));
    await route.continue();
  });
  return {
    arrived: async () => {
      await expect.poll(() => held.length, { timeout: 10_000, message: "붙잡은 코드 요청이 없음" }).toBeGreaterThan(0);
      for (let done = 0; done < held.length; done += 1) {
        const response = await held[done].response();
        await response?.finished();
      }
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    },
  };
}

const focused = (page) =>
  page.evaluate(() => {
    const el = document.activeElement;
    return el === document.body || !el ? "BODY" : `${el.getAttribute("role") ?? el.tagName}:${el.getAttribute("aria-label") ?? el.id}`;
  });

for (const key of ["ArrowDown", "Enter", " "]) {
  test(`처음 쓰는 Select: 포커스 직후 '${key === " " ? "Space" : key}'로 목록이 열린다(코드가 늦게 와도) @regression`, async ({ page }) => {
    await gotoReady(page, "/tools/hell-reward");
    const field = page.getByRole("combobox", { name: "클리어 단계" });
    await expect(field).toBeVisible();
    await slowChunks(page);
    await field.focus();
    await page.keyboard.press(key);
    // While the code is on its way the field keeps focus.
    expect(await focused(page)).not.toBe("BODY");
    await expect(page.getByRole("listbox")).toBeVisible();
    // The list works from the keyboard: Escape closes it and focus is back on the field.
    await page.keyboard.press("Escape");
    await expect(page.getByRole("listbox")).toHaveCount(0);
    await expect(page.getByRole("combobox", { name: "클리어 단계" })).toBeFocused();
  });
}

test("처음 쓰는 Select: 포커스 직후 Tab은 다음 칸으로 간다(같은 칸에 다시 머물지 않음) @regression", async ({ page }) => {
  await gotoReady(page, "/tools/hell-reward");
  const field = page.getByRole("combobox", { name: "클리어 단계" });
  await expect(field).toBeVisible();
  const chunks = await slowChunks(page);
  await field.focus();
  // A second Tab 80–250 ms after the first (QA's window): after the swap began, before the code came.
  await page.waitForTimeout(150);
  await page.keyboard.press("Tab");
  // Judged once the held code has arrived (codex #1576 P3), not at a fixed time: nothing may pull focus back.
  await chunks.arrived();
  const after = await focused(page);
  expect(after, `Tab 뒤 포커스 ${after}`).not.toBe("BODY");
  // The field itself (by role and name, whichever button draws it) must not hold focus again.
  await expect(field, "Tab 뒤에도 같은 칸").not.toBeFocused();
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "클리어 단계" })).toBeVisible();
});

// codex #1576 P2: a key pressed while the code loads asks for the list, but the user may change their mind
// before it arrives. The list must not open, nor focus come back, on a field the user left or closed.
for (const [name, leave] of [
  ["Esc", async (page) => page.keyboard.press("Escape")],
  ["Tab", async (page) => page.keyboard.press("Tab")],
  ["다른 곳 누르기", async (page) => page.getByRole("heading", { level: 1 }).click()],
]) {
  test(`처음 쓰는 Select: 코드를 기다리는 중 아래 화살표 뒤 ${name} → 코드가 와도 목록이 열리지 않는다 @regression`, async ({ page }) => {
    await gotoReady(page, "/tools/hell-reward");
    const field = page.getByRole("combobox", { name: "클리어 단계" });
    await expect(field).toBeVisible();
    const chunks = await slowChunks(page);
    // Any list that appears at any moment counts: a list that opens on a field the user left and then
    // closes again (focus is elsewhere) is still a flash the user sees.
    // Open = a combobox saying aria-expanded="true", or a list actually shown. A closed list in the DOM
    // does not count: Base UI mounts it hidden as soon as its trigger takes focus (forceMount, so the
    // first open has its items ready), which is what Esc leaves behind (CI 43395995459).
    await page.evaluate(() => {
      window.__listboxSeen = false;
      const opened = () =>
        document.querySelector('[role=combobox][aria-expanded="true"]') != null ||
        [...document.querySelectorAll("[role=listbox]")].some((el) => el.checkVisibility({ visibilityProperty: true }));
      new MutationObserver(() => {
        if (opened()) window.__listboxSeen = true;
      }).observe(document.body, { childList: true, subtree: true, attributes: true });
    });
    await field.focus();
    await page.keyboard.press("ArrowDown");
    await leave(page);
    await chunks.arrived();
    expect(await page.evaluate(() => window.__listboxSeen), "코드가 온 뒤 목록이 열렸음").toBe(false);
    await expect(page.getByRole("listbox")).toHaveCount(0);
    if (name === "Esc") await expect(field, "Esc 뒤 포커스는 칸에").toBeFocused();
    else await expect(field, `${name} 뒤 칸이 포커스를 다시 가져감`).not.toBeFocused();
  });
}

// #1577: a letter typed while the code loads picks an item at once, as the full select's closed trigger does: '5' is
// 5단계, and '1' then '0' is one word, 10단계 (not 1단계, then 0단계). '1' '1' cycles to the next '1' item, 10단계
// (no label here starts with a doubled letter); 'x' matches nothing and is dropped, so '5' after it is 5단계 (codex
// #2379 P3-2). The pick stays once the code is here, the list stays closed and focus stays on the field.
for (const [keys, want] of [
  [["5"], "5단계"],
  [["1", "0"], "10단계"],
  [["1", "1"], "10단계"],
  [["x", "5"], "5단계"],
]) {
  test(`처음 쓰는 Select: 코드를 기다리는 중 '${keys.join("")}' 입력 → ${want}(코드가 와도 그대로) @regression`, async ({ page }) => {
    await gotoReady(page, "/tools/hell-reward");
    const field = page.getByRole("combobox", { name: "클리어 단계" });
    await expect(field).toHaveText("0단계");
    const chunks = await slowChunks(page);
    await field.focus();
    for (const key of keys) await page.keyboard.press(key);
    // Before the code: the light button shows the pick already.
    await expect(field).toHaveText(want);
    await chunks.arrived();
    await expect(page.getByRole("combobox", { name: "클리어 단계" })).toHaveText(want);
    await expect(page.getByRole("combobox", { name: "클리어 단계" })).toBeFocused();
    await expect(page.getByRole("listbox")).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`[?&]stage=${want.replace("단계", "")}(&|$)`));
  });
}

// #1577 (2): focus only (no key), then a press on an empty part of the page while the code loads. Focus goes to the
// page and the field must not take it back when the code arrives.
test("처음 쓰는 Select: 코드를 기다리는 중 빈 곳 누르기 → 코드가 와도 칸이 포커스를 가져가지 않는다 @regression", async ({ page }) => {
  await gotoReady(page, "/tools/hell-reward");
  const field = page.getByRole("combobox", { name: "클리어 단계" });
  await expect(field).toBeVisible();
  const chunks = await slowChunks(page);
  await field.focus();
  // An empty spot: the page's left margin beside the main column, at the field's height.
  const box = await field.boundingBox();
  await page.mouse.click(2, box.y + box.height / 2);
  expect(await focused(page), "빈 곳을 누른 뒤 포커스").toBe("BODY");
  await chunks.arrived();
  expect(await focused(page), "코드가 온 뒤 포커스").toBe("BODY");
  await expect(page.getByRole("listbox")).toHaveCount(0);
});

// codex #2379 P2: where a label starts with a doubled letter ('11' on a 0–40 list), the same letter again makes the
// word, as the full select does: '1' '1' is 11, not 1 then the next '1' item.
test("처음 쓰는 Select: 코드를 기다리는 중 '11' 입력 → 0–40 목록에서 11 @regression", async ({ page }) => {
  await gotoReady(page, `/tools/combat-power?character=${encodeURIComponent("방어구문열림")}`);
  const field = page.getByRole("combobox", { name: "투구 상급 재련 단계" });
  await expect(field).toBeVisible();
  await expect(field).not.toHaveText("11");
  const chunks = await slowChunks(page);
  await field.focus();
  await page.keyboard.press("1");
  await page.keyboard.press("1");
  await expect(field).toHaveText("11");
  await chunks.arrived();
  await expect(page.getByRole("combobox", { name: "투구 상급 재련 단계" })).toHaveText("11");
  await expect(page.getByRole("combobox", { name: "투구 상급 재련 단계" })).toBeFocused();
});

// codex #2379 P3-1: a letter, then Enter: the list opens as soon as the code is here, not 750ms after the letter (the
// wait that keeps a typed word whole is for a field at rest only). Timed in the page from the later of Enter and
// the last script chunk's arrival, so a slow load does not count against it.
test("처음 쓰는 Select: 글자 다음 Enter → 코드가 오면 바로 목록이 열린다(글자 뒤 750ms를 기다리지 않음) @regression", async ({ page }) => {
  await gotoReady(page, "/tools/hell-reward");
  const field = page.getByRole("combobox", { name: "클리어 단계" });
  await expect(field).toBeVisible();
  await page.evaluate(() => {
    window.__opened = 0;
    window.__key = 0;
    document.addEventListener("keydown", () => (window.__key = performance.now()), true);
    new MutationObserver(() => {
      if (!window.__opened && document.querySelector('[role=combobox][aria-expanded="true"]')) window.__opened = performance.now();
    }).observe(document.body, { childList: true, subtree: true, attributes: true });
  });
  // Held briefly, so both keys land on the light button before the code (150ms: well under the 750ms wait).
  await slowChunks(page, 150);
  await field.focus();
  await page.keyboard.press("5");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("listbox")).toBeVisible();
  const { opened, from } = await page.evaluate(() => {
    const chunks = performance
      .getEntriesByType("resource")
      .filter((entry) => entry.name.includes("/_next/static/chunks/"))
      .map((entry) => entry.responseEnd);
    return { opened: window.__opened, from: Math.max(window.__key, ...chunks) };
  });
  expect(opened - from, "코드 · Enter 뒤 목록이 열리기까지(ms)").toBeLessThan(500);
  await expect(page.getByRole("combobox", { name: "클리어 단계" })).toHaveText("5단계");
});
