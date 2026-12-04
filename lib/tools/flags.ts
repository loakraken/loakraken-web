// Runtime tool flags (PM 총괄 2026-10-09 23:24). Read per request from
// server-only env: the image is built once and promoted from staging to
// production, so a build-time value could not tell the two apart.
import { isIndexable, PRODUCTION_URL, siteUrl } from "@/lib/site";
import { SIM_REMOVABLE } from "../combat-power/removed-kinds";
import { parseWebRemovedKinds, unknownWebRemovedKinds, WEB_REMOVABLE } from "../removed-kinds";
import { PAUSABLE_KEYS, parsePausedTools, unknownPausedTools, type PausableTool } from "../paused-tools";

type Env = Record<string, string | undefined>;

/**
 * 2부 (official notice 13608): live pages the update takes the base of — 재련 기대 비용 (slot refining replaces it) and
 * 장신구 시세 (built on 연마, which goes). On unless the switch is exactly `off` (case and spaces as the other switches),
 * on every host; `off` shows the page's title and one line saying why instead (PausedPage), not indexed. Turned off
 * on 2부 day with the api's change (PM 총괄 12-01).
 */
export function isRefiningToolEnabled(env: Env = process.env) {
  return env.REFINING_TOOL?.trim().toLowerCase() !== "off";
}

export function isAccessoryBoardEnabled(env: Env = process.env) {
  return env.ACCESSORY_BOARD?.trim().toLowerCase() !== "off";
}

/**
 * 보석 시세 (/market/gems), the same 2부 pattern: on 2부 day the api stops auction calls (#1311, MARKET_AUCTION_ENABLED
 * false), so the board would be all pending; `GEM_BOARD=off` shows the title and the one line instead, not indexed,
 * and its web routes answer 404 without asking the api (PM 총괄 12-04).
 */
export function isGemBoardEnabled(env: Env = process.env) {
  return env.GEM_BOARD?.trim().toLowerCase() !== "off";
}

/**
 * T4 악세 경매 검색기 (N13, backend #431). The backend route exists only with
 * loakraken.features.auction-search on, so the screen stays hidden on
 * production until both are opened. `ACCESSORY_SEARCH_TOOL=on|off` overrides,
 * otherwise hidden only on the production host.
 */
export function isAccessorySearchEnabled(env: Env = process.env) {
  const flag = env.ACCESSORY_SEARCH_TOOL?.trim().toLowerCase();
  if (flag === "on") return true;
  if (flag === "off") return false;
  return !isProductionHost(env.SITE_URL);
}

/**
 * 지옥 · 나락 보상 (빈틈 #3) stays hidden on production until 계산 검증 passes the
 * values (PM 총괄 11-09). `HELL_REWARD_TOOL=on|off` overrides, otherwise hidden
 * only on the production host.
 */
export function isHellRewardEnabled(env: Env = process.env) {
  const flag = env.HELL_REWARD_TOOL?.trim().toLowerCase();
  if (flag === "on") return true;
  if (flag === "off") return false;
  return !isProductionHost(env.SITE_URL);
}

/**
 * T4 팔찌 효과 시뮬레이터 (PM 총괄 11-30). Fail-closed, the rule for new calc screens (PM 총괄 11-30): shown only
 * when `BRACELET_SIM` is exactly `on` (case and spaces as the other switches), on every host. Unset or any other
 * value hides it, staging included; e2e and staging set it explicitly.
 */
export function isBraceletSimEnabled(env: Env = process.env) {
  return env.BRACELET_SIM?.trim().toLowerCase() === "on";
}

/**
 * 2부 day (api loakraken/loakraken#1325, PM 총괄 12-04): the api starts a new data era, so the rankings and stats fill
 * up again as characters are seen. While `ERA_FILLING_NOTICE` is exactly `on` (case and spaces as the other switches,
 * every host) /rankings and /stats say so in one line. Fail-closed: unset or any other value shows nothing.
 * 배포·운영 turns it on in the 2부-day step and off about a week later.
 */
export function isEraFillingNoticeEnabled(env: Env = process.env) {
  return env.ERA_FILLING_NOTICE?.trim().toLowerCase() === "on";
}

