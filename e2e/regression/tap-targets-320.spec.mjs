// 회귀(QA 라이브 11-28 P3-1, A36): 휴대폰(320, 터치)에서 작은 누름 대상의 누름 영역이 44 × 44가 되지 않았다(크라켄 점수 ·
// 원정대 카드 · 통계의 도움말 28 × 28, 아크 패시브 활성 효과 아이콘 24 × 24, 랭킹 이름 링크 15px 높이, '이 순서를 시뮬레이터에서
// 열기' 14px 높이). 이제 각 대상 가운데의 44 × 44 어디를 눌러도 그 대상에 닿는다(이웃 줄이나 다른 대상에 가리지 않음).
import { test, expect, characterPath } from "../support/fixtures.mjs";

test.use({ hasTouch: true, isMobile: true, viewport: { width: 320, height: 800 } });

/** Every point of the 44 × 44 square round the control's centre (5 × 5) lands on the control itself. */
async function expectTap44(locator) {
  await locator.evaluate((el) => el.scrollIntoView({ block: "center", inline: "center" }));
  const misses = await locator.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const out = [];
    for (const dx of [-21, -10, 0, 10, 21])
      for (const dy of [-21, -10, 0, 10, 21]) {
        const hit = document.elementFromPoint(cx + dx, cy + dy);
        if (!hit || !(hit === el || el.contains(hit))) {
          const name = hit ? `${hit.tagName.toLowerCase()} '${(hit.getAttribute("aria-label") || hit.textContent || "").trim().slice(0, 16)}'` : "none";
          out.push(`(${dx},${dy}) → ${name}`);
        }
      }
    return { box: `${Math.round(r.width)}x${Math.round(r.height)}`, out };
  });
  expect(misses.out, `누름 영역 44 밖 (상자 ${misses.box})`).toEqual([]);
}

test("캐릭터: 크라켄 점수 · 원정대 카드 도움말 @regression", async ({ page }) => {
  await page.goto(characterPath("상세"));
  await page.waitForLoadState("networkidle");
  await expectTap44(page.getByRole("button", { name: "크라켄 점수 안내" }).first());
  await expectTap44(page.getByRole("button", { name: "원정대 카드 기록 도움말" }).first());
});

test("아크 패시브: 활성 효과 아이콘(24px, 휴대폰에서 44px 간격) @regression", async ({ page }) => {
  // Two 깨달음 nodes: two 24px icons in rows one under the other.
  await page.goto(characterPath("상세서포터", "arkpassive"));
  await page.waitForLoadState("networkidle");
  // Rows apart enough that one row's area never covers the next icon.
  const icons = page.getByRole("region", { name: "깨달음 활성 효과" }).getByRole("button", { name: / 상세 보기$/ });
  await expect(icons).toHaveCount(2);
  const count = await icons.count();
  for (let i = 0; i < count; i++) await expectTap44(icons.nth(i));
});

test("통계: 역할 · 기간 도움말 @regression", async ({ page }) => {
  await page.goto("/stats");
  await page.waitForLoadState("networkidle");
  await expectTap44(page.getByRole("button", { name: "역할 설명" }));
  await expectTap44(page.getByRole("button", { name: "기간 설명" }));
  // Inside a cell that ends its text in an ellipsis: the tap area still reaches past it.
  await expectTap44(page.getByRole("button", { name: "서포터 직업 딜러 설명" }));
});

test("랭킹: 이름 링크 @regression", async ({ page }) => {
  await page.goto("/rankings");
  await page.waitForLoadState("networkidle");
  // The table rows (the podium above names the top three too).
  const table = page.getByRole("region", { name: /랭킹 1쪽$/ });
  for (const name of ["랭커1", "랭커2", "랭커10"]) await expectTap44(table.getByRole("link", { name, exact: true }));
});

test("스펙업 순서: '이 순서를 시뮬레이터에서 열기' @regression", async ({ page }) => {
  await page.goto(characterPath("스펙순서카르마", "specup"));
  await expectTap44(page.getByRole("link", { name: "이 순서를 시뮬레이터에서 열기" }));
});

// #2018 (the small targets the 320-touch measure found past QA's list): one leg per control.
test("캐릭터: '자세히' 링크 둘 · '패시브 각인' · '갱신' · 도감/세트 펼침 줄 @regression", async ({ page }) => {
  await page.goto(characterPath("상세"));
  await page.waitForLoadState("networkidle");
  const more = page.getByRole("link", { name: "자세히", exact: true });
  await expect(more).toHaveCount(2);
  await expectTap44(more.nth(0));
  await expectTap44(more.nth(1));
  await expectTap44(page.getByRole("button", { name: "패시브 각인 상세 보기" }).first());
  await expectTap44(page.getByRole("button", { name: /갱신$/ }).first());
  await expectTap44(page.locator("summary", { hasText: "도감" }).first());
  await expectTap44(page.locator("summary", { hasText: "구성 가능한 세트" }).first());
});

