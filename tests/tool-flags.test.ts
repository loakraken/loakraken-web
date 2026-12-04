import assert from "node:assert/strict";
import test from "node:test";
import { isCritSkillsEnabled, isCritSpeedEnabled, isHellRewardEnabled } from "../lib/tools/flags";

test("crit-speed is hidden only on an explicit production SITE_URL unless overridden", () => {
  assert.equal(isCritSpeedEnabled({}), true, "local and e2e (no SITE_URL)");
  assert.equal(isCritSpeedEnabled({ SITE_URL: "https://staging.loakraken.gg" }), true);
  assert.equal(isCritSpeedEnabled({ SITE_URL: "https://loakraken.gg" }), false);
  assert.equal(isCritSpeedEnabled({ SITE_URL: "https://loakraken.gg/" }), false);
  assert.equal(isCritSpeedEnabled({ SITE_URL: "https://www.loakraken.gg" }), false, "www host");
  assert.equal(isCritSpeedEnabled({ SITE_URL: "http://LOAKRAKEN.GG:8080/x" }), false, "any scheme/port/path on the host");
  assert.equal(isCritSpeedEnabled({ SITE_URL: "https://loakraken.gg.example.com" }), true);
  assert.equal(isCritSpeedEnabled({ SITE_URL: "not a url" }), true);
  assert.equal(isCritSpeedEnabled({ SITE_URL: "https://loakraken.gg", CRIT_SPEED_TOOL: " ON " }), true);
  assert.equal(isCritSpeedEnabled({ CRIT_SPEED_TOOL: "off" }), false);
  assert.equal(isCritSpeedEnabled({ SITE_URL: "https://loakraken.gg", CRIT_SPEED_TOOL: "yes" }), false, "unknown values keep the default");
});

// 스킬별 치명타 적중률: its own gate beside the tool's, failing closed (codex P2 on #2077): shown only with
// CRIT_SPEED_SKILLS=on exactly, on every host, and never without the tool.
test("crit-speed skill rows: hidden unless CRIT_SPEED_SKILLS=on, on every host; never without the tool", () => {
  const prod = { SITE_URL: "https://loakraken.gg", CRIT_SPEED_TOOL: "on" };
  assert.equal(isCritSkillsEnabled(prod), false, "the tool is open on production, the rows are not");
  assert.equal(isCritSkillsEnabled({ ...prod, CRIT_SPEED_SKILLS: "on" }), true);
  assert.equal(isCritSkillsEnabled({ ...prod, CRIT_SPEED_SKILLS: " ON " }), true, "case and spaces as the other switches");
  // Unset or anything but "on": hidden everywhere, staging and local too.
  for (const value of [undefined, "", "yes", "true", "1", "enabled", "off", "o n"])
    for (const site of [undefined, "https://staging.loakraken.gg", "https://loakraken.gg"])
      assert.equal(isCritSkillsEnabled({ SITE_URL: site, CRIT_SPEED_SKILLS: value }), false, `${site} ${String(value)}`);
  assert.equal(isCritSkillsEnabled({ CRIT_SPEED_SKILLS: "on" }), true, "local / e2e with it set");
  assert.equal(isCritSkillsEnabled({ CRIT_SPEED_TOOL: "off", CRIT_SPEED_SKILLS: "on" }), false, "never without the tool");
});

test("receipt: hidden only on production unless RECEIPT_TOOL says otherwise", async () => {
  const { isReceiptEnabled } = await import("../lib/tools/flags");
  assert.equal(isReceiptEnabled({}), true, "local and e2e (no SITE_URL)");
  assert.equal(isReceiptEnabled({ SITE_URL: "https://staging.loakraken.gg" }), true);
  assert.equal(isReceiptEnabled({ SITE_URL: "https://loakraken.gg" }), false);
  assert.equal(isReceiptEnabled({ SITE_URL: "https://www.loakraken.gg/" }), false);
  assert.equal(isReceiptEnabled({ SITE_URL: "https://loakraken.gg", RECEIPT_TOOL: "on" }), true);
  assert.equal(isReceiptEnabled({ RECEIPT_TOOL: " OFF " }), false);
});