/**
 * The crit-speed tool (치적·뭉가·음돌). Open on production since v0.3.16 (계산 검증 M40 PASS on api #1077, the
 * deploy sheet sets CRIT_SPEED_TOOL=on with the api's CRIT_SPEED_ENABLED). `CRIT_SPEED_TOOL=on|off` overrides;
 * otherwise it is hidden only where SITE_URL names the production host, so local, e2e and staging keep it.
 */
export function isCritSpeedEnabled(env: Env = process.env) {
  const flag = env.CRIT_SPEED_TOOL?.trim().toLowerCase();
  if (flag === "on") return true;
  if (flag === "off") return false;
  return !isProductionHost(env.SITE_URL);
}

/**
 * 스킬별 치명타 적중률 in the crit-speed tool. The api already sends the rows, but M40 passed the tool without them
 * ('per-skill rows are still outside this bar'), and 계산 검증 holds them until 백엔드's fix (11-30), so this switch fails
 * closed: shown only where `CRIT_SPEED_SKILLS=on` exactly, on every host (staging too), and only where the tool
 * itself is (PM-프론트, codex P2 on #2077). The e2e server sets it on.
 */
export function isCritSkillsEnabled(env: Env = process.env) {
  if (!isCritSpeedEnabled(env)) return false;
  return env.CRIT_SPEED_SKILLS?.trim().toLowerCase() === "on";
}

/**
 * The combat-power simulator (backend #240) stays hidden on production until
 * its main items (gems, refine, engravings) are verified against the target
 * sites (PM 총괄 10-10). Same rule as crit-speed: `COMBAT_POWER_SIM=on|off`
 * overrides, otherwise hidden only on the production host.
 */
export function isCombatPowerEnabled(env: Env = process.env) {
  const flag = env.COMBAT_POWER_SIM?.trim().toLowerCase();
  if (flag === "on") return true;
  if (flag === "off") return false;
  return !isProductionHost(env.SITE_URL);
}

/**
 * The roster receipt stays hidden on production until its growth costs and
 * the refine gold are matched again (PM 총괄, v0.2.0). Same rule:
 * `RECEIPT_TOOL=on|off` overrides, otherwise hidden only on the production
 * host.
 */
export function isReceiptEnabled(env: Env = process.env) {
  const flag = env.RECEIPT_TOOL?.trim().toLowerCase();
  if (flag === "on") return true;
  if (flag === "off") return false;
  return !isProductionHost(env.SITE_URL);
}

/**
 * The character "세팅 점검" tab stays hidden on production while its rules
 * are still few (user 10-11, PM 총괄 14:56). Same rule: `SETTING_CHECK_TAB=on|off`
 * overrides, otherwise hidden only on the production host.
 */
export function isSettingCheckEnabled(env: Env = process.env) {
  const flag = env.SETTING_CHECK_TAB?.trim().toLowerCase();
  if (flag === "on") return true;
  if (flag === "off") return false;
  return !isProductionHost(env.SITE_URL);
}

/**
 * The character "스펙업" tab (backend #318, PM-프론트 16:37 ⑤) stays hidden on
 * production until the backend opens spec-up.enabled there too. Same rule:
 * `SPEC_UP_GUIDE=on|off` overrides, otherwise hidden only on the production
 * host. A backend that answers SPEC_UP_DISABLED also hides it (the tab says so).
 */
export function isSpecUpEnabled(env: Env = process.env) {
  const flag = env.SPEC_UP_GUIDE?.trim().toLowerCase();
  if (flag === "on") return true;
  if (flag === "off") return false;
  return !isProductionHost(env.SITE_URL);
}

/**
 * 스펙업 추천 순서 (api #794): the section under the spec-up list. The
 * backend route ships after this screen, so it stays hidden on production
 * until then. Same rule: `SPEC_UP_PATH=on|off` overrides, otherwise hidden
 * only on the production host (and with the guide itself).
 */
export function isSpecUpPathEnabled(env: Env = process.env) {
  if (!isSpecUpEnabled(env)) return false;
  const flag = env.SPEC_UP_PATH?.trim().toLowerCase();
  if (flag === "on") return true;
  if (flag === "off") return false;
  return !isProductionHost(env.SITE_URL);
}

