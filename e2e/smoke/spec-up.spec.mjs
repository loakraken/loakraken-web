// 스펙업 가이드 탭(백엔드 #318, PM-프론트 10-11 16:37 ⑤). 목 서버는 백엔드 표본을 그대로 준다:
// OK 3개(보석 8→9 62만G·8→10 262만G, 무기 품질 비용 미확인) + 계산 못 한 후보는 이유별 한 줄.
import { readFileSync } from "node:fs";
import { test, expect, expectNoHorizontalOverflow, specUpListPath } from "../support/fixtures.mjs";

/** The refine step of the saved api sample (breath NONE there). */
const REFINE = JSON.parse(
  readFileSync(new URL("../../tests/spec-up-fixtures/character-spec-up-detail-refine.json", import.meta.url), "utf8"),
).data.refine;

const NAME = "전투력계산";

// The 8→9레벨 gem row (two rows share the name "테스트 스킬 · 8레벨 겁화"; its
// place depends on the sort, 전투력 증가 first since 10-26).
// One row per target (#26): opens every group, so each stage has its own row
// again (head first, then its other stages, in the list's order).
async function expandAll(page) {
  const table = page.getByRole("table", { name: /스펙업 후보/ });
  await table.locator("tbody tr").first().waitFor();
  const more = table.getByRole("button", { name: /^자세히 · 다른 단계/ });
  for (let i = 0; i < 20 && (await more.count()) > 0; i += 1) await more.first().click();
  await expect(more).toHaveCount(0);
}

const nineRow = (table) =>
  table.locator("tbody tr").filter({ hasText: "9레벨" }).getByRole("button", { name: "테스트 스킬 · 8레벨 겁화" });