test("세팅 점검 tab is hidden on production unless SETTING_CHECK_TAB says otherwise", async () => {
  const { isSettingCheckEnabled } = await import("../lib/tools/flags");
  assert.equal(isSettingCheckEnabled({}), true, "local and e2e (no SITE_URL)");
  assert.equal(isSettingCheckEnabled({ SITE_URL: "https://staging.loakraken.gg" }), true);
  assert.equal(isSettingCheckEnabled({ SITE_URL: "https://loakraken.gg" }), false);
  assert.equal(isSettingCheckEnabled({ SITE_URL: "https://www.loakraken.gg/" }), false);
  assert.equal(isSettingCheckEnabled({ SITE_URL: "https://loakraken.gg", SETTING_CHECK_TAB: "on" }), true);
  assert.equal(isSettingCheckEnabled({ SETTING_CHECK_TAB: " OFF " }), false);
});


test("아크 그리드·팔찌 효율 rows are hidden on production unless CHARACTER_EFFICIENCY says otherwise", async () => {
  const { isCharacterEfficiencyEnabled } = await import("../lib/tools/flags");
  assert.equal(isCharacterEfficiencyEnabled({}), true, "local and e2e (no SITE_URL)");
  assert.equal(isCharacterEfficiencyEnabled({ SITE_URL: "https://staging.loakraken.gg" }), true);
  assert.equal(isCharacterEfficiencyEnabled({ SITE_URL: "https://loakraken.gg" }), false);
  assert.equal(isCharacterEfficiencyEnabled({ SITE_URL: "https://www.loakraken.gg/" }), false);
  assert.equal(isCharacterEfficiencyEnabled({ SITE_URL: "https://loakraken.gg", CHARACTER_EFFICIENCY: "on" }), true);
  assert.equal(isCharacterEfficiencyEnabled({ CHARACTER_EFFICIENCY: " OFF " }), false);
  assert.equal(isCharacterEfficiencyEnabled({ SITE_URL: "https://loakraken.gg", CHARACTER_EFFICIENCY: "yes" }), false, "unknown values keep the default");
});

test("armory page details are never requested on production unless ARMORY_PAGE says so", async () => {
  const { isArmoryPageEnabled } = await import("../lib/tools/flags");
  assert.equal(isArmoryPageEnabled({}), true, "local and e2e (no SITE_URL)");
  assert.equal(isArmoryPageEnabled({ SITE_URL: "https://loakraken.gg" }), false);
  assert.equal(isArmoryPageEnabled({ SITE_URL: "https://loakraken.gg", ARMORY_PAGE: "on" }), true);
  assert.equal(isArmoryPageEnabled({ ARMORY_PAGE: "off" }), false);
});

test("roster ranking tab is hidden on production unless ROSTER_RANKING says otherwise", async () => {
  const { isRosterRankingEnabled } = await import("../lib/tools/flags");
  assert.equal(isRosterRankingEnabled({}), true, "local and e2e (no SITE_URL)");
  assert.equal(isRosterRankingEnabled({ SITE_URL: "https://loakraken.gg" }), false);
  assert.equal(isRosterRankingEnabled({ SITE_URL: "https://loakraken.gg", ROSTER_RANKING: "on" }), true);
  assert.equal(isRosterRankingEnabled({ ROSTER_RANKING: "off" }), false);
});

test("collectible ranking tab is hidden on production unless COLLECTIBLE_RANKING says otherwise", async () => {
  const { isCollectibleRankingEnabled } = await import("../lib/tools/flags");
  assert.equal(isCollectibleRankingEnabled({}), true, "local and e2e (no SITE_URL)");
  assert.equal(isCollectibleRankingEnabled({ SITE_URL: "https://loakraken.gg" }), false);
  assert.equal(isCollectibleRankingEnabled({ SITE_URL: "https://loakraken.gg", COLLECTIBLE_RANKING: "on" }), true);
  assert.equal(isCollectibleRankingEnabled({ COLLECTIBLE_RANKING: "off" }), false);
});

