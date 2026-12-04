// 전투력 시뮬레이터 '이 상태 고정'(N36, PM 총괄 12-02): 바꾼 상태를 고정하고 더 바꾸면, '지금 캐릭터보다'와 함께
// '고정한 상태보다'(두 api 답의 after 차이, %는 없음)가 나온다. 초기화는 고정을 남기고(지금 캐릭터와 고정 상태를 비교),
// '고정 풀기'로 그 줄이 사라진다. 0은 '0.00'(화살표 없음). 320에서 고정 → 바꾸기 → 답까지 입력 밖 흔들림 0, 가로 넘침 없음.
// 목 서버: 계산되는 바꾸기마다 +10, +11, …(순서대로).
import { test, expect, gotoReady, chooseOption, expectNoHorizontalOverflow } from "../support/fixtures.mjs";
import { shiftMark, shiftsSince, watchShifts } from "../support/shifts.mjs";

test("320: 이 상태 고정 → 더 바꾸면 고정한 상태보다, 초기화 · 이전 · 고정 풀기, 입력 밖 흔들림 0 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await watchShifts(page);
  await gotoReady(page, `/tools/combat-power?character=${encodeURIComponent("전투력계산")}`);
  // The result band: '전투력', then '예상 전투력' once something is changed (not the page's 전투력 시뮬레이터 hero).
  const band = page.getByRole("region", { name: /^(예상 )?전투력$/ });
  const pin = band.getByRole("button", { name: "이 상태 고정" });
  // Always there, usable once something is changed.
  await expect(pin).toHaveAttribute("aria-disabled", "true");
  await chooseOption(page, page.getByRole("combobox", { name: "투구 품질" }), "100");
  await expect(band).toContainText("지금 캐릭터보다 ▲ +10.00");
  await expect(pin).not.toHaveAttribute("aria-disabled", "true");
  await page.waitForTimeout(600);

  // The pin line appears on the tap itself (the user's input, approved scope); what follows is measured from there:
  // under load the tap's own frame could land past the 500 ms input window (seen once, 0.0002), which is not this leg.
  await pin.click();
  const unpin = band.getByRole("button", { name: "고정 풀기" });
  await expect(unpin).toBeVisible();
  const pinLine = band.locator("p").filter({ hasText: "고정한 상태보다" });
  await expect(pinLine).toHaveText("고정한 상태보다 0.00");
  await page.waitForTimeout(600);
  const mark = await shiftMark(page);

  // One more change (the weapon's quality, computed): the pin line is the band's value now less its value when pinned,
  // the two api answers as shown.
  const shown = async () => Number((await band.locator("p").nth(1).textContent()).replace(/[^\d.]/g, ""));
  const atPin = await shown();
  await chooseOption(page, page.getByRole("combobox", { name: "무기 품질" }), "100");
  await expect(band).not.toContainText("지금 캐릭터보다 ▲ +10.00");
  await expect(pinLine).not.toHaveText("고정한 상태보다 0.00");
  const gain = Math.round((await shown()) * 100 - atPin * 100) / 100;
  expect(gain).toBeGreaterThan(0);
  await expect(pinLine).toHaveText(`고정한 상태보다 ▲ +${gain.toFixed(2)}`);
  // Both lines fit the band at 320 (the longer one ran to the edge before, and its late answer counted as a shift).
  for (const line of [band.locator("p").filter({ hasText: "지금 캐릭터보다" }), pinLine])
    expect(await line.evaluate((el) => el.scrollWidth <= el.clientWidth), "한 줄 안에 들어감").toBe(true);
  await page.waitForTimeout(800);
  const moved = await shiftsSince(page, mark);
  // No layout-shift entry at all outside input: the late answer's longer number starts no text elsewhere (one text for
  // the number and its %, the arrow in a fixed slot).
  expect(moved.quiet, `고정 뒤 입력 밖 흔들림 (${moved.moved})`).toBe(0);
  await expectNoHorizontalOverflow(page);

  // 이전: back to the pinned edits → 0.00, no arrow.
  await page.getByRole("button", { name: "이전", exact: true }).click();
  await expect(pinLine).toHaveText("고정한 상태보다 0.00");
  // 초기화 keeps the pin: the character as it is against the pin → ▼ −10.00.
  await page.getByRole("button", { name: "초기화" }).click();
  await expect(pinLine).toHaveText("고정한 상태보다 ▼ −10.00");
  await expect(unpin).toBeVisible();
  // 고정 풀기: the line goes; with no edits the button waits again.
  await unpin.click();
  await expect(pinLine).toHaveCount(0);
  await expect(pin).toHaveAttribute("aria-disabled", "true");
});

