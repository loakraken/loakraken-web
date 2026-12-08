// 회귀(web #2354): 경매 입찰가 계산에 가격을 넣어도 화면이 흔들리지 않는다. 고치기 전에는 입력 칸 아래 안내 줄(40px)이
// 사라지며 결과가 위로 올라가고, 입찰가 표의 행이 45 → 80px로 커지고, 추천 카드의 줄이 내려가고, 넓은 화면에서는 숫자 칸
// 폭이 바뀌었다. 지금은 처음부터 그 자리를 잡아 둔다: 안내 줄은 숨겨도 자리를 지키고, 표 · 추천 카드는 8자리 결과
// 크기의 숨은 자리 잡이 위에 그린다(#2358, 전에는 7자리). 8자리 입찰가(아이템 가격 99,999,999)까지 같은 자리 안이다.
import { test, expect, gotoReady } from "../support/fixtures.mjs";
import { shiftsDuring, watchShifts } from "../support/shifts.mjs";

const PRICE = "아이템 가격 (거래소 최저가)";

// An 8-digit bid (item price 99,999,999 → about 83,600,000G) too (#2358): the held boxes are 8 digits wide.
for (const price of ["100000", "10000000", "99999999"])
  for (const width of [320, 360, 390, 1280])
    test(`경매 입찰가: 가격 ${price} 입력에 흔들림 0 @${width} @regression`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await watchShifts(page);
      await gotoReady(page, "/tools/auction");
      const pick = page.getByRole("region", { name: "이 값까지 입찰하세요" });
      // Before a price: no copy button yet (the held boxes are not read or reached).
      await expect(pick.getByRole("button", { name: /복사$/ })).toHaveCount(0);
      await expect(page.locator("main table tbody").getByRole("button", { name: /복사$/ })).toHaveCount(0);

      const rows = () => page.locator("main table tbody tr").evaluateAll((all) => all.map((r) => Math.round(r.getBoundingClientRect().height)));
      // The held boxes themselves, not only the shift log (a number that comes in as a new node is not in it):
      // every table cell keeps its x and width, and the card its place and size.
      const cells = () =>
        page.locator("main table tbody").evaluate((body) =>
          [...body.querySelectorAll("th, td")].map((cell) => {
            const r = cell.getBoundingClientRect();
            return `${Math.round(r.x)}+${Math.round(r.width)}`;
          }),
        );
      const card = () =>
        pick.evaluate((section) => {
          const r = section.getBoundingClientRect();
          return [r.x, r.y, r.width, r.height].map(Math.round);
        });
      const before = await rows();
      const cellsBefore = await cells();
      const cardBefore = await card();
      const shift = await shiftsDuring(page, async () => {
        await page.getByRole("textbox", { name: PRICE }).fill(price);
        await expect(page.locator("tbody tr[data-pick]")).toHaveCount(1);
      });
      if (process.env.SHOTS_DIR && (width === 320 || width === 1280))
        await page.locator("main").screenshot({ path: `${process.env.SHOTS_DIR}/auction-input-shift-${price}-${width}.png` });
      expect(shift.all, `흔들림 (${shift.moved})`).toBe(0);
      expect(await rows(), "표의 행 높이").toEqual(before);
      expect(await cells(), "표 칸의 x · 폭").toEqual(cellsBefore);
      expect(await card(), "추천 카드 자리 · 크기").toEqual(cardBefore);

      // One answer is read: the card's copy button and the six bid buttons, nothing from the held boxes.
      await expect(pick.getByRole("button", { name: /^추천 입찰 상한 [\d,]+G 복사$/ })).toHaveCount(1);
      await expect(page.locator("main table tbody").getByRole("button", { name: /입찰가 [\d,]+G 복사$/ })).toHaveCount(6);
      // The shown hint line (its held texts are hidden sizers with the same words).
      // Counted first: toBeHidden alone also passes when nothing matches (a changed text would pass unseen).
      const hint = page.locator("form p").filter({ hasText: "가격을 넣으면 인원에 맞는 입찰가를 계산해요." });
      await expect(hint).toHaveCount(1);
      await expect(hint).toBeHidden();
    });

