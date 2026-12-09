// web #2588 on real WebKit (Safari engine), iPhone size: a term tapped before the page wakes opens its explanation once
// the page woke, and it stays open (not pressed twice). The Chromium check is regression/early-tap-term.spec.mjs; here
// the tap is Safari's own (its pointerdown and click), the case phones hit. Only the opt-in 'webkit-phone' project runs
// this folder (E2E_WEBKIT=1, the CI job 'e2e webkit').
import { test, expect, characterPath } from "../support/fixtures.mjs";
import { attachedNotAwake, holdChunk } from "../support/hold-roster-chunk.mjs";

const tip = (page) => page.locator("[data-slot=tooltip-content]");
const term = (page) => page.getByRole("button", { name: /^보스 피해 환산/ }).first();
// The combat tab's own code (where the term is): the page cannot wake without it, and the term is in the server HTML.
const COMBAT_CODE = "줄마다 그 옵션 하나만의 효율";

test("깨어나기 전에 탭한 용어: 깨어난 뒤 설명이 한 번 열린다 @webkit", async ({ page }) => {
  const hold = await holdChunk(page, COMBAT_CODE);
  await page.goto(characterPath("상세"), { waitUntil: "commit" });
  await term(page).waitFor();
  await attachedNotAwake(page, hold);
  await term(page).tap();
  hold.release();
  await page.waitForFunction(() => window.__lkHydrated);
  await expect(tip(page)).toBeVisible();
  await page.waitForTimeout(300);
  await expect(tip(page)).toHaveAttribute("data-open", "");
  await expect(tip(page)).toBeVisible();
});