/**
 * 깨달음 카르마 레벨 in the combat-power simulator (api #1004, web #1781): the field, the karmaLevel change it
 * sends, and spec-up steps that open with it. The api computes it only with spec-up.karma-cp.enabled
 * (SPEC_UP_KARMA_CP_ENABLED, off on production until 계산 검증 passes it) and otherwise answers 계산 준비 중,
 * so the field stays hidden on production until both are opened. Same rule: `KARMA_SIM=on|off` overrides,
 * otherwise hidden only on the production host (and with the simulator itself).
 */
export function isKarmaSimEnabled(env: Env = process.env) {
  if (!isCombatPowerEnabled(env)) return false;
  const flag = env.KARMA_SIM?.trim().toLowerCase();
  if (flag === "on") return true;
  if (flag === "off") return false;
  return !isProductionHost(env.SITE_URL);
}

/**
 * Armour combat power in the simulator (the api's armour CP gate, spec-up.armor-cp-gate.enabled): armour
 * 재련 and 상급 재련 open in the simulator, the spec-up '적용해 보기' and the path's simulator hand-off. The api
 * computes them only for a dealer whose item-built CP matches the official CP; others come back
 * ARMOR_CP_RESIDUAL_HIGH with the api's sentence. Turned on together with the api switch (the deploy sheet's
 * paired block). Same rule as KARMA_SIM: `ARMOR_CP_SIM=on|off` overrides, otherwise hidden only on the production
 * host (and with the simulator itself). Off, every screen, request body and the proxy guard are as before.
 */
export function isArmorCpSimEnabled(env: Env = process.env) {
  if (!isCombatPowerEnabled(env)) return false;
  const flag = env.ARMOR_CP_SIM?.trim().toLowerCase();
  if (flag === "on") return true;
  if (flag === "off") return false;
  return !isProductionHost(env.SITE_URL);
}

/**
 * 아크 그리드 젬 바꾸기 in the simulator (api #1079, ARK_GRID_GEM, web #1935): the gem editors, the swaps they send,
 * the 바꿔 본 젬 순위 and the proxy forwarding them. A production api without #1079 refuses the kind (400 for the
 * whole simulation), so it opens with that api release (the deploy sheet's paired block). Same rule as KARMA_SIM:
 * `ARK_GEM_SIM=on|off` overrides, otherwise hidden only on the production host (and with the simulator itself).
 * Off, every screen, request body and the proxy guard are as before.
 */
export function isArkGemSimEnabled(env: Env = process.env) {
  if (!isCombatPowerEnabled(env)) return false;
  const flag = env.ARK_GEM_SIM?.trim().toLowerCase();
  if (flag === "on") return true;
  if (flag === "off") return false;
  return !isProductionHost(env.SITE_URL);
}

/**
 * Official armory page details (tripod levels, skill code; backend flag off
 * by default). The web asks for them only where ARMORY_PAGE allows it:
 * `ARMORY_PAGE=on|off` overrides, otherwise never on the production host, so
 * production sends no request while the backend keeps it off (PM #507 P2).
 */
export function isArmoryPageEnabled(env: Env = process.env) {
  const flag = env.ARMORY_PAGE?.trim().toLowerCase();
  if (flag === "on") return true;
  if (flag === "off") return false;
  return !isProductionHost(env.SITE_URL);
}

/**
 * The roster ranking tab (backend #298, off on the backend until it ships).
 * Same rule: `ROSTER_RANKING=on|off` overrides, otherwise hidden only on the
 * production host.
 */
export function isRosterRankingEnabled(env: Env = process.env) {
  const flag = env.ROSTER_RANKING?.trim().toLowerCase();
  if (flag === "on") return true;
  if (flag === "off") return false;
  return !isProductionHost(env.SITE_URL);
}

/**
 * The collectible ranking tab (backend #295/#304, checklist K33; off on the
 * backend until it ships). Same rule: `COLLECTIBLE_RANKING=on|off` overrides,
 * otherwise hidden only on the production host.
 */
export function isCollectibleRankingEnabled(env: Env = process.env) {
  const flag = env.COLLECTIBLE_RANKING?.trim().toLowerCase();
  if (flag === "on") return true;
  if (flag === "off") return false;
  return !isProductionHost(env.SITE_URL);
}