// Typing again on a filled form changes the digit count (8 people: 선점 76,042G → 760,433G, or → 7,604,343G). The
// numbers are held at their right end, the buttons span the held column and each line of the card sits on its own
// 7-digit sizer, so nothing moves then either: when '직접 쓸 거라면 8,805,030G까지.' wraps to one more row on a
// phone, the line under it stays put. shift.all only sees the viewport, so the boxes are compared too.
const REFILLS = [
  { to: "1000000", label: "1,000,000으로", preempt: "760,433G", widths: [320, 360, 390, 1280] },
  { to: "9999999", label: "9,999,999로", preempt: "7,604,343G", widths: [320, 360] },
];
for (const { to, label, preempt, widths } of REFILLS)
  for (const width of widths)
  test(`경매 입찰가: 채운 가격을 100,000 → ${label} 바꿔도 흔들림 0 @${width} @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await gotoReady(page, "/tools/auction");
    const box = page.getByRole("textbox", { name: PRICE });
    const pick = page.getByRole("region", { name: "이 값까지 입찰하세요" });
    await box.fill("100000");
    await expect(page.locator("main table tbody").getByRole("button", { name: /선점 입찰가 76,042G 복사$/ })).toBeVisible();
    const cells = () =>
      page.locator("main table tbody").evaluate((body) =>
        [...body.querySelectorAll("th, td, button")].map((el) => {
          const r = el.getBoundingClientRect();
          return `${Math.round(r.x)}+${Math.round(r.width)}`;
        }),
      );
    const card = () =>
      pick.evaluate((section) => {
        const r = section.getBoundingClientRect();
        return [r.x, r.y, r.width, r.height].map(Math.round);
      });
    // The card's two shown lines (not the hidden sizers), each by its place and height.
    const lines = () =>
      pick.evaluate((section) =>
        [...section.querySelectorAll("p")]
          .filter((p) => p.checkVisibility({ visibilityProperty: true }) && /^(판매 손익 분기|남기고 싶다면 선점)/.test(p.textContent))
          .map((p) => {
            const r = p.getBoundingClientRect();
            return `${p.textContent.slice(0, 4)} y${Math.round(r.y)} h${Math.round(r.height)}`;
          }),
      );
    const before = await cells();
    const cardBefore = await card();
    const linesBefore = await lines();
    expect(linesBefore, "추천 카드 설명 두 줄").toHaveLength(2);
    const shift = await shiftsDuring(page, async () => {
      await box.fill(to);
      await expect(page.locator("main table tbody").getByRole("button", { name: `선점 입찰가 ${preempt} 복사` })).toBeVisible();
    });
    expect(shift.all, `흔들림 (${shift.moved})`).toBe(0);
    expect(await cells(), "표 칸 · 단추의 x · 폭").toEqual(before);
    expect(await card(), "추천 카드 자리 · 크기").toEqual(cardBefore);
    expect(await lines(), "추천 카드 설명 줄의 y · 높이").toEqual(linesBefore);
    // After the boxes are read: a screenshot scrolls a card that ends below the window into view (19px at 320 and
    // 360), which read as the card moving.
    if (process.env.SHOTS_DIR && to === "9999999")
      await pick.screenshot({ path: `${process.env.SHOTS_DIR}/auction-input-shift-refill-${to}-${width}.png` });
  });

// #2565: a price that is not a number (or out of range) shows its message under the price field. That message used to
// come in as a new line and push the 파티 인원 group down 31px (CLS 0.0163 at 390 when the value changes without a key,
// as a paste from the menu or a phone's word bar does). The message line now has its place from the start, as does the
// party field's own message, so neither the group nor the result column moves on any of these changes. The hint under the
// form ('가격을 넣으면 …' or '인원을 …명으로 고치면 …') holds both its texts too: where the two wrap to different line counts
// (a phone width), the party step switching them would move the result below. With this site's fonts they differ at 280–310
// (the price text on two lines, the party text on one), hence 300; from 320 up they match here, but faces differ by system.
const STEPS = [
  // 7 digits: the bids stay inside the held 7-digit number boxes (#2354); an 8-digit bid is wider (not this case).
  { what: "가격 9999999", box: PRICE, text: "9999999", message: null, result: true },
  { what: "가격 'abc'", box: PRICE, text: "abc", message: "숫자만 입력해 주세요." },
  { what: "가격 지움", box: PRICE, text: "", message: null },
  { what: "가격 'abc'(빈 칸에서)", box: PRICE, text: "abc", message: "숫자만 입력해 주세요." },
  { what: "가격 0", box: PRICE, text: "0", message: "1골드 이상 입력해 주세요." },
  // #2573: the price stops at 99,999,999, so a bid never reaches 9 digits (the held boxes are 8 digits wide).
  { what: "가격 100000000", box: PRICE, text: "100000000", message: "99,999,999골드 이하로 입력해 주세요." },
  { what: "가격 2000000000", box: PRICE, text: "2000000000", message: "99,999,999골드 이하로 입력해 주세요." },
  { what: "가격 87500", box: PRICE, text: "87500", message: null, result: true },
  { what: "인원 직접 입력 1", box: "직접 입력", text: "1", message: /명 사이로 입력해 주세요\.$/ },
  { what: "인원 직접 입력 지움", box: "직접 입력", text: "", message: null, result: true },
];
for (const width of [300, 320, 360, 390, 1280])
  test(`경매 입찰가: 잘못된 가격 · 인원의 안내가 나와도 파티 인원 · 결과 자리 그대로, 흔들림 0 @${width} @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await watchShifts(page);
    await gotoReady(page, "/tools/auction");
    const party = page.getByRole("group", { name: "파티 인원" });
    const output = page.getByRole("region", { name: "이 값까지 입찰하세요" });
    const place = async () => {
      const box = (locator) =>
        locator.evaluate((el) => {
          const r = el.getBoundingClientRect();
          return [r.x + scrollX, r.y + scrollY, r.width, r.height].map(Math.round).join(",");
        });
      return { party: await box(party), output: await box(output) };
    };
    const before = await place();
    for (const step of STEPS) {
      const field = page.getByRole("textbox", { name: step.box });
      const shift = await shiftsDuring(
        page,
        async () => {
          await field.fill(step.text);
          if (step.message) await expect(page.getByRole("alert").filter({ hasText: step.message })).toBeVisible();
          else await expect(field).not.toHaveAttribute("aria-invalid", "true");
          // A step that leads to a result is measured until that result is drawn (the chosen row of the bid table).
          if (step.result) await expect(page.locator("tbody tr[data-pick]")).toHaveCount(1);
        },
        700,
      );
      expect(shift.all, `${step.what}: 흔들림 (${shift.moved})`).toBe(0);
      expect(await place(), `${step.what}: 파티 인원 · 추천 카드 자리`).toEqual(before);
    }
  });