test.describe("스펙업 가이드 @smoke", () => {
  test("같은 스킬의 광휘 보석 두 줄은 광휘(겁화)·광휘(작열)로 읽혀 겹쳐 보이지 않고, 좁은 화면에서도 잘리지 않는다", async ({ page }) => {
    await page.goto(specUpListPath("스펙업광휘"));
    const table = page.getByRole("table", { name: /스펙업 후보/ });
    await expect(table.getByText("터닝 슬래쉬 · 6레벨 광휘(겁화)")).toBeVisible();
    await expect(table.getByText("터닝 슬래쉬 · 6레벨 광휘(작열)")).toBeVisible();
    await expect(table.getByText("터닝 슬래쉬 · 6레벨 광휘", { exact: true })).toHaveCount(0);
    for (const width of [320, 360, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await expectNoHorizontalOverflow(page);
      // The longer target wraps; it is never cut with an ellipsis (A37).
      const cut = await table.evaluate((el) =>
        [...el.querySelectorAll("th[data-cell='target'] span")]
          .filter((s) => getComputedStyle(s).display !== "inline" && s.scrollWidth > s.clientWidth + 1)
          .map((s) => s.textContent),
      );
      expect(cut, `${width}px`).toEqual([]);
    }
  });

  test("보석 비용은 시세 시각을 보이고, 마지막으로 알던 시세는 '이전 시세'로 지금 시세처럼 보이지 않는다", async ({ page }) => {
    await page.goto(specUpListPath("스펙업이전시세"));
    const table = page.getByRole("table", { name: /스펙업 후보/ });
    const costs = table.locator("td[data-cell='cost'] small");
    // A date shows when the time is not today (KST), e.g. just after midnight.
    await expandAll(page);
    await expect(costs.filter({ hasText: /^이전 시세 (\d\d\.\d\d )?\d\d:\d\d$/ })).toHaveCount(1);
    await expect(costs.filter({ hasText: /^(\d\d\.\d\d )?\d\d:\d\d 시세$/ })).toHaveCount(1);
    await expect(table.locator("td[data-cell='cost'][data-stale]")).toHaveCount(1);
    for (const width of [320, 360, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await expectNoHorizontalOverflow(page);
    }
  });

  // 사용자 결정(PM 총괄 10-26): 전투력 증가 is the first button and the first list.
  // 사용자 제보 #26: 같은 대상의 여러 단계(보석 한 칸의 9·10레벨)는 한 줄, 나머지 단계는 '자세히'.
  test("같은 대상의 여러 단계는 가장 앞 단계 한 줄로 묶이고, '자세히'로 나머지 단계를 펼치고 접는다", async ({ page }) => {
    await page.goto(specUpListPath(NAME));
    const table = page.getByRole("table", { name: /스펙업 후보, 전투력 증가 순/ });
    // Shown rows: a closed stage stays in the table, collapsed (keeps the columns).
    const rows = table.locator("tbody tr:not([data-collapsed])");
    // 품질 + 보석 0번 칸(10레벨이 앞, 9레벨은 그 아래에 접힘).
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(1)).toContainText("+48.07");
    await expect(table.getByText("+24.00")).toBeHidden();
    const more = rows.nth(1).getByRole("button", { name: "자세히 · 다른 단계 1개" });
    await expect(more).toHaveAttribute("aria-expanded", "false");
    await more.click();
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(2)).toHaveAttribute("data-sub", "true");
    await expect(rows.nth(2)).toContainText("+24.00");
    // The opened row has no rank of its own; the next target keeps its number.
    await expect(rows.nth(2).locator('[data-cell="rank"]')).toHaveText("같은 대상");
    const less = rows.nth(1).getByRole("button", { name: "다른 단계 접기" });
    await expect(less).toHaveAttribute("aria-expanded", "true");
    await less.click();
    await expect(rows).toHaveCount(2);
    await expectNoHorizontalOverflow(page);
  });

  // A37 (PM-프론트 #1167 at 320): '자세히' under the name, its 44px tap area
  // included, stays inside the name cell — closed and opened, on a phone.
  for (const width of [320, 360])
    test(`스펙업 표 칸 잘림 없음(자세히 포함) @${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(specUpListPath("전투력계산"));
      const table = page.getByRole("table", { name: /스펙업 후보, 전투력 증가 순/ });
      await expect(table.getByRole("button", { name: /^자세히 · 다른 단계/ }).first()).toBeVisible();
      const cut = () =>
        table.evaluate((el) =>
          [...el.querySelectorAll("tbody tr:not([data-collapsed]) > *")]
            .filter((cell) => cell.scrollWidth > cell.clientWidth + 1)
            .map((cell) => cell.textContent.trim().slice(0, 30)),
        );
      expect(await cut(), "닫힌 상태 잘린 칸").toEqual([]);
      await expandAll(page);
      expect(await cut(), "펼친 상태 잘린 칸").toEqual([]);
      await expectNoHorizontalOverflow(page);
    });

  test("처음 목록은 전투력 증가 순이고, 비용·근거·계산 못 한 후보를 나눠 보여 준다", async ({ page }) => {
    const sorts = [];
    page.on("request", (r) => r.url().includes("/api/characters/spec-up?") && sorts.push(new URL(r.url()).searchParams.get("sort")));
    await page.goto(specUpListPath(NAME));
    const group = page.getByRole("group", { name: "정렬" });
    // 추천 순서 is the first chip (layout A, 11-02); this address opens on 전투력 증가.
    await expect(group.getByRole("button").first()).toHaveText("추천 순서");
    await expect(group.getByRole("button").nth(1)).toHaveText("전투력 증가");
    await expect(group.getByRole("button", { name: "전투력 증가" })).toHaveAttribute("aria-pressed", "true");
    const tabs = page.getByRole("navigation", { name: "캐릭터 정보 탭" });
    await expect(tabs.getByRole("link", { name: "스펙업", exact: true })).toHaveAttribute("aria-current", "page");
    await expect(page.getByText("세팅 해설 기능은 준비 중이에요.")).toBeVisible();
    // The intro names the view the tab starts in (마케팅 11-01: it said 효율 order; 추천 순서 since 11-02).
    await expect(page.getByText(/처음에는 올리는 차례대로 고른 추천 순서를/)).toBeVisible();
    await expect(page.getByText(/골드 대비 효율이 높은 순서/)).toHaveCount(0);
    // Arm-guard (완갑) refining rows are listed now (api #725/#735): the v0.3.2 scope line is gone.
    await expect(page.getByText("완갑 재련은 아직 후보에 넣지 않았습니다.")).toHaveCount(0);
    const table = page.getByRole("table", { name: /스펙업 후보, 전투력 증가 순/ });
    const rows = table.locator("tbody tr");
    await expandAll(page);
    await expect(rows).toHaveCount(3);
    // 표본 Δ: 품질 90.33 > 보석 10레벨 48.07 > 9레벨 24
    await expect(rows.nth(0)).toContainText("+90.33");
    await expect(rows.nth(0)).toContainText("비용 미확인");
    await expect(rows.nth(1)).toContainText("+48.07");
    await expect(rows.nth(2)).toContainText("+24.00");
    await expect(page.getByText(/거래소 수수료 5%를 뺀 값/)).toBeVisible();
    // One request for the first list, asked as DELTA (not the api's own default).
    expect(sorts).toEqual(["DELTA"]);
    const folded = page.getByRole("region", { name: "아직 계산하지 않은 후보" });
    await expect(folded).toContainText("재련");
    await expect(folded).toContainText("이 항목의 전투력 계산식을 아직 확인하고 있어");
    await expectNoHorizontalOverflow(page);
  });

  // The chips are short on purpose (PM 총괄 11-08): the full "per how much gold" wording
  // made the bar three rows on a phone (+42px). Captions and sentences keep it in full.
  for (const width of [320, 360, 390])
    test(`${width}: 정렬 단추 줄은 두 줄을 넘지 않는다`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(specUpListPath(NAME));
      const buttons = page.getByRole("group", { name: "정렬" }).getByRole("button");
      await expect(buttons).toHaveText(["추천 순서", "전투력 증가", "전투력 / 1만G", "크라켄 / 10만G"]);
      // The short chips keep their visible name; the full wording is read as their description.
      await expect(buttons.nth(2)).toHaveAccessibleName("전투력 / 1만G");
      await expect(buttons.nth(2)).toHaveAccessibleDescription("1만 골드당 전투력 순");
      await expect(buttons.nth(3)).toHaveAccessibleDescription("10만 골드당 크라켄 점수 순");
      const rows = await buttons.evaluateAll((all) => new Set(all.map((el) => Math.round(el.getBoundingClientRect().top))).size);
      expect(rows, "정렬 단추 줄 수").toBeLessThanOrEqual(2);
      await expectNoHorizontalOverflow(page);
    });

  test("정렬을 바꾸면 전투력 효율 순으로 다시 받는다", async ({ page }) => {
    await page.goto(specUpListPath(NAME));
    await page.getByRole("button", { name: "전투력 / 1만G" }).click();
    await expect(page.getByRole("button", { name: "전투력 / 1만G" })).toHaveAttribute("aria-pressed", "true");
    const rows = page.getByRole("table", { name: /전투력 효율 \(1만G당\)/ }).locator("tbody tr");
    // The new list's groups (another stage heads each one) open on their own press.
    await expect(rows.first()).toBeVisible();
    await expandAll(page);
    await expect(rows.nth(0)).toContainText("62만G");
    await expect(rows.nth(0)).toContainText("+24.00");
    await expect(rows.nth(0)).toContainText("0.39");
    await expect(rows.nth(1)).toContainText("262만G");
    await expect(rows.nth(2)).toContainText("비용 미확인");
  });

  // PM-프론트 10-12 P1: every OK row, each kind — the simulator tab takes the
  // change, asks for a simulation, and 이전 takes it back.
  for (const [row, combo, value] of [
    [/테스트 스킬 · 8레벨 겁화 9레벨/, "테스트 보석 2 레벨", "9"],
    [/테스트 스킬 · 8레벨 겁화 10레벨/, "테스트 보석 2 레벨", "10"],
    [/테스트 무기 품질 100/, "무기 품질", "100"],
  ]) {
    test(`적용해 보기(${combo} → ${value})는 시뮬레이터 탭에서 계산하고, 이전으로 되돌린다`, async ({ page }) => {
      await page.goto(specUpListPath(NAME));
      await expandAll(page);
      let simulations = 0;
      page.on("request", (r) => {
        if (r.url().includes("/api/combat-power/simulate")) simulations++;
      });
      await page.getByRole("link", { name: new RegExp(row.source + ".*시뮬레이터에서 적용해 보기") }).click();
      const tabs = page.getByRole("navigation", { name: "캐릭터 정보 탭" });
      await expect(tabs.getByRole("link", { name: "시뮬레이터", exact: true })).toHaveAttribute("aria-current", "page");
      const box = page.getByRole("combobox", { name: combo });
      await expect(box).toHaveText(value);
      await expect(page.getByRole("region", { name: "예상 전투력" })).toBeVisible();
      await expect.poll(() => simulations).toBeGreaterThan(0);
      await page.getByRole("button", { name: "이전" }).click();
      await expect(box).not.toHaveText(value);
    });
  }

  test("기능이 꺼져 있으면 그렇게 알리고, 요청을 되풀이하지 않는다", async ({ page }) => {
    let requests = 0;
    page.on("request", (r) => {
      if (r.url().includes("/api/characters/spec-up")) requests++;
    });
    await page.goto(specUpListPath("스펙업꺼짐"));
    await expect(page.getByText("스펙업 가이드는 아직 열리지 않았어요")).toBeVisible();
    await page.waitForTimeout(1000);
    // 오류 응답에 다시 요청하는 고리가 없어야 한다. 운영 빌드는 1번, 개발 서버는
    // React StrictMode가 처음 한 번을 두 번 보낼 수 있다.
    expect(requests).toBeLessThanOrEqual(2);
  });

  // api #1146 SPEC_UP_LIST_BUSY (429, Retry-After 1): one more try after the wait, then the screen's own line — one
  // chain, never a loop.
  test("목록 계산이 몰리면(429) 잠시 뒤 한 번 더 묻고, 그 뒤 목록이 나온다", async ({ page }) => {
    const name = `스펙업몰림한번${Date.now() % 100000}`;
    const asked = [];
    page.on("request", (r) => {
      if (r.url().includes("/api/characters/spec-up?")) asked.push(Date.now());
    });
    await page.goto(specUpListPath(name));
    await expect(page.getByRole("table", { name: /스펙업 후보/ })).toBeVisible();
    expect(asked).toHaveLength(2);
    // The second came after the Retry-After (1 s), not at once.
    expect(asked[1] - asked[0]).toBeGreaterThanOrEqual(900);
    await expect(page.getByText("후보 계산이 몰려 있어요")).toHaveCount(0);
  });

  test("계속 몰리면 한 번 더 물은 뒤 멈추고, 몰렸다고 말한다", async ({ page }) => {
    const name = `스펙업몰림${Date.now() % 100000}`;
    let asked = 0;
    page.on("request", (r) => {
      if (r.url().includes("/api/characters/spec-up?")) asked++;
    });
    await page.goto(specUpListPath(name));
    const alert = page.getByRole("alert").filter({ hasText: "후보 계산이 몰려 있어요" });
    await expect(alert).toBeVisible();
    await expect(alert).toContainText("잠시 뒤 다시 불러와 주세요.");
    await expect(alert.getByRole("button", { name: /다시 불러오기/ })).toBeVisible();
    // No loop: the first request and its one retry, nothing more while the failure is shown.
    await page.waitForTimeout(3000);
    expect(asked).toBe(2);
  });

  // api #592(spec-up-goal-v2): 보석 단계 비용은 단계마다 따로 계산한 '지금부터 그 레벨까지',
  // 합계는 응답 그대로(웹에서 더하지 않음). 백엔드 CI의 실제 응답.
  // PM-프론트 판정 10-18: 비용 0(OK) 단계·줄은 '추가 비용 없음', 효율 칸은 '—'(읽기: 비용이 없어 계산하지 않아요).
  test("비용이 0인 단계와 후보는 '추가 비용 없음', 효율 칸은 '—'", async ({ page }) => {
    await page.goto(specUpListPath("스펙목표0골드"));
    const goal = page.getByRole("region", { name: "목표 전투력" });
    await goal.getByRole("textbox", { name: "목표 전투력" }).fill("12450");
    await goal.getByRole("button", { name: "경로 찾기" }).click();
    const steps = goal.getByRole("list", { name: "효율 순으로 고른 경로" }).getByRole("listitem");
    await expect(steps).toHaveCount(3);
    await expect(steps.nth(0)).toContainText("추가 비용 없음");
    await expect(steps.nth(0)).not.toContainText("0G");

    await page.goto(specUpListPath("스펙업0골드"));
    const table = page.getByRole("table", { name: /스펙업 후보/ });
    const free = table.locator("tbody tr").filter({ hasText: "무료 보석 칸" });
    await expect(free.locator('[data-cell="cost"]')).toHaveText("추가 비용 없음");
    await expect(free.locator('[data-cell="eff"]')).toContainText("—");
    await expect(free.locator('[data-cell="eff"]')).toContainText("비용이 없어 계산하지 않아요");
    // The API order: after the rows with a figure.
    await expect(table.locator("tbody tr").last()).toContainText("무료 보석 칸");
  });

  test("목표 경로 v2: 보석 단계는 '지금부터' 비용, 합계는 응답 그대로", async ({ page }) => {
    await page.goto(specUpListPath("스펙목표v2"));
    const goal = page.getByRole("region", { name: "목표 전투력" });
    await goal.getByRole("textbox", { name: "목표 전투력" }).fill("12450");
    await goal.getByRole("button", { name: "경로 찾기" }).click();
    const steps = goal.getByRole("list", { name: "효율 순으로 고른 경로" }).getByRole("listitem");
    await expect(steps).toHaveCount(3);
    await expect(steps.nth(0)).toContainText("지금부터 60만G");
    // 9→10: 지금(8레벨)에서 10레벨까지 260만G — 앞 단계 60만G와 더하지 않는다.
    await expect(steps.nth(1)).toContainText("지금부터 260만G");
    await expect(steps.nth(2)).toContainText("비용 미확인");
    await expect(goal).toContainText("기대 비용 미정(비용을 모르는 단계 1개)");
  });

  test("목표 전투력을 넣으면 백엔드가 고른 경로를 보여 준다 — 같은 칸 여러 단계, 비용 미정 단계 포함(L31, api #455)", async ({ page }) => {
    await page.goto(specUpListPath(NAME));
    const goal = page.getByRole("region", { name: "목표 전투력" });
    await expect(goal.getByText("지금 12,345.67")).toBeVisible();
    const input = goal.getByRole("textbox", { name: "목표 전투력" });
    const find = () => goal.getByRole("button", { name: "경로 찾기" }).click();
    // 목 서버: 표본 경로(보석 8→9→10, 무기 품질)를 목표에 닿는 단계까지 자른다.
    await input.fill("12,360");
    await find();
    await expect(goal).toContainText("1단계면 전투력 12,369.67(목표 12,360.00) · 기대 비용 62만G");
    await input.fill("12450");
    await find();
    await expect(goal).toContainText("3단계면 전투력 12,485.52(목표 12,450.00) · 기대 비용 미정(비용을 모르는 단계 1개)");
    const steps = goal.getByRole("list", { name: "효율 순으로 고른 경로" }).getByRole("listitem");
    await expect(steps).toHaveCount(3);
    await expect(steps.nth(1)).toContainText("9레벨 → 10레벨");
    await expect(steps.nth(2)).toContainText("비용 미확인");
    await input.fill("13000");
    await find();
    await expect(goal).toContainText("3단계까지 올려도 전투력 12,485.52, 목표까지 514.48 남아요");
    await expect(goal).toContainText("더 올릴 수 있는 후보가 없습니다.");
    await input.fill("12000");
    await find();
    await expect(goal).toContainText("이미 목표 전투력(12,000.00) 이상이에요.");
    await input.fill("30000");
    await expect(goal.getByText("목표는 지금 전투력의 2배까지 넣을 수 있어요.")).toBeVisible();
    await input.fill("abc");
    await expect(goal.getByText("숫자만 입력해 주세요(소수 둘째 자리까지).")).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });

  test("경로를 시뮬레이터에서 열면 받는 단계가 한꺼번에 들어간다(PM-프론트 20:28)", async ({ page }) => {
    // CI 11-30 (develop run 46371846653, #2057 run 46386873913; never locally in 40 runs): the 바꾼 것 region never
    // came, i.e. no simulation answer was drawn. On a miss the message says what the simulator showed and how each
    // options / simulate request ended, so the next hit names the cause (a hung or failed request, or no changes sent).
    const start = Date.now();
    const calls = [];
    const ms = () => `${Date.now() - start}ms`;
    const watched = (url) => /\/api\/combat-power\/(options|simulate)/.test(url);
    const short = (url) => url.replace(/^.*\/api\/combat-power\//, "").split("?")[0];
    page.on("request", (r) => watched(r.url()) && calls.push(`${short(r.url())} 보냄 ${ms()}`));
    page.on("response", (r) => watched(r.url()) && calls.push(`${short(r.url())} ${r.status()} ${ms()}`));
    page.on("requestfailed", (r) => watched(r.url()) && calls.push(`${short(r.url())} 실패(${r.failure()?.errorText}) ${ms()}`));
    await page.goto(specUpListPath(NAME));
    const goal = page.getByRole("region", { name: "목표 전투력" });
    await goal.getByRole("textbox", { name: "목표 전투력" }).fill("12450");
    await goal.getByRole("button", { name: "경로 찾기" }).click();
    await goal.getByRole("link", { name: "이 경로를 시뮬레이터에서 열기" }).click();
    await expect(page).toHaveURL(/tab=simulator/);
    const changes = page.getByRole("region", { name: "바꾼 것" });
    // 같은 보석 칸 8→9→10은 마지막 레벨 하나로, 무기 품질 90→100.
    try {
      await expect(changes).toContainText("8 → 10");
    } catch (error) {
      const panel = page.getByRole("region", { name: "전투력 시뮬레이터" });
      const shown = (await panel.count()) ? (await panel.innerText()).replace(/\s+/g, " ").slice(0, 300) : "패널 없음";
      throw new Error(`${error.message}\n시뮬레이터에 보인 것: ${shown}\n요청: ${calls.join(" | ") || "없음"} (${ms()})`);
    }
    await expect(changes).toContainText("90 → 100");
  });

  test("서포터는 서포터 점수 기준 목록(api #722), 점수가 없는 응답이면 '준비 중' 한 줄, 캐시에 없거나 꺼져 있으면 안내한다", async ({ page }) => {
    // Ranked by the supporter score per 100,000 gold; no combat-power column,
    // no simulator link and no combat-power goal path; one list request.
    const lists = [];
    page.on("request", (r) => r.url().includes("/api/characters/spec-up?") && lists.push(new URL(r.url()).searchParams.get("sort")));
    await page.goto(specUpListPath("상세서포터"));
    const table = page.getByRole("table", { name: "스펙업 후보, 서포터 점수 순" });
    await expect(table).toBeVisible();
    // Phones (≤700px) show one card per candidate without the header row.
    if ((page.viewportSize()?.width ?? 0) > 700) {
      await expect(table.getByRole("columnheader", { name: "서포터 점수" })).toBeVisible();
      await expect(table.getByRole("columnheader", { name: "10만G당 점수" })).toBeVisible();
    }
    await expect(table.getByRole("columnheader", { name: /전투력/, includeHidden: true })).toHaveCount(0);
    await expect(table.locator("tbody tr").first()).toContainText("+98.81");
    await expect(table.getByRole("link", { name: /시뮬레이터에서 적용해 보기/ })).toHaveCount(0);
    await expect(page.getByRole("group", { name: "정렬" }).getByRole("button")).toHaveText(["서포터 점수 기준"]);
    await expect(page.getByText("서포터는 전투력을 계산하지 않아 서포터 점수로만 보여 드려요.")).toBeVisible();
    await expect(page.getByRole("region", { name: "목표 전투력" })).toHaveCount(0);
    expect(lists).toEqual(["KRAKEN"]);

    // A backend from before #722 answers without a supporter score: the one line.
    await page.goto(specUpListPath("서포터옛응답"));
    await expect(page.getByText("서포터 스펙업은 준비 중이에요.")).toBeVisible();
    await expect(page.getByText("서포터 점수 계산이 들어오면 후보를 보여 드릴게요.")).toBeVisible();
    await expect(page.getByRole("table", { name: /스펙업 후보/ })).toHaveCount(0);

    await page.goto(specUpListPath("스펙업꺼짐"));
    let goal = page.getByRole("region", { name: "목표 전투력" });
    await goal.getByRole("textbox", { name: "목표 전투력" }).fill("12400");
    await goal.getByRole("button", { name: "경로 찾기" }).click();
    await expect(goal.getByRole("alert")).toContainText("스펙업 목표는 아직 열리지 않았어요.");

    // 캐시에 없는 캐릭터(404 CHARACTER_NOT_CACHED): 먼저 불러오라는 안내.
    await page.goto(specUpListPath(NAME));
    await page.route("**/api/characters/spec-up/goal**", (route) =>
      route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ ok: false, error: { code: "CHARACTER_NOT_CACHED", status: 404 } }) }),
    );
    goal = page.getByRole("region", { name: "목표 전투력" });
    await goal.getByRole("textbox", { name: "목표 전투력" }).fill("12400");
    await goal.getByRole("button", { name: "경로 찾기" }).click();
    // The page shows the character: its backend copy ran out, not "load it first" (user 11-08).
    await expect(goal.getByRole("alert")).toContainText("캐릭터 정보를 받은 지 오래되었어요. 위의 갱신 버튼으로 다시 받은 뒤 다시 찾아 주세요.");
  });

  // 사용자 결정 10-18(#887): 후보 이름을 누르면 줄 상세(시세·전후 능력치·전투력)를 연다.
  // 열 때만 요청하고, 1분 안에 다시 열면 요청하지 않는다. Esc로 닫으면 초점이 그 이름으로 돌아온다.
  test("후보 이름을 누르면 줄 상세가 열리고, 1분 안에 다시 열 때는 요청하지 않는다", async ({ page }) => {
    let calls = 0;
    page.on("request", (r) => r.url().includes("/api/characters/spec-up/candidates/") && calls++);
    await page.goto(specUpListPath(NAME));
    const table = page.getByRole("table", { name: /스펙업 후보/ });
    await expandAll(page);
    await expect(table.locator("tbody tr")).toHaveCount(3);
    expect(calls).toBe(0);
    const open = nineRow(table);
    // 마우스만 올려서는 열리지 않는다(표를 훑을 때 요청·카드가 생기지 않음).
    await open.hover();
    await page.waitForTimeout(400);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(calls).toBe(0);
    await open.click();
    const card = page.getByRole("dialog");
    // api #550 예시: 9레벨 구매 100만G − 8레벨 판매 기대 38만G = 비용 62만G(목록과 같음).
    await expect(card).toContainText("구매 · 9레벨 겁화의 보석");
    await expect(card).toContainText("100만G");
    await expect(card).toContainText("판매 기대 · 8레벨 겁화의 보석");
    await expect(card).toContainText("−38만G");
    await expect(card).toContainText("기대 비용62만G");
    await expect(card).toContainText("매물 5개");
    // 이미지가 없는 줄도 이름이 한 줄로 읽힌다(글자 단위로 세로로 깨지지 않음, A37).
    const buyLine = card.getByText("구매 · 9레벨 겁화의 보석");
    expect((await buyLine.boundingBox()).height).toBeLessThanOrEqual(48);
    await expect(card).toContainText("0.8% → 1%");
    await expect(card).toContainText("+24.00");
    expect(calls).toBe(1);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(open).toBeFocused();
    await open.click();
    await expect(page.getByRole("dialog")).toContainText("구매 · 9레벨 겁화의 보석");
    expect(calls).toBe(1);
  });

  // PM-프론트 #901 P2: 목록이 바뀌어 없는 후보면 안내하고, 목록을 스스로 다시 불러온다.
  test("목록이 바뀌어 없는 후보면 안내하고 목록을 다시 불러온다", async ({ page }) => {
    await page.route("**/api/characters/spec-up/candidates/**", (route) =>
      route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ ok: false, error: { code: "SPEC_UP_CANDIDATE_NOT_FOUND", status: 404 } }) }),
    );
    let lists = 0;
    page.on("request", (r) => /\/api\/characters\/spec-up\?/.test(r.url()) && lists++);
    await page.goto(specUpListPath(NAME));
    await expandAll(page);
    await expect(page.getByRole("table", { name: /스펙업 후보/ }).locator("tbody tr")).toHaveCount(3);
    const before = lists;
    await page.getByRole("table", { name: /스펙업 후보/ }).getByRole("button", { name: "+20 테스트 무기" }).click();
    await expect(page.getByRole("dialog")).toContainText("이 후보가 바뀌었어요. 목록을 새로 불러오고 있어요.");
    await expect.poll(() => lists).toBeGreaterThan(before);
  });

  // api #642: 재련 상세의 숨결은 NONE 또는 OPTIMAL(회차마다 기대 비용이 가장 적은 개수). 영어 값을 그대로 보이지 않는다.
  test("재련 상세의 숨결 OPTIMAL은 '숨결 회차마다 최적'으로 보인다", async ({ page }) => {
    await page.route("**/api/characters/spec-up/candidates/**", async (route) => {
      const res = await route.fetch();
      const body = await res.json();
      // The mock's details have no refine step: the saved api sample's, with api #642's value.
      body.envelope.data.refine = { ...REFINE, breath: "OPTIMAL" };
      await route.fulfill({ response: res, json: body });
    });
    await page.goto(specUpListPath(NAME));
    await page.getByRole("table", { name: /스펙업 후보/ }).getByRole("button", { name: "+20 테스트 무기" }).click();
    const card = page.getByRole("dialog");
    await expect(card).toContainText("숨결 회차마다 최적");
    await expect(card).not.toContainText("OPTIMAL");
  });

  // PM-프론트 #901 P1(A7): 휴대폰에서 줄을 누르면 상세가 다 온 뒤 최종 크기로 열린다 — 연 직후 1.5초 흔들림 0.
  test("좁은 화면: 줄을 눌러 상세를 열어도 창이 커지며 움직이지 않는다", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.route("**/api/characters/spec-up/candidates/**", async (route) => {
      await new Promise((r) => setTimeout(r, 400));
      await route.fallback();
    });
    await page.goto(specUpListPath(NAME));
    const table = page.getByRole("table", { name: /스펙업 후보/ });
    await expandAll(page);
    await expect(table.locator("tbody tr")).toHaveCount(3);
    await page.evaluate(() => {
      window.__shifts = [];
      new PerformanceObserver((list) => {
        // Every shift, with or without recent input: the press itself must not move the card.
        for (const e of list.getEntries()) window.__shifts.push(e.value);
      }).observe({ type: "layout-shift" });
    });
    await expandAll(page);
    await nineRow(table).click();
    await expect(page.getByRole("dialog")).toContainText("구매 · 9레벨 겁화의 보석");
    await page.waitForTimeout(1500);
    expect(await page.evaluate(() => window.__shifts)).toEqual([]);
  });

  // 크라켄 점수 정렬(#908, api #573): 점수 변화가 있는 후보를 응답 순서대로, 열 이름은 점수로 바뀐다.
  test("크라켄 점수 정렬: 점수 열로 바뀌고, 전투력을 못 구한 각인 줄도 점수로 순위에 들고, 작열 보석을 포함할 수 있다", async ({ page }) => {
    const asked = [];
    page.on("request", (r) => r.url().includes("/api/characters/spec-up?") && asked.push(new URL(r.url()).searchParams));
    await page.goto(specUpListPath(NAME));
    const table = page.getByRole("table", { name: /스펙업 후보/ });
    await expandAll(page);
    await expect(table.locator("tbody tr")).toHaveCount(3);
    const krakenSort = page.getByRole("button", { name: "크라켄 / 10만G" });
    await krakenSort.click();
    await expect(page.getByRole("table", { name: /크라켄 점수 \(10만G당\)/ })).toBeVisible();
    // The list area is drawn anew for another list; the press stays where it was,
    // and there is one table, named once for the new list.
    await expect(krakenSort).toBeFocused();
    await expect(page.getByRole("table", { name: /스펙업 후보/ })).toHaveCount(1);
    // Told in one sentence on the status line; the table is in no live region (#921).
    await expect(page.getByRole("status").filter({ hasText: "크라켄 점수 (10만G당)으로 정렬했어요" })).toBeVisible();
    await expect(page.locator('[aria-live] table, [role="status"] table')).toHaveCount(0);
    expect(asked.at(-1).get("sort")).toBe("KRAKEN");
    expect(asked.at(-1).get("includeCooldownGems")).toBe("false");
    const kraken = page.getByRole("table", { name: /크라켄 점수 \(10만G당\)/ });
    // 휴대폰 표는 카드라 머리줄이 숨는다: 머리가 바뀐 것만 본다(칸 이름표는 data-label).
    await expect(kraken.locator("thead th").filter({ hasText: /^크라켄 점수$/ })).toHaveCount(1);
    await expect(kraken.locator("thead th").filter({ hasText: /^10만G당 점수$/ })).toHaveCount(1);
    const first = kraken.locator("tbody tr").first();
    await expect(first).toContainText("+98.81");
    await expect(first).toContainText("88.22");
    // 전투력은 못 구했지만(UNSUPPORTED) 점수가 오르는 각인 줄도 순위에 있고 비용이 보인다.
    await expect(kraken.locator("tbody tr").filter({ hasText: "기습의 대가 각인" }).first()).toContainText("96만G");
    const cooldown = page.getByRole("button", { name: "작열 보석 포함" });
    await expect(cooldown).toHaveAttribute("aria-pressed", "false");
    await cooldown.click();
    await expect(cooldown).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => asked.at(-1).get("includeCooldownGems")).toBe("true");
  });

  test("크라켄 점수 정렬을 쓸 수 없으면 이유와 함께 효율 순으로 보인다", async ({ page }) => {
    await page.goto(specUpListPath("스펙업점수꺼짐"));
    await expandAll(page);
    await expect(page.getByRole("table", { name: /스펙업 후보/ }).locator("tbody tr")).toHaveCount(3);
    await page.getByRole("button", { name: "크라켄 / 10만G" }).click();
    // Short in the bar, the whole sentence for a screen reader (the same status).
    await expect(page.getByRole("status").getByText("점수 정렬 준비 중 · 효율 순", { exact: true })).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: "크라켄 점수 (10만G당) 정렬은 아직 준비 중이에요. 전투력 효율 (1만G당)으로 보여 드려요." })).toHaveCount(1);
    await expect(page.getByRole("table", { name: /전투력 효율 \(1만G당\)/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /작열 보석/ })).toBeHidden(); // visibility: hidden, room kept
  });

  test("점수를 모르는 이전 백엔드에는 크라켄 점수 정렬을 보내지 않는다", async ({ page }) => {
    const sorts = [];
    page.on("request", (r) => r.url().includes("/api/characters/spec-up?") && sorts.push(new URL(r.url()).searchParams.get("sort")));
    await page.goto(specUpListPath("스펙업옛응답"));
    await expandAll(page);
    await expect(page.getByRole("table", { name: /스펙업 후보/ }).locator("tbody tr")).toHaveCount(3);
    await page.getByRole("button", { name: "크라켄 / 10만G" }).click();
    await expect(page.getByRole("status").getByText("점수 정렬 준비 중 · 효율 순", { exact: true })).toBeVisible();
    expect(sorts).not.toContain("KRAKEN");
  });

  // api #573: 각인 줄 id에는 한글·공백이 있다(줄 상세는 %20으로 보냄).
  test("크라켄 점수 정렬의 각인 줄을 누르면 각인서 줄 상세가 열린다", async ({ page }) => {
    const ids = [];
    page.on("request", (r) => r.url().includes("/api/characters/spec-up/candidates/") && ids.push(r.url()));
    await page.goto(specUpListPath(NAME));
    await page.getByRole("button", { name: "크라켄 / 10만G" }).click();
    const kraken = page.getByRole("table", { name: /크라켄 점수 \(10만G당\)/ });
    await kraken.locator("tbody tr").filter({ hasText: "기습의 대가 각인" }).first().getByRole("button").first().click();
    await expect(page.getByRole("dialog")).toContainText("구매");
    expect(ids.at(-1)).toContain("%20");
    expect(ids.at(-1)).not.toContain("+");
    // api #588: the list left 작열 gems out, so the detail asks the same way.
    expect(new URL(ids.at(-1)).searchParams.get("includeCooldownGems")).toBe("false");
  });

  // api #592: 보석 비용 = 9레벨 구매 최저가 − 지금 8레벨 최저가, 판매 수수료는 따로.
  test("판매 수수료를 따로 주는 응답이면 판매 최저가로 빼고 수수료는 비용에 넣지 않았다고 알린다", async ({ page }) => {
    await page.goto(specUpListPath("스펙업수수료"));
    const table = page.getByRole("table", { name: /스펙업 후보/ });
    await expandAll(page);
    await nineRow(table).click();
    const card = page.getByRole("dialog");
    await expect(card).toContainText("구매 · 9레벨 겁화의 보석");
    await expect(card).toContainText("판매 최저가 · 8레벨 겁화의 보석");
    await expect(card).toContainText("−40만G");
    await expect(card).toContainText("기대 비용60만G");
    await expect(card).toContainText("팔 때 거래소 수수료 2만G는 기대 비용에 넣지 않았어요.");
    await expect(card).not.toContainText("판매 기대");
  });
});