test("스펙업 순서: 목표 단추 · '경로 찾기' · 시세를 몰라 뺀 항목 펼침 줄 @regression", async ({ page }) => {
  await page.goto(characterPath("스펙순서카르마", "specup"));
  await expect(page.getByRole("link", { name: "이 순서를 시뮬레이터에서 열기" })).toBeVisible();
  await expectTap44(page.getByRole("button", { name: "깨달음 카르마" }).first());
  await expectTap44(page.getByRole("button", { name: /경로 찾기$/ }));
  await expectTap44(page.locator("summary", { hasText: "시세를 몰라 순서에서 뺀 항목" }));
});

test("통계: 직업 이름 링크, 그 줄은 46px @regression", async ({ page }) => {
  await page.goto("/stats");
  await page.waitForLoadState("networkidle");
  const table = page.getByRole("table", { name: "직업별 인원과 전투력 분포" });
  for (const name of ["바드", "리퍼", "디스트로이어"]) {
    const link = table.getByRole("link", { name, exact: true });
    await expectTap44(link);
    expect(await link.evaluate((a) => Math.round(a.closest("tr").getBoundingClientRect().height)), `${name} 줄 높이`).toBe(46);
  }
  // Only rows with a link get the 46px row (PM-프론트 11-29): the '직업별 최고 전투력' table has class names but no links,
  // so its rows keep the cells' 9px padding and the inline class cell (a rule on every class row would pass the leg above).
  // It is on the 분포 tab.
  await page.goto("/stats?tab=distribution");
  const best = page.getByRole("table", { name: "직업별 최고 전투력" });
  await expect(best).toBeVisible();
  const plain = await best.locator("tbody tr").first().evaluate((tr) => {
    const th = tr.querySelector("th");
    const cs = getComputedStyle(th);
    return {
      link: tr.querySelector("a") !== null,
      padding: `${cs.paddingTop} ${cs.paddingBottom}`,
      classCell: getComputedStyle(th.firstElementChild).display,
      tall: Math.round(tr.getBoundingClientRect().height) === 46,
    };
  });
  expect(plain, "링크 없는 직업 줄은 그대로").toEqual({ link: false, padding: "9px 9px", classCell: "inline-flex", tall: false });
});

// PM-프론트 11-29 (codex P2 on #2025): a group head's target button has '자세히 · 다른 단계 N개' right under it. Their
// margins used to collapse, so the more button's centred 44px area covered about 13px of the target's lower part.
// The centre-square check above misses it (the more button sits at the cell's left, the target is the cell's width),
// so this leg samples the target's lower edge right above the more button, and the more button's own top.
test("스펙업 목록: 묶음 머리의 대상 단추와 '자세히 · 다른 단계'가 서로의 44를 덮지 않는다 @regression", async ({ page }) => {
  await page.goto(`${characterPath("방어구문닫힘", "specup")}&sort=DELTA`);
  const table = page.getByRole("table", { name: /스펙업 후보/ });
  // `has` is relative to the cell, so it takes a page-rooted locator (a table-rooted one never matches inside a cell).
  const cell = table.locator('[data-cell="target"]').filter({ has: page.getByRole("button", { name: /^자세히 · 다른 단계/ }) }).first();
  const more = cell.getByRole("button", { name: /^자세히 · 다른 단계/ });
  await expect(more).toBeVisible();
  const target = cell.getByRole("button").first();
  await expect(target).not.toHaveText(/^자세히 · 다른 단계/);
  await expectTap44(target);
  await expectTap44(more);
  await cell.evaluate((el) => el.scrollIntoView({ block: "center" }));
  const found = await cell.evaluate((th) => {
    const buttons = [...th.querySelectorAll("button")];
    const m = buttons.find((b) => /^자세히 · 다른 단계/.test(b.textContent.trim()));
    const t = buttons.find((b) => b !== m);
    const tr = t.getBoundingClientRect();
    const mr = m.getBoundingClientRect();
    const label = t.firstElementChild.getBoundingClientRect();
    const out = [];
    const name = (hit) => (hit ? `${hit.tagName.toLowerCase()} '${(hit.textContent || "").trim().slice(0, 12)}'` : "none");
    for (const x of [mr.left + 2, mr.left + mr.width / 2, mr.right - 2])
      for (const dy of [1, 6, 12]) {
        const up = document.elementFromPoint(x, tr.bottom - dy);
        if (!(up === t || t.contains(up))) out.push(`대상 아래 ${dy}px → ${name(up)}`);
        const down = document.elementFromPoint(x, mr.top + dy);
        if (!(down === m || m.contains(down))) out.push(`자세히 위 ${dy}px → ${name(down)}`);
      }
    return {
      out,
      target: Math.round(tr.height),
      more: Math.round(mr.height),
      offCentre: Math.abs(label.top + label.height / 2 - (tr.top + tr.height / 2)),
    };
  });
  expect(found.out, "서로 덮는 점").toEqual([]);
  expect(found.target, "대상 단추 높이").toBeGreaterThanOrEqual(44);
  expect(found.more, "'자세히' 높이").toBeGreaterThanOrEqual(44);
  expect(found.offCentre, "대상 이름은 단추 가운데").toBeLessThanOrEqual(1);
});