/**
 * The bracelet and gem efficiency ranking tabs (api #444, checklist L38·L39).
 * Same rule: `EFFICIENCY_RANKING=on|off` overrides, otherwise hidden only on
 * the production host until its backend ships there.
 */
export function isEfficiencyRankingEnabled(env: Env = process.env) {
  const flag = env.EFFICIENCY_RANKING?.trim().toLowerCase();
  if (flag === "on") return true;
  if (flag === "off") return false;
  return !isProductionHost(env.SITE_URL);
}

/**
 * The guild ranking tab on /rankings only (api #302, checklist L36·K28; the
 * backend's ranking.guilds.list.enabled since api #582). Same rule:
 * `GUILD_RANKING=on|off` overrides, otherwise hidden only on the production host.
 */
export function isGuildRankingEnabled(env: Env = process.env) {
  const flag = env.GUILD_RANKING?.trim().toLowerCase();
  if (flag === "on") return true;
  if (flag === "off") return false;
  return !isProductionHost(env.SITE_URL);
}

/**
 * The character screen's guild tab and its /api/guilds/{server}/{guild} proxy
 * (api #582: the backend's ranking.guilds.enabled, apart from the ranking
 * list). Same rule: `GUILD_TAB=on|off` overrides, otherwise hidden only on the
 * production host.
 */
export function isGuildTabEnabled(env: Env = process.env) {
  const flag = env.GUILD_TAB?.trim().toLowerCase();
  if (flag === "on") return true;
  if (flag === "off") return false;
  return !isProductionHost(env.SITE_URL);
}

/**
 * Popular guilds (api #467, checklist M21): the card on the home page and
 * under the guild ranking. It follows this switch alone, not the ranking's
 * (the backend serves it with ranking.guilds.enabled since api #582). Same
 * rule: `POPULAR_GUILDS=on|off` overrides, otherwise hidden only on the
 * production host.
 */
export function isPopularGuildsEnabled(env: Env = process.env) {
  const flag = env.POPULAR_GUILDS?.trim().toLowerCase();
  if (flag === "on") return true;
  if (flag === "off") return false;
  return !isProductionHost(env.SITE_URL);
}

/**
 * Title equip shares (api #314, checklist L13·K11·L44): the 통계 '칭호' tab and
 * the share beside each roster title. Off on the backend until it ships.
 * Same rule: `TITLE_STATS=on|off` overrides, otherwise hidden only on the
 * production host.
 */
export function isTitleStatsEnabled(env: Env = process.env) {
  const flag = env.TITLE_STATS?.trim().toLowerCase();
  if (flag === "on") return true;
  if (flag === "off") return false;
  return !isProductionHost(env.SITE_URL);
}

/**
 * 전체 인구 (api #788, stats B5): the 통계 '전체 인구' tab. The backend's weekly
 * snapshot switch is off until ops turns it on with this tab. Same rule:
 * `POPULATION_STATS=on|off` overrides, otherwise hidden only on the
 * production host.
 */
export function isPopulationStatsEnabled(env: Env = process.env) {
  const flag = env.POPULATION_STATS?.trim().toLowerCase();
  if (flag === "on") return true;
  if (flag === "off") return false;
  return !isProductionHost(env.SITE_URL);
}

/**
 * The character screen's 아크 그리드 효율 and 팔찌 효율 rows (backend #424·#350).
 * Not shown on production yet: their values are the combat-power share, and
 * the efficiency the user chose (10-15) comes with the score engine (PM 총괄
 * 10-17). Same rule: `CHARACTER_EFFICIENCY=on|off` overrides, otherwise hidden
 * only on the production host.
 */
export function isCharacterEfficiencyEnabled(env: Env = process.env) {
  const flag = env.CHARACTER_EFFICIENCY?.trim().toLowerCase();
  if (flag === "on") return true;
  if (flag === "off") return false;
  return !isProductionHost(env.SITE_URL);
}

/**
 * Character page indexing (api #177, API list #12; PM 총괄 10-13). Off unless
 * `CHARACTER_INDEXING=on` — every deployment, not only production — so
 * every character page stays noindex until it is turned on on purpose. Only
 * the production domain may be indexed (robots.txt says the same), so a
 * staging copy with the switch on still answers noindex (A6).
 */
