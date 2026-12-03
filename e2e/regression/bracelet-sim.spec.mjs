// 회귀(PM 총괄 11-30, T4 팔찌 효과 시뮬레이터): 공식 확률표대로 부여·잠금·변환·재변환권을 따라간다. 뽑기는 브라우저의
// 무작위라 효과 이름은 보지 않고 규칙만 본다: 고대는 부여 2~3줄, 처음 부여가 시도 1회·실링 1회분, 시도를 다 쓰면 재변환권
// 3장(실링 없음), 잠근 줄은 변환 결과에도 그대로, '기존 효과 유지'면 줄이 그대로, 끝나면 변환 버튼은 없고 처음부터 다시가 주 버튼이다. 요청은 없다.
// 스위치(BRACELET_SIM)는 정확히 on일 때만 열린다(어느 호스트든). 그 밖의 값이면 화면이 404다(@flag, 실행할 때 준 값을 서버도 받는다).
import { test, expect, gotoReady, expectNoHorizontalOverflow, chooseOption } from "../support/fixtures.mjs";
import { shiftMark, shiftsSince, watchShifts } from "../support/shifts.mjs";

// What the e2e server gets (playwright.config: this run's value, else "on"). Fail-closed: exactly "on", any host.
const on = (process.env.BRACELET_SIM ?? "on").trim().toLowerCase() === "on";

// The granted rows (the fixed ones are a list of their own above).
const linesOf = (page) => page.getByRole("list", { name: "부여 효과" }).getByRole("listitem");
// The convert result: a modal dialog over the page (codex #2081 P2: it takes no room on the page).
const resultOf = (page) => page.getByRole("dialog", { name: "변환 결과" });
const newRows = (page) => resultOf(page).getByRole("list", { name: "변환 결과 효과" }).getByRole("listitem");
const statusValue = (page, term) => page.locator("dl div", { has: page.locator("dt", { hasText: term }) }).locator("dd");