// PM 총괄 P3 on #2227: offline, the fetch for new edits is paused and the last edits' answer is still in hand — the
// band never shows it as these edits' numbers: '—' and the reason; back online, a fresh answer.
test.describe("offline", () => {
  // The browser logs the requests it cannot send while offline.
  test.use({ allowConsoleErrors: true });
  test("320: 연결이 끊긴 채 더 바꾸면 '—'와 이유, 다시 연결되면 새 값 @regression", async ({ page, context }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await gotoReady(page, `/tools/combat-power?character=${encodeURIComponent("전투력계산")}`);
    const band = page.getByRole("region", { name: /^(예상 )?전투력$/ });
    await chooseOption(page, page.getByRole("combobox", { name: "투구 품질" }), "100");
    await expect(band).toContainText("지금 캐릭터보다 ▲ +10.00");
    await band.getByRole("button", { name: "이 상태 고정" }).click();
    const pinLine = band.locator("p").filter({ hasText: "고정한 상태보다" });
    await expect(pinLine).toHaveText("고정한 상태보다 0.00");

    await context.setOffline(true);
    await chooseOption(page, page.getByRole("combobox", { name: "무기 품질" }), "100");
    await expect(band).toContainText("인터넷 연결이 없어 바꾼 값을 아직 계산하지 못했어요. 연결되면 다시 계산해요.");
    await expect(band.locator("p").filter({ hasText: "지금 캐릭터보다" })).toHaveText("지금 캐릭터보다 —");
    await expect(pinLine).toHaveText("고정한 상태보다 —");
    // Not the last edits' numbers.
    await expect(band).not.toContainText("+10.00");
    await expect(band).not.toContainText("12,355.67");

    await context.setOffline(false);
    await expect(pinLine).toHaveText(/^고정한 상태보다 ▲ \+\d/);
    await expect(band.locator("p").filter({ hasText: "지금 캐릭터보다" })).toHaveText(/^지금 캐릭터보다 ▲ \+\d/);
    await expect(band).not.toContainText("인터넷 연결이 없어");
  });
});

// 계산 검증 FAIL on #2227: after a backend refresh (새로 갱신됐어요) the line mixed the new data's answer with the pinned
// answer from the old data. Here every answer after the pin is on newer data, 100 higher: a mixed line would be 100
// more than the fresh one. The line waits ('—') until the pinned edits are asked again on the new data.
test("320: 고정 뒤 캐릭터 정보가 새로 갱신되면 두 답이 같은 정보일 때만 값, 섞인 값은 없음 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await gotoReady(page, `/tools/combat-power?character=${encodeURIComponent("전투력계산")}`);
  const band = page.getByRole("region", { name: /^(예상 )?전투력$/ });
  await chooseOption(page, page.getByRole("combobox", { name: "투구 품질" }), "100");
  await expect(band).toContainText("지금 캐릭터보다 ▲ +10.00");
  await band.getByRole("button", { name: "이 상태 고정" }).click();
  const pinLine = band.locator("p").filter({ hasText: "고정한 상태보다" });
  await expect(pinLine).toHaveText("고정한 상태보다 0.00");
  const shown = async () => Number((await band.locator("p").nth(1).textContent()).replace(/[^\d.]/g, ""));
  const atPin = await shown();

  // From here the backend reads a newer cache.
  const NEWER = new Date(Date.now() + 60_000).toISOString();
  const lines = [];
  await page.route("**/api/combat-power/simulate", async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    // The web's route wraps the api's answer (envelope), as the rankings route does.
    const answer = (json.envelope ?? json).data;
    if (answer) {
      answer.fetchedAt = NEWER;
      if (answer.before != null) answer.before += 100;
      if (answer.after != null) answer.after += 100;
    }
    await route.fulfill({ response, json });
  });
  const watch = setInterval(async () => {
    try {
      lines.push(await pinLine.textContent({ timeout: 50 }));
    } catch {}
  }, 30);
  await chooseOption(page, page.getByRole("combobox", { name: "무기 품질" }), "100");
  // The page says the backend read newer data (its own line beside the band).
  await expect(page.getByText("캐릭터 정보가 새로 갱신됐어요.")).toBeVisible();
  // The fresh line: now's after less the pinned edits' after, both on the newer data (+100 on both sides).
  await expect(pinLine).toHaveText(/^고정한 상태보다 ▲ \+\d/);
  await page.waitForTimeout(400);
  clearInterval(watch);
  const now = await shown();
  const fresh = Math.round((now - (atPin + 100)) * 100) / 100;
  await expect(pinLine).toHaveText(`고정한 상태보다 ▲ +${fresh.toFixed(2)}`);
  // Never the mixed value (now on the new data − the pinned answer on the old data = fresh + 100).
  const mixed = `+${(fresh + 100).toFixed(2)}`;
  expect(lines.filter((text) => text?.includes(mixed)), `섞인 값 ${mixed}`).toEqual([]);
});