export function isCharacterIndexingEnabled(env: Env = process.env) {
  return env.CHARACTER_INDEXING?.trim().toLowerCase() === "on" && isIndexable(siteUrl(env.SITE_URL ?? ""));
}

/**
 * 휘장 장착 통계 (api #697 · #1291, PM 총괄 12-02 Wave C #19): the 통계 '휘장' tab and its route. Fail-closed: shown
 * only where `EMBLEM_STATS` is exactly `on` (case and spaces as the other switches), on every host; unset or any other
 * value hides the tab and the route answers 404. The e2e server sets it on.
 */
export function isEmblemStatsEnabled(env: Env = process.env) {
  return env.EMBLEM_STATS?.trim().toLowerCase() === "on";
}

/**
 * 순위 기록 (api #1307, PM 총괄 12-03, v0.3.20): the character 통계 tab's daily rank charts and their route.
 * Fail-closed: only where `RANK_HISTORY` is exactly `on` (case and spaces as the other switches), on every host; unset
 * or any other value hides the section and the route answers 404 without asking the api. Turned on after the api
 * with #1307 is live. The e2e server sets it on.
 */
export function isRankHistoryEnabled(env: Env = process.env) {
  return env.RANK_HISTORY?.trim().toLowerCase() === "on";
}

/**
 * Price alerts by web push (api #482·#486·#491, checklist M33). Off unless
 * `PRICE_ALERTS=on` — every deployment — until the privacy policy covers it
 * and the backend side is on (PM 총괄 10-14). Off: no page, no routes, no
 * policy section.
 */
export function isPriceAlertsEnabled(env: Env = process.env) {
  return env.PRICE_ALERTS?.trim().toLowerCase() === "on";
}

/**
 * 상급 재련 +10 on the 재련 계산기 (X3 part 2, web #1951; api #1091 advanced-plans). Off unless `REFINING_ADVANCED=on`
 * — every deployment — paired with the api's own switch (refining.advanced.enabled, off until 백엔드's cache follow-up;
 * PM 총괄 11-22). Off: no 상급 card, no requests, no route.
 */
export function isRefiningAdvancedEnabled(env: Env = process.env) {
  return env.REFINING_ADVANCED?.trim().toLowerCase() === "on";
}

/**
 * 특수 재련 돌파석 가치 on the 재련 계산기 (M42, api #1099 special-stone-values). Off unless `SPECIAL_STONE=on` — every
 * deployment — paired with the api's own switch (refining.special-stone.enabled / REFINING_SPECIAL_STONE_ENABLED,
 * default off → 404; switch-on order api → web). Off: no section, no requests, no route.
 */
export function isSpecialStoneEnabled(env: Env = process.env) {
  return env.SPECIAL_STONE?.trim().toLowerCase() === "on";
}

/**
 * 젬 가공 순위 in the simulator (M49 phase 2, web #1969; api gem-ranking #1095). Off unless `GEM_RANKING=on` — every
 * deployment — paired with the api's own switch (combat-power-sim.gem-ranking.enabled; switch-on order api → web), and
 * only with the simulator itself. Off: no card, no requests, no route.
 */
export function isGemRankingEnabled(env: Env = process.env) {
  return isCombatPowerEnabled(env) && env.GEM_RANKING?.trim().toLowerCase() === "on";
}

/**
 * 아바타 등급 rows in the 스펙업 list (api #1313; the api sends them only with spec-up.avatar-grade.enabled and the
 * simulator's avatar switch, both off by default). Fail-closed: shown only where `SPEC_UP_AVATAR_GRADE` is exactly `on`
 * (case and spaces as the other switches), on every host; unset or any other value leaves those rows out of the list as
 * if the api had sent none. Switch-on order: api → 계산 검증 → web. The e2e server sets it on.
 */
export function isSpecUpAvatarGradeEnabled(env: Env = process.env) {
  return env.SPEC_UP_AVATAR_GRADE?.trim().toLowerCase() === "on";
}

