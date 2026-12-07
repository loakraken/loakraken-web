// Synthetic backend for e2e: combat-power (split from tests/mock-backend.mjs, web mock split 12-01).
import { readFileSync } from "node:fs";
import { armourQuality, counts, read, specUpDelta } from "./state.mjs";
import { ARMOR_CLOSED, ARMOR_GATE_NAMES, ARMOR_RESIDUAL_CODE, ARMOR_RESIDUAL_TEXT, ARM_GUARD_UNREAD, ARM_GUARD_UNREAD_TEXT, AVATAR_NAME, AVATAR_ONE_PIECE, AVATAR_ONE_PIECE_BASIS, AVATAR_PERCENT, AVATAR_ROWS, AVATAR_TARGET, ESTHER_WEAPON, GEM_SWAP, GUARDED, GUARD_CODE, GUARD_TEXT, KARMA_NAMES, MANY_GEMS, UPGRADE_WEAPON, WILL_SHORT_BASIS, armourGated, armourRefine, gemSwapDelta, withArkSimulator, withGemSwap, withKarma, withManyGems, withSimulatorGear, withUpgradeWeapon } from "./gear.mjs";
import { NEXT } from "./next.mjs";

// Combat-power simulator (backend #240). Stage A answers UNSUPPORTED for every
// item like the real contract; "전투력계산" gets synthetic OK numbers (not game
// formulas) so the computed path can be seen, "갱신됨" a 409.
// Targets read the way backend #240 names them (CombatPowerSimulationService.describe).
export const powerTarget = (data, change) => {
  const { loadout } = data;
  const item = loadout.equipment[change.index];
  switch (change.kind) {
    case "GEM_LEVEL_ALL": return ["보석 전체", null];
    // api #1169: the part's own name, from its % now (전체: the sum, as the api says it).
    case "AVATAR_GRADE": {
      if (change.part === "ALL") return [AVATAR_TARGET.ALL, "합계 2.5%"];
      const row = AVATAR_ROWS.find((r) => r.part === change.part);
      return [AVATAR_TARGET[change.part] ?? change.part, AVATAR_PERCENT[row?.grade] ?? "읽지 못함"];
    }
    case "GEM_LEVEL": {
      const gem = loadout.gems.items.find((g) => g.slot === change.slot);
      // A character without that gem (e.g. "상세" on the spec-up goal path) still answers.
      if (!gem) return [`보석 ${change.slot}번`, null];
      return [`보석 ${gem.slot}번(${gem.name})`, String(gem.level)];
    }
    case "EQUIPMENT_REFINE": return [item?.name ?? "장비", item?.detail ? String(item.detail.refineLevel) : null];
    case "EQUIPMENT_QUALITY": return [item?.name ?? "장비", item?.detail ? String(item.detail.quality) : null];
    case "EQUIPMENT_ADVANCED_REFINE": return [item?.name ?? "장비", item?.detail ? String(item.detail.advancedRefineLevel ?? "") : null];
    case "POLISH": {
      const line = item.detail.polishEffects[change.line];
      return [`${item.name} 연마 ${change.line + 1}`, `${line.name} ${line.value}`];
    }
    case "BRACELET_EFFECT": {
      const bracelet = loadout.equipment.find((e) => e.type === "팔찌");
      return [`팔찌 효과 ${change.line + 1}`, bracelet.detail.braceletEffects[change.line].text];
    }
    case "ENGRAVING_LEVEL": {
      const e = loadout.engravings.arkPassiveEffects.find((x) => x.name === change.name);
      return [e.name, String(e.level)];
    }
    case "STONE_ENGRAVING": {
      const s = loadout.equipment.flatMap((e) => e.detail?.stoneEngravings ?? []).find((x) => x.name === change.name);
      return [`스톤 ${s.name}`, String(s.level)];
    }
    case "ARK_PASSIVE_POINT": {
      // 깨달음 카르마 (api #1004): its own target, from the level in the point's description.
      if (change.karmaLevel != null) {
        const point = loadout.arkPassive.points.find((x) => x.name === "깨달음");
        return ["깨달음 카르마", point?.description?.match(/(\d+)레벨/)?.[1] ?? null];
      }
      const p = loadout.arkPassive.points.find((x) => x.name === change.tree);
      return [`아크 패시브 ${p.name}`, String(p.value)];
    }
    case "ARK_GRID_CORE": {
      const s = loadout.arkGrid.slots.find((x) => x.index === change.slotIndex);
      return [s.name, `${s.grade} ${s.point}P`];
    }
    // As the api names it (api #1079 gemText, counted from 1 since its P3 follow-up, 백엔드 11-22): '<core> 젬 <n>',
    // the gem worn as its type, point and options.
    case "ARK_GRID_GEM": {
      const s = loadout.arkGrid.slots.find((x) => x.index === change.slotIndex);
      const g = s?.gems.find((x) => x.index === change.index);
      return [`${s?.name ?? "코어"} 젬 ${change.index + 1}`, g ? `${g.name.replace(/^.*: /, "")} ${g.corePoint}P ${g.options.map((o) => `${o.name} ${o.level}`).join(" · ")}` : null];
    }
    case "ARM_GUARD": {
      const g = loadout.equipment.find((x) => x.type === "완갑");
      return [g?.name ?? "팔 보호구", g ? `+${g.detail.refineLevel} ${g.grade}` : null];
    }
    default: return [change.kind, null];
  }
};
export const powerTo = (change) =>
  // api #951: a line with no scoring option (NONE, no grade) reads in words, as the api says it.
  change.kind === "POLISH" ? (change.option === "NONE" ? "점수 옵션 없는 줄" : `${change.option} ${change.grade}`)
  : change.kind === "BRACELET_EFFECT" ? `${change.name} ${change.grade}`
  : change.kind === "ARK_GRID_CORE" ? `${change.grade} ${change.point}P`
  : change.kind === "ARK_GRID_GEM" ? `${change.gemType} ${change.point}P ${change.effects.map((e) => `${e.name} ${e.level}`).join(" · ")}`
  : change.kind === "ARM_GUARD" ? `+${change.level} ${change.grade}`
  // api #1169: "영웅 1%", "없음".
  : change.kind === "AVATAR_GRADE" ? (change.grade === "NONE" ? "없음" : `${{ LEGENDARY: "전설", HERO: "영웅" }[change.grade] ?? change.grade} ${AVATAR_PERCENT[change.grade] ?? ""}`.trim())
  : String(change.level ?? change.refine ?? change.quality ?? change.points ?? change.karmaLevel ?? "");