// 계산 검증 on 1bd3804a: '다시 불러오기' (no edits after it) showed the pinned value from the old data for ~60 ms. Here the
// newer data's answers are 100 higher after the edits only (before unchanged), so the fresh line with no edits is
// ▼ −110.00 and the stale old-data one ▼ −10.00; every frame after the press is read, and the stale one never shows.
test("320: 고정 → 새로 갱신 → 다시 불러오기(바꾼 것 없음)에서 예전 정보의 고정 값이 한 장면도 안 나온다 @regression", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await gotoReady(page, `/tools/combat-power?character=${encodeURIComponent("전투력계산")}`);
  const band = page.getByRole("region", { name: /^(예상 )?전투력$/ });
  await chooseOption(page, page.getByRole("combobox", { name: "투구 품질" }), "100");
  await expect(band).toContainText("지금 캐릭터보다 ▲ +10.00");
  await band.getByRole("button", { name: "이 상태 고정" }).click();
  const pinLine = band.locator("p").filter({ hasText: "고정한 상태보다" });
  await expect(pinLine).toHaveText("고정한 상태보다 0.00");

  const NEWER = new Date(Date.now() + 60_000).toISOString();
  await page.route("**/api/combat-power/simulate", async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    const answer = (json.envelope ?? json).data;
    if (answer) {
      answer.fetchedAt = NEWER;
      if (answer.after != null) answer.after += 100;
    }
    await route.fulfill({ response, json });
  });
  await page.route(
    (url) => url.pathname === "/api/characters" && url.searchParams.get("characterName") === "전투력계산",
    async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      const character = (json.envelope ?? json).data;
      if (character) character.fetchedAt = NEWER;
      await route.fulfill({ response, json });
    },
  );
  await chooseOption(page, page.getByRole("combobox", { name: "무기 품질" }), "100");
  await expect(page.getByText("캐릭터 정보가 새로 갱신됐어요.")).toBeVisible();

  // Every frame from the press on.
  await page.evaluate(() => {
    const seen = (window.__pinSeen = []);
    const line = () => [...document.querySelectorAll("section p")].find((p) => p.textContent.startsWith("고정한 상태보다"));
    const tick = () => {
      seen.push(line()?.textContent ?? "");
      if (seen.length < 600) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.getByRole("button", { name: "다시 불러오기" }).click();
  await expect(pinLine).toHaveText("고정한 상태보다 ▼ −110.00");
  await page.waitForTimeout(300);
  const seen = await page.evaluate(() => window.__pinSeen);
  expect(seen.filter((text) => text.includes("−10.00")), "예전 정보의 고정 값").toEqual([]);
});

// QA v0.3.19 C-5 P3-2: a change the api does not calculate (here the arm guard of '완갑읽지못함', '계산하지 않음') is in
// the pinned edits and in the edits now, so both answers leave out the very same change and the gap of their afters is
// like for like: a number, not '—'. The pinned answer is the character as it is plus nothing calculated, so the gap
// equals the '지금 캐릭터보다' number. Asking that change at another value leaves out a different change: '—' again.
test("1280: 계산하지 않는 같은 변경이 고정 상태와 지금 둘 다에 있으면 고정한 상태보다는 값, 그 변경이 다르면 '—' @regression", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await gotoReady(page, `/tools/combat-power?character=${encodeURIComponent("완갑읽지못함")}`);
  const band = page.getByRole("region", { name: /^(예상 )?전투력$/ });
  await chooseOption(page, page.getByRole("combobox", { name: "팔 보호구 단계" }), "15");
  await expect(band).toContainText("계산하지 않음 1개");
  await band.getByRole("button", { name: "이 상태 고정" }).click();
  const pinLine = band.locator("p").filter({ hasText: "고정한 상태보다" });
  await expect(pinLine).toHaveText("고정한 상태보다 0.00");

  await chooseOption(page, page.getByRole("combobox", { name: "투구 품질" }), "100");
  await expect(band).toContainText("바꾼 2개 중 계산된 항목만 반영했어요 · 계산하지 않음 1개.");
  const nowLine = band.locator("p").filter({ hasText: "지금 캐릭터보다" });
  await expect(nowLine).toHaveText(/^지금 캐릭터보다 ▲ \+\d/);
  const gain = (await nowLine.textContent()).match(/\+([\d,]+\.\d{2})/)[1];
  await expect(pinLine).toHaveText(`고정한 상태보다 ▲ +${gain}`);

  // The arm guard at another value: the left-out change differs from the pinned one, so no like-for-like gap.
  // Its answer in hand first, so the '—' below is that answer's, not a wait.
  const answered = page.waitForResponse((r) => r.url().includes("/api/combat-power/simulate") && r.ok());
  await chooseOption(page, page.getByRole("combobox", { name: "팔 보호구 단계" }), "16");
  await answered;
  await expect(nowLine).toContainText(`지금 캐릭터보다 ▲ +${gain}`);
  await expect(pinLine).toHaveText("고정한 상태보다 —");
});