/**
 * The three api pairs after 아바타 등급 in the 스펙업 list (PM 총괄 12-04), each its own fail-closed switch: on only where
 * the variable is exactly `on` (case and spaces as the other switches), on every host; unset or any other value reads
 * those rows as before the pair. Switch-on order: api → 계산 검증 → web. The e2e server sets all three on.
 * - `SPEC_UP_AVATAR_COST` (api #1315): avatar costs in words (최저가 구매 기준 · 확인 중 · 매물 없음), and '—' for a cost
 *   status this build does not know.
 * - `SPEC_UP_AVATAR_SCORE` (api #1319): the short line on an avatar row whose 크라켄 점수 was left empty for a mismatch.
 * - `SPEC_UP_SUPPORT_CORE_COST` (api #1321): a supporter core gem swap's lower score is not a '빌드가 바뀌어' drop.
 */
export function specUpParts(env: Env = process.env) {
  const on = (value: string | undefined) => value?.trim().toLowerCase() === "on";
  return {
    avatarCost: on(env.SPEC_UP_AVATAR_COST),
    avatarScore: on(env.SPEC_UP_AVATAR_SCORE),
    supportCoreCost: on(env.SPEC_UP_SUPPORT_CORE_COST),
  };
}

const PRODUCTION_HOST = new URL(PRODUCTION_URL).hostname;

function isProductionHost(value: string | undefined) {
  if (!value?.trim()) return false;
  try {
    const host = new URL(value.trim()).hostname.toLowerCase().replace(/\.$/, "");
    return host === PRODUCTION_HOST || host === `www.${PRODUCTION_HOST}`;
  } catch {
    return false;
  }
}

let warnedUnknownKinds = false;

/**
 * 2부 day on the web (WEB_REMOVED_KINDS, comma separated, exact upper-case names as the api's #1252): what the update
 * removes, each page hiding its part.
 * Accepted (lib/removed-kinds): EQUIPMENT_QUALITY, POLISH, ABILITY_STONE, KARMA_LEVEL, EQUIPMENT_ADVANCED_REFINE (the
 * api's names, #1252; EQUIPMENT_REFINE, ARM_GUARD, ENGRAVING_LEVEL, the 2부 extension's) and the web-only BRACELET_EFFECT, EVOLUTION, LEAP, CUBE, BLOODSTONE_SHOP, SKILL_RUNE. Empty or unset: nothing
 * changes. Unknown names are ignored, with one console warning per server process (as the api ignores and warns);
 * 깨달음 cannot be listed.
 */
export function webRemovedKinds(env: Env = process.env) {
  const unknown = unknownWebRemovedKinds(env.WEB_REMOVED_KINDS);
  if (unknown.length && !warnedUnknownKinds) {
    warnedUnknownKinds = true;
    console.warn(`WEB_REMOVED_KINDS: ignored unknown names ${unknown.join(", ")}; accepted: ${WEB_REMOVABLE.join(", ")}`);
  }
  return parseWebRemovedKinds(env.WEB_REMOVED_KINDS);
}

let warnedUnknownTools = false;

/**
 * 2부 day, per tool (WEB_PAUSED_TOOLS, comma separated keys, PM 총괄 12-04): the tools listed show PausedPage, are not
 * indexed, leave the sitemap and the site menu, and their own web routes answer 404 (lib/paused-tools). Accepted keys:
 * material-quote, more-reward, raid-rewards, homework, auction, abidos-craft, life-energy, contribution, shop-exchange,
 * loa-shop, card-collection. Empty or unset: nothing is paused. Unknown keys are ignored, with one console warning per
 * server process.
 */
export function pausedTools(env: Env = process.env) {
  const unknown = unknownPausedTools(env.WEB_PAUSED_TOOLS);
  if (unknown.length && !warnedUnknownTools) {
    warnedUnknownTools = true;
    console.warn(`WEB_PAUSED_TOOLS: ignored unknown keys ${unknown.join(", ")}; accepted: ${PAUSABLE_KEYS.join(", ")}`);
  }
  return parsePausedTools(env.WEB_PAUSED_TOOLS);
}

export const isToolPaused = (tool: PausableTool, env: Env = process.env) => pausedTools(env).includes(tool);

/** The simulator's part of WEB_REMOVED_KINDS (lib/combat-power/removed-kinds). */
export function simRemovedKinds(env: Env = process.env) {
  const listed = new Set<string>(webRemovedKinds(env));
  return SIM_REMOVABLE.filter((kind) => listed.has(kind));
}