test("efficiency ranking tabs are hidden on production unless EFFICIENCY_RANKING says otherwise", async () => {
  const { isEfficiencyRankingEnabled } = await import("../lib/tools/flags");
  assert.equal(isEfficiencyRankingEnabled({}), true, "local and e2e (no SITE_URL)");
  assert.equal(isEfficiencyRankingEnabled({ SITE_URL: "https://loakraken.gg" }), false);
  assert.equal(isEfficiencyRankingEnabled({ SITE_URL: "https://loakraken.gg", EFFICIENCY_RANKING: "on" }), true);
  assert.equal(isEfficiencyRankingEnabled({ EFFICIENCY_RANKING: "off" }), false);
});

test("bracelet simulator: fail-closed, shown only when BRACELET_SIM is exactly on, on every host", async () => {
  const { isBraceletSimEnabled } = await import("../lib/tools/flags");
  const hosts = [undefined, "https://staging.loakraken.gg", "https://loakraken.gg", "https://www.loakraken.gg/"];
  for (const SITE_URL of hosts) {
    for (const BRACELET_SIM of [undefined, "", "off", "yes", "true", "1", "onn"])
      assert.equal(isBraceletSimEnabled({ SITE_URL, BRACELET_SIM }), false, `${SITE_URL} ${String(BRACELET_SIM)}`);
    assert.equal(isBraceletSimEnabled({ SITE_URL, BRACELET_SIM: "on" }), true, `${SITE_URL} on`);
    assert.equal(isBraceletSimEnabled({ SITE_URL, BRACELET_SIM: " ON " }), true, "case and spaces as the other switches");
  }
});

test("2부 filling notice: fail-closed, shown only when ERA_FILLING_NOTICE is exactly on, on every host", async () => {
  const { isEraFillingNoticeEnabled } = await import("../lib/tools/flags");
  const hosts = [undefined, "https://staging.loakraken.gg", "https://loakraken.gg", "https://www.loakraken.gg/"];
  for (const SITE_URL of hosts) {
    for (const ERA_FILLING_NOTICE of [undefined, "", "off", "yes", "true", "1", "onn"])
      assert.equal(isEraFillingNoticeEnabled({ SITE_URL, ERA_FILLING_NOTICE }), false, `${SITE_URL} ${String(ERA_FILLING_NOTICE)}`);
    assert.equal(isEraFillingNoticeEnabled({ SITE_URL, ERA_FILLING_NOTICE: "on" }), true, `${SITE_URL} on`);
    assert.equal(isEraFillingNoticeEnabled({ SITE_URL, ERA_FILLING_NOTICE: " ON " }), true, "case and spaces as the other switches");
  }
});

// 2부 (notice 13608, PM 총괄 12-01): live pages, so on unless the switch is exactly off, on every host.
test("2부 page switches: REFINING_TOOL, ACCESSORY_BOARD and GEM_BOARD are on unless exactly off, on every host", async () => {
  const { isRefiningToolEnabled, isAccessoryBoardEnabled, isGemBoardEnabled } = await import("../lib/tools/flags");
  const hosts = [undefined, "https://staging.loakraken.gg", "https://loakraken.gg", "https://www.loakraken.gg/"];
  for (const [name, isOn] of [["REFINING_TOOL", isRefiningToolEnabled], ["ACCESSORY_BOARD", isAccessoryBoardEnabled], ["GEM_BOARD", isGemBoardEnabled]] as const)
    for (const SITE_URL of hosts) {
      for (const value of [undefined, "", "on", "yes", "false", "0", "of"])
        assert.equal(isOn({ SITE_URL, [name]: value }), true, `${name} ${SITE_URL} ${String(value)}`);
      assert.equal(isOn({ SITE_URL, [name]: "off" }), false, `${name} ${SITE_URL} off`);
      assert.equal(isOn({ SITE_URL, [name]: " OFF " }), false, "case and spaces as the other switches");
    }
});

test("hell reward tool: hidden on production until opened, HELL_REWARD_TOOL overrides", () => {
  assert.equal(isHellRewardEnabled({}), true);
  assert.equal(isHellRewardEnabled({ SITE_URL: "https://loakraken.gg" }), false);
  assert.equal(isHellRewardEnabled({ SITE_URL: "https://www.loakraken.gg" }), false);
  assert.equal(isHellRewardEnabled({ SITE_URL: "https://loakraken.gg", HELL_REWARD_TOOL: "on" }), true);
  assert.equal(isHellRewardEnabled({ HELL_REWARD_TOOL: "off" }), false);
});