export const powerRead = (name) =>
  JSON.parse(readFileSync(new URL(`../combat-power-fixtures/${name}`, import.meta.url), "utf8"));

/** Segment 'combatPower' of the mock's handler (moved as is from tests/mock-backend.mjs). */
export async function combatPower({ req, url, send }) {
  if (url.pathname === "/api/v1/characters/combat-power/options")
    return send(powerRead("combat-power-options.json"));
  // 젬 가공 순위 (api gem-ranking #1095, web #1969): the api's CI sample (combat-power-fixtures/gem-ranking.json) for any
  // dealer. Prices the user types fill the cost the way the contract sums it (§1; gem price synthetic, per type and grade); with no
  // 페온 the cost waits (missingPrices GEM · PHEON as the sample). A 초기화권 price adds reset rows (synthetic: P × 1.1).
  // '젬순위바쁨' answers 429 (seats full, Retry-After 2), a supporter UNSUPPORTED.
  if (url.pathname === "/api/v1/characters/combat-power/gem-ranking" && req.method === "POST") {
    counts.gemRanking = (counts.gemRanking || 0) + 1;
    let body = "";
    for await (const chunk of req) body += chunk;
    const request = JSON.parse(body);
    if (request.characterName === "젬순위바쁨")
      return send({ code: "GEM_RANKING_BUSY", message: "젬 교체 순위 계산이 몰리고 있습니다." }, 429, { "Retry-After": "2" });
    const sample = JSON.parse(readFileSync(new URL("../combat-power-fixtures/gem-ranking.json", import.meta.url), "utf8"));
    const data = { ...sample.data, characterName: request.characterName, fetchedAt: new Date().toISOString() };
    if (request.characterName === GUARDED)
      return send({ ...sample, data: { ...data, status: "UNSUPPORTED", reasonCode: GUARD_CODE, basis: GUARD_TEXT, totalRows: 0, rows: [] } });
    if (request.characterName === "상세서포터")
      return send({ ...sample, data: { ...data, status: "UNSUPPORTED", reasonCode: "SUPPORTER_MODEL_PENDING", basis: "서포터의 젬 가공 순위는 아직 계산하지 않습니다.", totalRows: 0, rows: [] } });
    const pheon = request.prices?.pheonGold;
    const ticket = request.prices?.resetTicketGold;
    // The gem's own price per type and grade, as the api reads the market's ark-grid scan (one gem, cheapest buy-now):
    // synthetic, distinct per type and grade so a mixed-up lookup moves costs and the order (12-01 (C); was 30,000 G
    // for every gem). Not market values.
    const GEM_PRICE = {
      HERO: { 안정: 14977, 견고: 12503, 불변: 19861, 침식: 33409, 왜곡: 27751, 붕괴: 16903 },
      RARE: { 안정: 1433, 견고: 1291, 불변: 1877, 침식: 2111, 왜곡: 1987, 붕괴: 1553 },
    };
    let rows = sample.data.rows;
    if (ticket != null)
      rows = [
        ...rows,
        ...rows.slice(0, 4).map((row) => ({ ...row, reset: true, successProbability: row.successProbability * 1.1, expectedGems: Math.round((row.expectedGems / 1.1) * 100) / 100 })),
      ];
    rows = rows.map((row) => {
      if (pheon == null) return { ...row, expectedCost: null, goldPerPercent: null, missingPrices: ["PHEON"] };
      // A grade or type the table lacks fails loudly (#2127 review P3): a bare lookup threw an unnamed TypeError or
      // priced the gem as NaN, which read as a web bug in the e2e that hit it.
      const price = GEM_PRICE[row.grade]?.[row.gemType];
      if (price == null) throw new Error(`mock GEM_PRICE has no ${row.grade} ${row.gemType}: add it to the table`);
      const gem = Math.round(price * row.expectedGems);
      const pheonGold = Math.round(12 * pheon * row.expectedGems);
      const processingGold = Math.round(900 * 9 * row.expectedGems);
      const resetTicket = row.reset ? Math.round((ticket ?? 0) * row.expectedGems * 0.5) : 0;
      const total = gem + pheonGold + processingGold + resetTicket;
      return { ...row, expectedCost: { gem, pheon: pheonGold, processingGold, resetTicket, total }, goldPerPercent: Math.round(total / row.expectedGainPct), missingPrices: [] };
    });
    // The contract's order: priced rows by gold per 1% (ties: higher P), then the rest by gain × P.
    rows.sort((a, b) =>
      a.goldPerPercent != null && b.goldPerPercent != null
        ? a.goldPerPercent - b.goldPerPercent || b.successProbability - a.successProbability
        : a.goldPerPercent != null ? -1 : b.goldPerPercent != null ? 1 : b.expectedGainPct * b.successProbability - a.expectedGainPct * a.successProbability,
    );
    rows = rows.map((row, i) => ({ ...row, rank: i + 1 }));
    return send({ ...sample, data: { ...data, totalRows: rows.length, rows } });
  }
  if (url.pathname === "/api/v1/characters/combat-power/simulate" && req.method === "POST") {
    counts.combatPower = (counts.combatPower || 0) + 1;
    let body = "";
    for await (const chunk of req) body += chunk;
    const request = JSON.parse(body);
    if (request.characterName === "갱신됨") return send({ code: "CHANGE_TARGET_NOT_FOUND" }, 409);
    const envelope = powerRead("character-combat-power-simulate.json");
    const d = envelope.data;
    const search = read("character-full-data.json");
    const computed = ["전투력계산", ARM_GUARD_UNREAD, "전투력코어도약", GEM_SWAP, MANY_GEMS, ...KARMA_NAMES, ...ARMOR_GATE_NAMES, UPGRADE_WEAPON, ESTHER_WEAPON, AVATAR_NAME, AVATAR_ONE_PIECE].includes(request.characterName);
    // An api with the avatar switch off (everyone but '아바타등급'): AVATAR_GRADE is never expected here. Counted, so a
    // switch-off spec can say the web sent none.
    counts.avatarGrade = (counts.avatarGrade || 0) + request.changes.filter((change) => change.kind === "AVATAR_GRADE").length;
    // 서포터(backend #332): every change comes back unsupported with the role reason. '역할판정불가' (ROLE_UNKNOWN): the
    // same path with its own reason and sentence. Both answer as the api does before #1434 (after = before, delta 0.00);
    // a spec rewrites the answer for the null shape.
    const unknownRole = request.characterName === "역할판정불가";
    const supporter = request.characterName === "상세서포터" || unknownRole;
    // The same gear the character answer has, so each change's "from" is the worn step.
    if (KARMA_NAMES.includes(request.characterName)) withKarma(search);
    else if (request.characterName === "전투력코어도약") withArkSimulator(search);
    else if (request.characterName === GEM_SWAP || request.characterName === GUARDED) withGemSwap(search);
    else if (request.characterName === MANY_GEMS) withManyGems(search);
    else if (computed || ["전투력계산저재련", "스펙업무기재련", "스펙순서연마"].includes(request.characterName)) withSimulatorGear(search);
    if ([UPGRADE_WEAPON, ESTHER_WEAPON].includes(request.characterName)) withUpgradeWeapon(search, request.characterName);
    if (request.characterName === "전투력계산저재련") search.loadout.equipment.find((item) => item.type === "무기").detail.refineLevel = 8;
    const r2 = (v) => Math.round(v * 100) / 100;
    d.characterName = request.characterName;
    d.fetchedAt = search.fetchedAt;
    d.before = search.combatPower;
    d.contributions = request.changes.map((change, i) => ({
      kind: change.kind,
      target: powerTarget(search, change)[0],
      from: powerTarget(search, change)[1],
      to: powerTo(change),
      delta: computed ? (armourQuality(search, change) ? 0 : (specUpDelta(change) ?? r2(10 + i))) : null,
      status: computed ? "OK" : "UNSUPPORTED",
      basis: unknownRole
        ? "딜러·서포터를 판정하지 못해 계산하지 않았어요."
        : supporter
        ? "서포터 전투력 계산식은 아직 적용하지 않았어요."
        : computed
          ? armourQuality(search, change)
            ? "방어구 품질은 체력에만 붙어 전투력이 바뀌지 않아요."
            : "합성 값(목 서버)"
          : d.contributions[0].basis,
      reasonCode: unknownRole ? "ROLE_UNKNOWN" : supporter ? "SUPPORTER_MODEL_PENDING" : computed ? null : "MODEL_UNCONFIRMED",
      // api #1129: a guarded row reads no raw — target is the request kind, from / to null.
      ...(request.characterName === GUARDED ? { target: change.kind, from: null, to: null, reasonCode: GUARD_CODE, basis: GUARD_TEXT } : {}),
    }));
    // The api's armour switch off (every character but the gate's two): armour 재련 · 상급 재련 held as today, whatever
    // the web sent. The proxy passes an armour 상급 재련 (it cannot tell its index from the weapon's); this holds it.
    if (computed && !ARMOR_GATE_NAMES.includes(request.characterName))
      request.changes.forEach((change, i) => {
        if (armourRefine(search, change))
          Object.assign(d.contributions[i], { status: "UNSUPPORTED", delta: null, basis: "방어구 재련 전투력은 계산식을 확인하고 있습니다.", reasonCode: "MODEL_UNCONFIRMED" });
      });
    // 아크 그리드 젬 (api #1079): a synthetic number per swap; 의지력 효율 1 leaves the core short (not computed, its sentence).
    request.changes.forEach((change, i) => {
      if (change.kind !== "ARK_GRID_GEM" || !computed) return;
      if (change.willEfficiency === 1)
        Object.assign(d.contributions[i], { status: "UNSUPPORTED", delta: null, basis: WILL_SHORT_BASIS, reasonCode: "ARK_GRID_WILL_SHORT" });
      else Object.assign(d.contributions[i], { delta: gemSwapDelta(change), basis: "합성 값(목 서버)" });
    });
    // 아바타 등급 on a one-piece avatar (api #1169): one row for 상의 · 하의; a 전설 target is not computed.
    if (request.characterName === AVATAR_ONE_PIECE)
      request.changes.forEach((change, i) => {
        if (change.kind !== "AVATAR_GRADE" || change.part !== "TOP") return;
        Object.assign(d.contributions[i], { target: "한벌 아바타(상의·하의)", from: "합계 2%" });
        if (change.grade === "LEGENDARY")
          Object.assign(d.contributions[i], { status: "UNSUPPORTED", delta: null, reasonCode: "MODEL_UNCONFIRMED", basis: AVATAR_ONE_PIECE_BASIS });
      });
    // Outside the armour CP gate: the armour rows are held with the gate's reason, the rest computed.
    if (request.characterName === ARMOR_CLOSED)
      request.changes.forEach((change, i) => {
        if (armourGated(search, change))
          Object.assign(d.contributions[i], { status: "UNSUPPORTED", delta: null, basis: ARMOR_RESIDUAL_TEXT, reasonCode: ARMOR_RESIDUAL_CODE });
      });
    // Data the api could not read (the arm guard's 기본 공격력): that row is held with its own code, the rest computed.
    if (request.characterName === ARM_GUARD_UNREAD)
      request.changes.forEach((change, i) => {
        if (change.kind === "ARM_GUARD")
          Object.assign(d.contributions[i], { status: "UNSUPPORTED", delta: null, basis: ARM_GUARD_UNREAD_TEXT, reasonCode: "CHARACTER_DATA_UNREADABLE" });
      });
    const held = d.contributions.filter((item) => item.status !== "OK").length;
    const delta = computed ? r2(d.contributions.reduce((sum, item) => sum + (item.delta ?? 0), 0)) : 0;
    d.after = d.before == null ? null : r2(d.before + delta);
    d.delta = d.before == null ? null : delta;
    d.deltaPercent = d.before ? Math.round((delta / d.before) * 100_000) / 1000 : null;
    d.unsupportedCount = computed ? held : d.contributions.length;
    d.partial = held > 0 && d.contributions.length > 0;
    // The 2부 guard (api B2): no number of ours — after / delta null; the official before stays.
    if (request.characterName === GUARDED) Object.assign(d, { after: null, delta: null, deltaPercent: null });
    return send(envelope);
  }
  if (url.pathname === "/api/v1/characters/crit-speed" && req.method === "POST") {
    counts.critSpeed = (counts.critSpeed || 0) + 1;
    let body = "";
    for await (const chunk of req) body += chunk;
    const request = JSON.parse(body);
    if (request.characterName === "미존재") return send({ code: "CHARACTER_NOT_FOUND" }, 404);
    // 업데이트막힘 (2부 guard, api #1127): guarded or killed → 422 GAME_UPDATE_UNSUPPORTED, no numbers.
    if (request.characterName === "업데이트막힘")
      return send({ code: "GAME_UPDATE_UNSUPPORTED", message: "게임 업데이트로 바뀐 캐릭터 정보라 아직 계산하지 않아요" }, 422);
    // Synthetic numbers that move with the assumptions; not game formulas.
    const base = JSON.parse(readFileSync(new URL("../crit-speed-fixtures/crit-speed.json", import.meta.url), "utf8"));
    const a = request.assumptions ?? {};
    const d = base.data;
    const r2 = (v) => Math.round(v * 100) / 100;
    d.characterName = request.characterName;
    d.fetchedAt = new Date(Date.now() - 120_000).toISOString();
    const assumed = (a.backAttack ? 10 : 0) + (a.critSynergyCount ?? 0) * 10 + (a.supportCritRate ?? 0) + (a.tripodCritRate ?? 0) + (a.extraCritRate ?? 0) + (a.critPet ? 5.72 : 0);
    d.crit.assumedRate = r2(assumed);
    d.crit.totalRate = r2(d.crit.observedRate + assumed);
    d.crit.effectiveRate = Math.min(100, d.crit.totalRate);
    d.crit.bluntThorn.effectiveCritRate = Math.min(80, d.crit.totalRate);
    d.crit.bluntThorn.evolutionDamage = r2(Math.min(75, 15 + Math.max(0, d.crit.totalRate - 80) * 1.5));
    for (const t of d.crit.targets) {
      t.reached = d.crit.totalRate >= t.targetRate;
      t.requiredAdditionalCritStat = t.reached ? 0 : Math.ceil((t.targetRate - d.crit.totalRate) / 0.03578);
      t.requiredCritStat = d.crit.critStat + t.requiredAdditionalCritStat;
    }
    for (const [axis, key] of [["attack", "extraAttackSpeed"], ["move", "extraMoveSpeed"]]) {
      const x = d.speed[axis];
      x.assumed = a[key] ?? 0;
      x.total = r2(x.observed + x.assumed);
      x.effective = Math.min(d.speed.cap, x.total);
    }
    d.speed.supersonic.evolutionDamage = r2(Math.min(24, d.speed.attack.effective * 0.2));
    d.sources = d.sources.filter((src) => src.kind === "OBSERVED");
    const add = (axis, name, value, text) => value && d.sources.push({ kind: "ASSUMED", category: "ASSUMPTION", axis, name, value, text });
    add("CRIT", "백어택", a.backAttack ? 10 : 0, "백어택 적중 가정");
    add("CRIT", "치명타 시너지", (a.critSynergyCount ?? 0) * 10, `시너지 ${a.critSynergyCount}개`);
    add("CRIT", "서포터 버프", a.supportCritRate ?? 0, "서포터 치명타 적중률 버프");
    add("CRIT", "트라이포드", a.tripodCritRate ?? 0, "사용 스킬 트라이포드");
    add("CRIT", "기타", a.extraCritRate ?? 0, "아크 그리드 코어 등");
    add("ATTACK_SPEED", "공격 속도 가정", a.extraAttackSpeed ?? 0, "직업 각인·트라이포드·버프 합");
    add("MOVE_SPEED", "이동 속도 가정", a.extraMoveSpeed ?? 0, "직업 각인·트라이포드·버프 합");
    // backend #711: a stat that could not be read gives its reason (null otherwise).
    d.crit.unavailableReason = request.characterName === "치명못읽음" ? "치명 스탯을 읽지 못해 치명타 적중률을 계산하지 않았어요." : null;
    d.speed.unavailableReason = request.characterName === "신속못읽음" ? "신속 스탯을 읽지 못해 공격·이동 속도를 계산하지 않았어요." : null;
    // 스킬별 치명타 적중률 (backend #169 · #193), the api's row shape with synthetic numbers: a back-attack skill with a
    // tripod and a skill-only node that runs past the cap, a plain skill with a conditional tripod (not added), and a
    // skill with nothing added. '스킬없음' sends an empty list.
    const o = d.crit.observedRate;
    // 치명타 피해 per skill (api #1216, crit-speed-v17): damage = crit damage total + damageNodes (a skill's own node /
    // core / group lines) + damageTripod (counted tripods, conditions said in their rows); damageConditional never
    // counted. '치명피해구버전' answers as an api before #1216 (no damageTripod(s) / damageConditional / skillUnconfirmed).
    // damageBase (계산 검증 12-01): 200 + observed + class state, never the assumed crit-damage toggles — '치명피해가정켬'
    // has one on (+20 in crit.damage, the skill numbers unchanged, and the api's sentence saying it is left out).
    // External assumptions (synergy, pet, supporter) stay out of the skills; the user's own '…가정(…)' toggles (단련,
    // 팔찌) are in every skill's damageBase (계산 검증 12-01 08:59): '치명피해단련켬' has one on (+15 on the crit total
    // and on every skill's base and damage, no note).
    const cdAssumed = request.characterName === "치명피해가정켬" ? 20 : 0;
    const cdOwn = request.characterName === "치명피해단련켬" ? 15 : 0;
    if (d.crit.damage && (cdAssumed || cdOwn))
      Object.assign(d.crit.damage, { assumed: cdAssumed + cdOwn, total: r2(d.crit.damage.total + cdAssumed + cdOwn) });
    const cd = r2((d.crit.damage?.total ?? 200) - cdAssumed);
    const dmg = ({ tripods = [], nodes = [], out = [] } = {}) => {
      const tripod = tripods.reduce((s, t) => s + t.value, 0);
      return {
        damage: r2(cd + tripod + nodes.reduce((s, n) => s + n.value, 0)),
        damageBase: cd,
        damageNodes: nodes,
        damageTripod: tripods.length ? r2(tripod) : null,
        damageTripods: tripods,
        damageConditional: out,
      };
    };
    const row = (name, attackType, back, tripods, nodes, conditional = [], cap = 100, damage = dmg()) => {
      const tripod = tripods.reduce((s, t) => s + t.value, 0);
      const node = nodes.reduce((s, n) => s + n.value, 0);
      const total = r2(o + back + tripod + node);
      return {
        name, attackType, base: o, backAttack: attackType === "BACK_ATTACK" ? back : null, tripod: tripods.length ? r2(tripod) : null,
        total, effective: Math.min(cap, total), tripods, conditional, node: r2(node), nodes, ...damage,
      };
    };
    d.skills =
      request.characterName === "스킬없음"
        ? []
        : [
            row("급소 찌르기", "BACK_ATTACK", 10, [{ name: "급소 공략", value: 40, text: "치명타 적중률이 40.0% 증가한다.", condition: null }], [{ name: "적룡필살", value: 30, text: "급소 찌르기의 치명타 적중률이 30.0% 증가한다.", condition: null }], [], 100,
              dmg({
                tripods: [{ name: "치명적인 일격", value: 30, text: "치명타 피해가 30.0% 증가한다.", condition: null }],
                nodes: [{ name: "분노의 망치", value: 12, text: "해방 스킬의 치명타 피해량이 12.0% 증가한다.", condition: null }],
              })),
            // api #1189: a tripod counted on a condition the player meets by how the skill is used (its condition), and
            // conditional rows left out with their official sentence, one long enough to wrap at 320.
            row("회전 베기", "NONE", 0, [{ name: "약점 포착", value: 12, text: "퍼펙트 존 성공 시 치명타 적중률이 12.0% 증가한다.", condition: "퍼펙트 존 성공 시" }], [], [
              { name: "결정타", value: 20, text: "적이 무력화 상태일 때 치명타 적중률이 20.0% 증가한다.", condition: null },
              { name: "연쇄 폭발", value: 80, text: "폭발 공격의 치명타 적중률이 80.0% 증가하며, 폭발이 적중한 적에게 3초 동안 받는 피해 증가 효과를 부여한다.", condition: null },
            ], 100,
              dmg({
                tripods: [{ name: "약점 포착", value: 50, text: "퍼펙트 존 성공 시 치명타 피해가 50.0% 증가한다.", condition: "퍼펙트 존 성공 시" }],
                out: [{ name: "세렌디피티", value: 504, text: "20% 확률로 치명타 피해가 504.0% 증가한다.", condition: "확률로 터지는 효과" }],
              })),
            row("돌진", null, 0, [], []),
            // A long name, and a cap other than 100 (뭉툭한 가시's 80).
            row("아주 긴 이름의 각성기 스킬 이름이 한 줄을 넘는다", "HEAD_ATTACK", 0, [{ name: "약점 노출", value: 60, text: "치명타 적중률이 60.0% 증가한다." }], [], [], 80),
          ];
    // K20 (PM 총괄 12-02): each skill's gem-adjusted cooldown (skills[].cooldownWithGemsSec, the api's own value, the same
    // code as the character answer's SkillCooldownResponse), synthetic: 12.5 s, 6 s, none for 돌진 (null: '—'), 216 s.
    // '치명피해구버전' (an older api) sends no such field, so the column is not drawn.
    const cooldowns = { "급소 찌르기": 12.5, "회전 베기": 6, "돌진": null, "아주 긴 이름의 각성기 스킬 이름이 한 줄을 넘는다": 216 };
    for (const s of d.skills) s.cooldownWithGemsSec = cooldowns[s.name] ?? null;
    // '쿨타임모두없음' (api #1277): the key is always sent, null where the api has no cooldown; all null here, so the
    // column is not drawn either (PM 총괄 12-02: shown only when some row has a value).
    if (request.characterName === "쿨타임모두없음") for (const s of d.skills) s.cooldownWithGemsSec = null;
    // A group whose members no official source lists (api #1216): placed on no skill, said once with why.
    if (d.crit.damage)
      d.crit.damage.skillUnconfirmed = [
        { name: "신속 포격", value: 8, text: "포격 스킬의 치명타 피해량이 8.0% 증가한다.", condition: "포격 스킬에 어느 스킬이 해당하는지 공식 자료로 확인하지 못해 넣지 않았어요." },
      ];
    if (d.crit.damage) d.crit.damage.skillExcludedNote = cdAssumed ? "켠 가정(치명타 피해 가정) 치명타 피해 +20%는 스킬별 값에 넣지 않았어요." : null;
    // '치명피해기본없음': an api with the per-skill rows (#1216) but before damageBase: no '기본' part is drawn.
    if (request.characterName === "치명피해기본없음") for (const s of d.skills) delete s.damageBase;
    if (request.characterName === "치명피해구버전") {
      if (d.crit.damage) delete d.crit.damage.skillExcludedNote;
      for (const s of d.skills) {
        delete s.damageBase;
        delete s.damageTripod;
        delete s.damageTripods;
        delete s.damageConditional;
        delete s.cooldownWithGemsSec;
      }
      if (d.crit.damage) delete d.crit.damage.skillUnconfirmed;
    }
    return send(base);
  }
  return NEXT;
}