// CI #2362 (stats sweep, 360): a first HTML cut inside the table drew it wider than the finished table, and with CI's
// faces wider than its column, so the page's column grew 5px and the summary above moved when the rest came. Local
// faces stay under the column, so it is shown here with content wider than any face draws: whatever is in the table,
// the column, the table's section and the summary keep their place and width.
for (const width of [320, 360, 1280])
  test(`경매 입찰가: 표 안이 표 칸보다 넓어도 화면 열 · 요약이 그대로 @${width} @regression`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await gotoReady(page, "/tools/auction");
    const summary = page.getByRole("region", { name: "요약", exact: true });
    const bids = page.getByRole("region", { name: "입찰가", exact: true });
    await expect(summary).toHaveCount(1);
    await expect(bids).toHaveCount(1);
    const boxes = async () => {
      const box = async (locator) =>
        locator.evaluate((el) => {
          const r = el.getBoundingClientRect();
          return [r.x, r.y, r.width].map(Math.round).join(",");
        });
      return { summary: await box(summary), bids: await box(bids) };
    };
    const before = await boxes();
    await bids.locator("tbody td").first().evaluate((cell) => {
      const wide = document.createElement("span");
      wide.setAttribute("data-zz-wide", "");
      Object.assign(wide.style, { display: "inline-block", width: "600px" });
      cell.append(wide);
    });
    expect(await boxes(), "요약 · 입찰가 칸의 x · y · 폭").toEqual(before);
  });