test.describe("팔찌 효과 시뮬레이터 @regression", () => {
  test.skip(!on, "BRACELET_SIM is off on this server");

  test("고대: 부여 → 잠금 → 변환 3회(실링) → 재변환권 3회(실링 없음) → 끝", async ({ page }) => {
    const calls = [];
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (url.pathname.startsWith("/api/") && url.pathname !== "/api/flags") calls.push(url.pathname);
    });
    await gotoReady(page, "/tools/bracelet");
    await expect(page.getByRole("heading", { name: "팔찌 효과 시뮬레이터", level: 1 })).toBeVisible();
    await expect(page.getByRole("radio", { name: "고대" })).toBeChecked();
    await expect(page.getByRole("textbox", { name: "시도 횟수" })).toHaveValue("4");
    await expect(page.getByRole("textbox", { name: "1회 실링" })).toHaveValue("60000");
    await expect(page.getByText("공식 예시 화면 값(4회, 60,000 실링)")).toBeVisible();
    // 계산 검증 11-30: our two readings are named on screen.
    await expect(page.getByText("처음 부여도 시도 횟수 중 1회로 세요.")).toBeVisible();
    await expect(page.getByText(/그 줄의 지금 효과도 다시 나올 수 있어요/)).toBeVisible();

    await page.getByRole("button", { name: "효과 부여" }).click();
    // Settled first (auto-retrying), then read: count() itself does not wait.
    await expect(page.getByRole("button", { name: "변환", exact: true })).toBeVisible();
    const granted = page.getByRole("list", { name: "부여 효과" }).getByRole("button", { name: / 잠금$/ });
    const count = await granted.count();
    expect(count, "고대 부여는 2~3줄").toBeGreaterThanOrEqual(2);
    expect(count).toBeLessThanOrEqual(3);
    await expect(statusValue(page, "남은 시도")).toHaveText("3");
    await expect(statusValue(page, "쓴 실링")).toHaveText("60,000");
    await expect(statusValue(page, "재변환권")).toHaveText("3장");
    // The setup is closed once started.
    await expect(page.getByRole("button", { name: "고정 효과 무작위로 정하기" })).toBeDisabled();

    const firstGranted = linesOf(page).nth(0);
    // The effect as shown (a granted row also holds a hidden copy of the widest effect for its room).
    const lockedText = (await firstGranted.locator("[data-effect]").textContent()) ?? "";
    await firstGranted.getByRole("button").click();
    await expect(firstGranted.getByRole("button")).toHaveAttribute("aria-pressed", "true");

    for (let i = 0; i < 6; i++) {
      const byTicket = i >= 3;
      await page.getByRole("button", { name: byTicket ? "재변환권으로 변환" : "변환", exact: true }).click();
      const result = resultOf(page);
      await expect(result).toBeVisible();
      await expect(newRows(page).first(), "잠근 줄은 변환 결과에도 그대로").toContainText(lockedText);
      await expect(newRows(page)).toHaveCount(count);
      const before = await linesOf(page).allTextContents();
      if (i % 2) {
        await result.getByRole("button", { name: "기존 효과 유지" }).click();
        await expect.poll(() => linesOf(page).allTextContents(), { message: "기존 효과 유지: 줄이 그대로" }).toEqual(before);
      } else {
        await result.getByRole("button", { name: "새 효과로 바꾸기" }).click();
      }
      await expect(resultOf(page)).toHaveCount(0);
      await expect(statusValue(page, "남은 시도")).toHaveText(String(Math.max(0, 2 - i)));
      await expect(statusValue(page, "쓴 실링")).toHaveText(byTicket ? "240,000" : `${(120_000 + i * 60_000).toLocaleString("ko-KR")}`);
      await expect(statusValue(page, "재변환권")).toHaveText(`${byTicket ? 5 - i : 3}장`);
      await expect(linesOf(page).nth(0)).toContainText(lockedText);
    }
    // Nothing left: no convert button, and starting over is the main one.
    await expect(page.getByRole("button", { name: /변환$/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "처음부터 다시" })).toBeFocused();
    await expect(page.getByText("시도와 재변환권을 모두 썼어요.", { exact: false })).toBeVisible();
    await expect(firstGranted.getByRole("button")).toBeDisabled();
    expect(calls, "브라우저 안에서만 돈다(요청 없음)").toEqual([]);

    await page.getByRole("button", { name: "처음부터 다시" }).click();
    await expect(page.getByRole("button", { name: "효과 부여" })).toBeEnabled();
    await expect(page.getByRole("button", { name: "고정 효과 무작위로 정하기" })).toBeEnabled();
  });

  test("유물: 재변환권이 없고, 부여는 1~2줄이다", async ({ page }) => {
    await gotoReady(page, "/tools/bracelet");
    await page.getByRole("radio", { name: "유물" }).click();
    await expect(statusValue(page, "재변환권")).toHaveText("없음");
    await page.getByRole("button", { name: "효과 부여" }).click();
    await expect(statusValue(page, "남은 시도")).toHaveText("3");
    const count = await page.getByRole("list", { name: "부여 효과" }).getByRole("button", { name: / 잠금$/ }).count();
    expect(count).toBeGreaterThanOrEqual(1);
    expect(count).toBeLessThanOrEqual(2);
    for (let i = 0; i < 3; i++) {
      await page.getByRole("button", { name: "변환", exact: true }).click();
      await page.getByRole("button", { name: "새 효과로 바꾸기" }).click();
    }
    await expect(statusValue(page, "남은 시도")).toHaveText("0");
    await expect(page.getByRole("button", { name: /변환$/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "재변환권으로 변환" })).toHaveCount(0);
    // 유물 never had tickets: the end line names only the tries (계산 검증 11-30 P3).
    await expect(page.getByText("시도를 모두 썼어요.", { exact: false })).toBeVisible();
    await expect(page.getByText("재변환권을 모두 썼어요", { exact: false })).toHaveCount(0);
  });

  test("키보드만으로: 단계마다 다음 버튼에 초점이 가고, 같은 효과가 다시 나오면 '그대로'다", async ({ page }) => {
    await gotoReady(page, "/tools/bracelet");
    await page.getByRole("button", { name: "효과 부여" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "변환", exact: true })).toBeFocused();
    await page.keyboard.press("Enter");
    const result = resultOf(page);
    await expect(result.getByRole("button", { name: "새 효과로 바꾸기" })).toBeFocused();
    await expect(result.getByRole("heading", { name: "지금 효과" })).toBeVisible();
    // Each redrawn row says whether it changed: 새 효과 or 그대로 (nothing is locked here).
    for (const tag of await newRows(page).locator("span:first-child").allTextContents())
      expect(["새 효과", "그대로"]).toContain(tag);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "변환", exact: true })).toBeFocused();
  });

  test("변환 결과 창에서 Esc는 기존 효과를 유지한다(안전한 쪽)", async ({ page }) => {
    await gotoReady(page, "/tools/bracelet");
    await page.getByRole("button", { name: "효과 부여" }).click();
    await expect(page.getByRole("button", { name: "변환", exact: true })).toBeVisible();
    const before = await linesOf(page).allTextContents();
    await page.getByRole("button", { name: "변환", exact: true }).click();
    await expect(resultOf(page)).toBeVisible();
    // Said in the dialog before it happens (codex #2081 P3).
    await expect(resultOf(page)).toContainText("창을 닫으면(Esc) 기존 효과를 유지해요.");
    await page.keyboard.press("Escape");
    await expect(resultOf(page)).toHaveCount(0);
    await expect.poll(() => linesOf(page).allTextContents()).toEqual(before);
    await expect(statusValue(page, "남은 시도")).toHaveText("2");
    await expect(page.getByRole("status").filter({ hasText: "번째 변환" })).toHaveText("1번째 변환: 기존 효과를 유지했어요.");
  });

  // A7 (codex #2081 P2): the granted rows' room is held from the first paint and the result is a modal, so a whole run
  // moves nothing on the page, every shift counted (input ones too).
  for (const width of [320, 1280])
    test(`@A7 ${width}: 한 판 내내(부여 → 잠금 → 변환 · 선택 → 재변환권 → 처음부터 다시) 아무것도 움직이지 않는다`, async ({ page }) => {
      test.setTimeout(90_000);
      await page.setViewportSize({ width, height: 900 });
      await watchShifts(page);
      await gotoReady(page, "/tools/bracelet");
      await page.evaluate(() => document.fonts.ready);
      const mark = await shiftMark(page);
      await page.getByRole("button", { name: "효과 부여" }).click();
      await expect(page.getByRole("button", { name: "변환", exact: true })).toBeVisible();
      await linesOf(page).first().getByRole("button").click();
      for (let i = 0; i < 6; i++) {
        await page.getByRole("button", { name: i >= 3 ? "재변환권으로 변환" : "변환", exact: true }).click();
        await resultOf(page).getByRole("button", { name: i % 2 ? "기존 효과 유지" : "새 효과로 바꾸기" }).click();
        await expect(resultOf(page)).toHaveCount(0);
      }
      await page.getByRole("button", { name: "처음부터 다시" }).click();
      await expect(page.getByRole("button", { name: "효과 부여" })).toBeVisible();
      await page.waitForTimeout(300);
      const shift = await shiftsSince(page, mark);
      expect(shift.all, `흔들림 (${shift.moved})`).toBe(0);
    });

  test("효과 부여를 두 번 눌러도(더블클릭) 그 자리에 생긴 변환이 눌리지 않는다", async ({ page }) => {
    await gotoReady(page, "/tools/bracelet");
    await page.getByRole("button", { name: "효과 부여" }).dblclick();
    await expect(page.getByRole("button", { name: "변환", exact: true })).toBeVisible();
    await expect(statusValue(page, "남은 시도")).toHaveText("3");
    await expect(resultOf(page)).toHaveCount(0);
  });

  test("시도 횟수가 숫자가 아니면 부여할 수 없고, 같은 줄에 이유가 뜬다", async ({ page }) => {
    await gotoReady(page, "/tools/bracelet");
    const tries = page.getByRole("textbox", { name: "시도 횟수" });
    await tries.fill("abc");
    await expect(tries).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByText("시도 횟수는 1~20, 실링은 0 이상의 정수로 넣어 주세요.")).toBeVisible();
    await expect(page.getByRole("button", { name: "효과 부여" })).toBeDisabled();
    await tries.fill("6");
    await page.getByRole("button", { name: "효과 부여" }).click();
    await expect(statusValue(page, "남은 시도")).toHaveText("5");
  });

  test("내 팔찌(등급·고정 효과·시도·실링)는 주소에 남아 새로 고쳐도 그대로다", async ({ page }) => {
    await gotoReady(page, "/tools/bracelet");
    await page.getByRole("radio", { name: "유물" }).click();
    await page.getByRole("textbox", { name: "시도 횟수" }).fill("5");
    // A set effect, not the random button: a random pick can be the default (치명), which the address leaves out.
    await chooseOption(page, page.getByRole("combobox", { name: "고정 효과 1" }), "전투 특성 · 신속");
    await expect(page).toHaveURL(/grade=relic/);
    await expect(page).toHaveURL(/tries=5/);
    await expect(page).toHaveURL(/f1=/);
    await page.reload();
    await expect(page.getByRole("radio", { name: "유물" })).toBeChecked();
    await expect(page.getByRole("textbox", { name: "시도 횟수" })).toHaveValue("5");
    await expect(page.getByRole("combobox", { name: "고정 효과 1" })).toHaveText("전투 특성 · 신속");
    // A key this grade does not have shows the default (전투 특성 · 치명), not a broken row.
    await gotoReady(page, "/tools/bracelet?f1=special%3A%EC%97%86%EB%8A%94%20%ED%9A%A8%EA%B3%BC");
    await expect(page.getByRole("combobox", { name: "고정 효과 1" })).toHaveText("전투 특성 · 치명");
  });

  test("320: 긴 특수 효과를 고정으로 골라도 가로로 넘치지 않는다", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await gotoReady(page, "/tools/bracelet");
    // Random fixed lines until one is a long special effect (the list's longest are ~80 characters).
    const first = page.getByRole("combobox", { name: "고정 효과 1" });
    for (let i = 0; i < 200 && ((await first.textContent()) ?? "").length < 50; i++)
      await page.getByRole("button", { name: "고정 효과 무작위로 정하기" }).click();
    expect(((await first.textContent()) ?? "").length).toBeGreaterThanOrEqual(50);
    await expectNoHorizontalOverflow(page);
    await page.getByRole("button", { name: "효과 부여" }).click();
    await expect(page.getByRole("button", { name: "변환", exact: true })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    // This tool's own buttons: the three cards (section with an h2), not the shared header and tab row above them.
    const small = await page.locator("main section:has(> h2) button:visible").evaluateAll((buttons) =>
      buttons.filter((b) => b.getBoundingClientRect().height < 44).map((b) => b.textContent?.trim()),
    );
    expect(small, "버튼은 44px 이상").toEqual([]);
  });
});

test(`@flag 팔찌 효과 시뮬레이터: ${on ? "보임" : "스위치가 꺼지면 404"} @regression`, async ({ page }) => {
  // The status through the request API: a 404 navigation logs a console error the fixture would count (as byok-off).
  const response = await page.request.get("/tools/bracelet");
  expect(response.status()).toBe(on ? 200 : 404);
  const html = await response.text();
  if (on) expect(html).toContain("팔찌 효과 시뮬레이터");
  else expect(html, "꺼지면 화면 글이 첫 HTML에도 없다").not.toContain("효과 부여");
});
