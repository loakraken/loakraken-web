// Synthetic backend for e2e: rankings-stats (split from tests/mock-backend.mjs, web mock split 12-01).
import { NEXT } from "./next.mjs";

/** Segment 'collectibleStanding' of the mock's handler (moved as is from tests/mock-backend.mjs). */
export async function collectibleStanding({ url, send }) {
  // Ranking (F-7, backend #100/#112). 조건밖 → not included, 집계중 → class
  // scope still collecting, 미관측 and 비공개 (the processing-stop list, backend
  // #366) → the same 404, otherwise ranked.
  // Collectible standing and ownership (backend #304/#306): a ranked roster
  // for 상세, the no-rank reasons for 미관측·제외, and per-item shares.
  if (url.pathname === "/api/v1/rankings/collectibles/standing" || url.pathname === "/api/v1/collectibles/ownership") {
    const meta = (population, sampleStatus = "READY") => ({
      population,
      conditions: { server: null, role: null, className: null, activeDays: 30, itemLevelMin: 1640, itemLevelMax: null, combatPowerMin: null, combatPowerMax: null, representativeOnly: false },
      aggregatedAt: "2026-10-11T07:00:00Z",
      snapshot: "latest",
      ruleVersion: "stats-v1",
      minSample: 30,
      sampleStatus,
      coverage: { observedCharacters: population * 4, knownCharacters: population * 5, discoveredAccounts: population },
      populationUnit: "ROSTER",
    });
    if (url.pathname.endsWith("/standing")) {
      const who = url.searchParams.get("characterName") ?? "";
      const reason = who === "미관측" ? "NOT_OBSERVED" : who === "제외" ? "EXCLUDED" : null;
      return send({
        code: "COLLECTIBLE_STANDING_SUCCESS",
        message: "ok",
        data: {
          meta: meta(667840),
          unit: "ROSTER",
          characterName: who,
          serverName: "루페온",
          rank: reason ? null : 213572,
          total: 667840,
          topPercent: reason ? null : 31.98,
          progressPercent: reason ? null : 63.92,
          point: reason ? null : 1210,
          maxPoint: reason ? null : 1893,
          reason,
        },
      });
    }
    const type = url.searchParams.get("type");
    // Same names as the 상세 mock items ("{type} {n}"), shares spread out.
    const items = Array.from({ length: 12 }, (_, i) => {
      const share = Math.round((95 - ((i * 37) % 90)) * 10) / 10;
      const rosters = Math.round(667840 * share / 100);
      return { type, name: `${type} ${i + 1}`, sortOrder: i, maxPoint: 1, ownedRosters: rosters, completedRosters: rosters, ownedPercent: share, completedPercent: share };
    });
    return send({ code: "COLLECTIBLE_OWNERSHIP_SUCCESS", message: "ok", data: { meta: meta(667840), type, items } });
  }
  return NEXT;
}

/** Segment 'rankingsStats' of the mock's handler (moved as is from tests/mock-backend.mjs). */
export async function rankingsStats({ url, send }) {
  // Ranking list (backend #100): 1,234 synthetic characters; 직업=환수사 → none.
  if (url.pathname === "/api/v1/rankings") {
    const q = url.searchParams;
    const metric = q.get("metric") || "COMBAT_POWER";
    const page = Number(q.get("page") || 1);
    const size = Number(q.get("size") || 50);
    // 직업군 (M19, api #1269): the api takes className repeated; the rows spread over the classes picked, and meta.conditions says
    // className null + classNames (sorted) for 2 or more.
    const picked = q.getAll("className");
    // 길드 (M19, api #1271): only with a server (else 400); a guild's members (60: page 1 is full, as without it), each row with guildName; '없는길드' has none.
    const guild = q.get("guild");
    if (guild && !q.get("server")) return send({ code: "INVALID_REQUEST", message: "guild needs server" }, 400);
    // 역할 (M19, api #1279): role=DEALER|SUPPORT keeps that role's characters only — every row has that position, from
    // the classes that play it — and narrows the count (a guild keeps its 60 so page 1 stays full).
    const role = q.get("role");
    const all = guild ? (guild === "없는길드" ? 0 : 60) : q.get("className") === "환수사" ? 0 : q.get("server") ? 312 : 1234;
    const population = role && !guild ? Math.round(all * (role === "SUPPORT" ? 0.25 : 0.75)) : all;
    const servers = ["루페온", "실리안", "아만", "아브렐슈드", "카단", "카마인", "카제로스", "니나브"];
    const SUPPORTS = ["바드", "홀리나이트", "도화가"];
    const classes = ["바드", "블래스터", "소울이터", "홀리나이트", "슬레이어", "기상술사", "도화가", "버서커"].filter(
      (c) => !role || (role === "SUPPORT") === SUPPORTS.includes(c),
    );
    const rows = [];
    for (let rank = (page - 1) * size + 1; rank <= Math.min(population, page * size); rank++) {
      const top = Math.round((rank / population) * 10000) / 100;
      const tier = top <= 1 ? "TOP1" : top <= 5 ? "TOP5" : top <= 10 ? "TOP10" : top <= 25 ? "TOP25" : top <= 50 ? "TOP50" : "REST";
      const cls = picked.length > 1 ? picked[rank % picked.length] : q.get("className") || classes[rank % classes.length];
      // 디스트로이어: values as long as real data has them (QA 10-17 20시: five-digit
      // combat power, long ark passive, small top percent with a tier, long names).
      const real = cls === "디스트로이어";
      rows.push({
        imageUrl: rank === 2 ? null : "https://cdn-lostark.game.onstove.com/armory/5/1f61ab26ba20544608685989f1c415e19ae64e362888e9766b76dd2cb54540d5.jpg",
        rank, characterName: real ? `무라타Himek0${rank}` : `랭커${rank}`, serverName: q.get("server") || servers[rank % servers.length], className: cls,
        position: role || (SUPPORTS.includes(cls) ? "SUPPORT" : "DEALER"),
        itemLevel: real ? 1805 : Math.round((1790 - rank * 0.05) * 100) / 100,
        combatPower: Math.round(((real ? 11170.05 : 4800) - rank * 1.3) * 100) / 100,
        topPercent: real ? Math.round(rank * 0.11 * 100) / 100 : top, tier: real ? "TOP1" : tier,
        bestCombatPower: real ? Math.round((11170.05 - rank * 1.21) * 100) / 100 : rank % 3 === 0 ? null : Math.round((4810 - rank * 1.2) * 100) / 100,
        arkPassivePoints: real ? { evolution: 140, enlightenment: 101, leap: 70 } : rank % 3 === 0 ? null : { evolution: 140, enlightenment: 101 - (rank % 4), leap: 70 },
        classEngraving: real ? "분노의 망치" : rank % 3 === 0 ? null : ["광기", "버스트", "절정", "잔재된 기운"][rank % 4],
        estherWeapon: real ? { refineLevel: 10, ellaStage: 3 } : rank % 5 === 0 ? { refineLevel: 25, ellaStage: 2 } : rank % 5 === 1 ? { refineLevel: 8, ellaStage: null } : null,
        ...(guild && { guildName: "테스트길드" }),
      });
    }
    // 어제 순위 (api #1287): on the views the api compares (every condition default, or one server, or one class) the
    // meta names yesterday and rows carry previousRank — up 3, down 2, the same, or none (new) in turn. 니나브 has no
    // built yesterday yet (no date, no previousRank): the held line stays blank.
    const defaults = !role && !guild && picked.length <= 1 && !q.get("classEngraving") && (q.get("activeDays") ?? "30") === "30" &&
      (q.get("itemLevelMin") ?? "1640") === "1640" && !q.get("itemLevelMax") && !q.get("combatPowerMin") && !q.get("combatPowerMax") &&
      q.get("representativeOnly") !== "true";
    const compares = defaults && !(q.get("server") && picked.length === 1) && q.get("server") !== "니나브";
    if (compares)
      for (const row of rows) {
        const turn = row.rank % 4;
        if (turn === 1) row.previousRank = row.rank + 3;
        else if (turn === 2) row.previousRank = Math.max(1, row.rank - 2);
        else if (turn === 3) row.previousRank = row.rank;
      }
    const yesterday = new Date(Date.now() + 9 * 3_600_000 - 86_400_000).toISOString().slice(0, 10);
    return send({
      code: "RANKING_SUCCESS",
      message: "성공",
      data: {
        meta: {
          population, conditions: { server: q.get("server"), role: q.get("role"), className: picked.length > 1 ? null : q.get("className"), ...(picked.length > 1 && { classNames: [...picked].sort() }), ...(guild && { guild }), activeDays: Number(q.get("activeDays") || 30), itemLevelMin: Number(q.get("itemLevelMin") || 1640), itemLevelMax: null, combatPowerMin: null, combatPowerMax: null, representativeOnly: false },
          aggregatedAt: new Date(Date.now() - 600_000).toISOString(), snapshot: "latest", ruleVersion: "stats-v1", minSample: 30,
          sampleStatus: population >= 30 ? "READY" : "COLLECTING", coverage: { observedCharacters: population, knownCharacters: population * 3, discoveredAccounts: 100 },
          ...(compares && { previousSnapshotDate: yesterday }),
        },
        metric, page, size, rows,
      },
    });
  }
  if (url.pathname === "/api/v1/rankings/bracelets" || url.pathname === "/api/v1/rankings/ark-grid-gems") {
    const q = url.searchParams;
    const bracelet = url.pathname.endsWith("bracelets");
    const page = Number(q.get("page") || 1);
    const size = Number(q.get("size") || 50);
    // 환수사: none yet; 리퍼: a fresh ranking on the real definition (api #647), 3 rows still collecting.
    // 도화가: the 2부 hold (CP_KILL_CARD, api #1333) — rows empty, population 0, unavailableReasonCode GAME_UPDATE_UNSUPPORTED.
    const fresh = q.get("className") === "리퍼";
    const held = q.get("className") === "도화가";
    const population = q.get("className") === "환수사" || held ? 0 : fresh ? 3 : q.get("server") ? 64 : 230;
    const servers = ["루페온", "실리안", "아만", "아브렐슈드", "카단", "카마인", "카제로스", "니나브"];
    const classes = ["블래스터", "소울이터", "슬레이어", "기상술사", "버서커", "블레이드"];
    const rows = [];
    for (let rank = (page - 1) * size + 1; rank <= Math.min(population, page * size); rank++) {
      const top = Math.round((rank / population) * 10000) / 100;
      const tier = top <= 1 ? "TOP1" : top <= 5 ? "TOP5" : top <= 10 ? "TOP10" : top <= 25 ? "TOP25" : top <= 50 ? "TOP50" : "REST";
      const real = q.get("className") === "디스트로이어"; // real-data lengths, as above
      rows.push({
        imageUrl: "https://cdn-lostark.game.onstove.com/armory/5/1f61ab26ba20544608685989f1c415e19ae64e362888e9766b76dd2cb54540d5.jpg",
        rank, characterName: real ? `무라타Himek0${rank}` : `효율${rank}`, serverName: q.get("server") || servers[rank % servers.length],
        className: q.get("className") || classes[rank % classes.length], position: "DEALER",
        itemLevel: real ? 1805 : Math.round((1785 - rank * 0.1) * 100) / 100,
        combatPower: Math.round(((real ? 11170.05 : 4700) - rank * 2.1) * 100) / 100,
        valuePercent: Math.round(((bracelet ? 16 : 6.5) - rank * 0.03) * 100) / 100,
        observedAt: new Date(Date.now() - rank * 3_600_000).toISOString(), topPercent: top, tier,
      });
    }
    return send({
      code: "RANKING_SUCCESS",
      message: "성공",
      data: {
        meta: {
          population, conditions: { server: q.get("server"), role: "DEALER", className: q.get("className"), activeDays: Number(q.get("activeDays") || 30), itemLevelMin: Number(q.get("itemLevelMin") || 1640), itemLevelMax: null, combatPowerMin: null, combatPowerMax: null, representativeOnly: false },
          aggregatedAt: new Date(Date.now() - 600_000).toISOString(), snapshot: "latest", ruleVersion: "stats-v1", minSample: 30,
          sampleStatus: population >= 30 ? "READY" : "COLLECTING", coverage: { observedCharacters: population, knownCharacters: population * 3, discoveredAccounts: 100 },
        },
        kind: bracelet ? "BRACELET" : "ARK_GRID_GEM", ruleVersion: fresh ? (bracelet ? "bracelet-real-v1" : "ark-grid-real-v1") : "efficiency-v1",
        populationNote: "캐릭터 검색으로 장비를 관측해 효율을 계산한 캐릭터만 순위에 들어갑니다.",
        page, size, rows,
        ...(held ? { unavailableReasonCode: "GAME_UPDATE_UNSUPPORTED" } : {}),
      },
    });
  }
  // Statistics (B-3, backend #100): synthetic but shaped like the real thing.
  // server=니나브 → small sample (COLLECTING everywhere).
  // Class builds (api #468·#470, M12): 블레이드 has a sample, every other class
  // is still collecting. Each section has a hidden part; engravings and
  // bracelet stats count a character in several cells.
  // One character's cells (api #498, M26): 대세블레이드 is the 블레이드 the
  // comparison is drawn against (its cells as the backend reads the character
  // below); 표본밖블레이드 is one under the statistics' item level (outside the
  // sample, no bracelet compared); 상세 is another class; any other name is not cached.
  {
    const cellsPath = /^\/api\/v1\/stats\/classes\/([^/]+)\/builds\/character$/.exec(url.pathname);
    if (cellsPath) {
      const className = decodeURIComponent(cellsPath[1]);
      const who = url.searchParams.get("characterName") ?? "";
      const days = Number(url.searchParams.get("activeDays") || 30);
      const own = { 대세블레이드: ["블레이드", 1700], 표본밖블레이드: ["블레이드", 1660], 상세: ["블래스터", 1780.83] }[who];
      if (!own) return send({ code: "CHARACTER_NOT_CACHED", message: "", data: null }, 404);
      const [characterClass, itemLevel] = own;
      const key = (name) => ({ name });
      const reasons = [
        ...(characterClass !== className ? ["OTHER_CLASS"] : []),
        ...(itemLevel < 1680 ? ["ITEM_LEVEL_OUT_OF_RANGE"] : []),
      ];
      const combo = ["돌격대장", "아드레날린", "원한", "잔재된 기운", "질량 증가"];
      return send({
        code: "STATS_CLASS_BUILDS_SUCCESS",
        message: "ok",
        data: {
          characterName: who, serverName: "아만", className: characterClass, itemLevel,
          observedAt: new Date(Date.now() - 3_600_000).toISOString(), source: "LIVE_CACHE",
          inSample: reasons.length === 0, reasons,
          conditions: { itemLevelMin: 1680, itemLevelMax: null, activeDays: days, braceletItemLevelMin: 1680 },
          cells: {
            classEngravings: key("잔재된 기운"),
            engravingCombos: { engravings: combo },
            engravings: combo.map(key),
            arkPassivePoints: { evolution: { value: 140 }, enlightenment: { value: 98 }, leap: { value: 70 } },
            gems: { damage: [{ value: 9 }], cooldown: [{ value: 10 }] },
            cardSets: { set: "세상을 구하는 빛", pieces: 6, awakening: 30 },
            topStats: { name: "특화", tie: false },
            braceletEligible: itemLevel >= 1680,
            braceletStats: itemLevel >= 1680 ? [key("특화"), key("신속")] : null,
          },
          ruleVersion: "class-builds-v1",
        },
      });
    }
  }
  // 고정 (api #503, M26 stage 2) on the class builds below and their top list:
  // each fix keeps 40% of the sample (3 fixes on 블레이드 still ≥ 30, so the
  // sections stay), an engraving or card set the builds do not list is
  // 400 STATS_UNKNOWN_FIX, more than three fixes 400 INVALID_REQUEST.
  const fixesOf = (q) => {
    const list = [
      ...q.getAll("fixEngraving").map((v) => ["engraving", v]),
      ...["fixCardSet", "fixTopStat", "fixEvolution", "fixEnlightenment", "fixLeap"].flatMap((k) => (q.get(k) ? [[k, q.get(k)]] : [])),
      ...q.getAll("fixBracelet").map((v) => ["bracelet", v]),
    ];
    const known = ["원한", "아드레날린", "돌격대장"];
    const unknown = list.some(([k, v]) => (k === "engraving" && !known.includes(v)) || (k === "fixCardSet" && !["세상을 구하는 빛", "카제로스의 군단장"].includes(v)));
    return { count: list.length, unknown };
  };
  {
    const top = /^\/api\/v1\/stats\/classes\/([^/]+)\/builds\/top$/.exec(url.pathname);
    if (top) {
      const className = decodeURIComponent(top[1]);
      const q = url.searchParams;
      const fixes = fixesOf(q);
      if (fixes.count > 3) return send({ code: "INVALID_REQUEST", message: "", data: null }, 400);
      if (fixes.unknown) return send({ code: "STATS_UNKNOWN_FIX", message: "", data: null }, 400);
      const days = Number(q.get("activeDays") || 30);
      const engraving = q.get("classEngraving");
      const short = className !== "블레이드" || (engraving === "버스트" && days === 7);
      const population = short ? 12 : Math.round(880 * 0.4 ** fixes.count);
      return send({
        code: "STATS_CLASS_BUILDS_SUCCESS",
        message: "ok",
        data: {
          meta: {
            population,
            conditions: { server: null, role: null, className, activeDays: days, itemLevelMin: 1680, itemLevelMax: null, combatPowerMin: null, combatPowerMax: null, representativeOnly: false },
            aggregatedAt: new Date(Date.now() - 600_000).toISOString(),
            snapshot: "latest", ruleVersion: "class-builds-v1", minSample: 30, populationUnit: "CHARACTER",
            sampleStatus: short ? "COLLECTING" : "READY",
            coverage: { observedCharacters: 4200, knownCharacters: 5100, discoveredAccounts: 900 },
          },
          className,
          classEngraving: engraving,
          braceletItemLevelMin: 1680,
          rows: short
            ? []
            : Array.from({ length: 30 }, (_, i) => ({
                rank: i + 1,
                characterName: `상위블레이드${String(i + 1).padStart(2, "0")}`,
                serverName: ["아만", "루페온", "카단"][i % 3],
                itemLevel: 1780 - i * 1.25 - fixes.count,
                combatPower: Math.round((5200 - i * 37.5 - fixes.count * 3) * 100) / 100,
                observedAt: new Date(Date.now() - (i + 1) * 3_600_000).toISOString(),
              })),
        },
      });
    }
  }
  {
    const builds = /^\/api\/v1\/stats\/classes\/([^/]+)\/builds$/.exec(url.pathname);
    if (builds) {
      const className = decodeURIComponent(builds[1]);
      const q = url.searchParams;
      const engraving = q.get("classEngraving");
      const days = Number(q.get("activeDays") || 30);
      const fixes = fixesOf(q);
      if (fixes.count > 3) return send({ code: "INVALID_REQUEST", message: "", data: null }, 400);
      if (fixes.unknown) return send({ code: "STATS_UNKNOWN_FIX", message: "", data: null }, 400);
      // 이부블레이드: 블레이드 on the 2부 data (api (8)): the answer lists its three combat stats (combatStats), and a fix on a
      // stat 2부 removed matches no one, as the api counts it.
      const era2 = className === "이부블레이드";
      const goneFix = era2 && [q.get("fixTopStat"), ...q.getAll("fixBracelet")].some((v) => ["제압", "인내", "숙련"].includes(v));
      const ready = className === "블레이드" || era2;
      // 블레이드 · 버스트 · 7일: the chosen engraving is short of 30 (every section empty),
      // the class engravings still come from the whole class sample.
      const small = ready && engraving === "버스트" && days === 7;
      const full = ready && !small && !goneFix;
      const sample = Math.round(
        (goneFix ? 0 : small ? 20 : ready ? (engraving === "잔재된 기운" ? 640 : engraving ? 240 : 880) * (days === 7 ? 0.5 : 1) : 12) *
          0.4 ** fixes.count,
      );
      const cell = (name, n, known) => ({ name, count: n, share: Math.round((n / known) * 10000) / 100 });
      const value = (v, n, known) => ({ value: v, count: n, share: Math.round((n / known) * 10000) / 100 });
      const hidden = (count, known) => ({ count, share: count ? Math.round((count / known) * 10000) / 100 : null });
      // One skill's details: tripods [tier|null, name, share of users], runes [name, share of users] (no-rune users only in known).
      const skillDetail = (skill, users, tripods, runes, runesHidden) => ({
        skill,
        users,
        tripods: { known: users, hidden: hidden(3, users), cells: tripods.map(([tier, name, s]) => ({ tier, ...cell(name, Math.round(users * s), users) })) },
        runes: { known: users, hidden: hidden(runesHidden, users), cells: runes.map(([name, s]) => cell(name, Math.round(users * s), users)) },
      });
      const empty = { known: 0, hidden: hidden(0, 1), cells: [] };
      const known = sample;
      const data = {
        meta: {
          population: sample,
          conditions: { server: null, role: null, className, activeDays: days, itemLevelMin: 1680, itemLevelMax: null, combatPowerMin: null, combatPowerMax: null, representativeOnly: false },
          aggregatedAt: new Date(Date.now() - 600_000).toISOString(),
          snapshot: "latest", ruleVersion: "class-builds-v1", minSample: 30, populationUnit: "CHARACTER",
          sampleStatus: full ? "READY" : "COLLECTING",
          coverage: { observedCharacters: 4200, knownCharacters: 5100, discoveredAccounts: 900 },
        },
        className,
        classEngraving: engraving,
        classPopulation: ready ? 2480 : 25,
        minCell: 5,
        braceletItemLevelMin: 1680,
        ...(era2 ? { combatStats: ["치명", "특화", "신속"] } : {}),
        classEngravingStatus: ready ? "READY" : "COLLECTING",
        definitions: {
          classEngravings: "직업 각인별 인원. 직업 각인 필터와 무관하게 직업 전체 표본",
          engravingCombos: "각인 이름 집합이 같은 캐릭터 수",
          engravings: "그 각인을 가진 캐릭터 수 / 각인을 읽은 캐릭터 수(여러 각인에 셈)",
          arkPassivePoints: "진화·깨달음·도약 포인트 값별 인원",
          gems: "4티어 보석(겁화·작열·광휘) 1개 단위, 효과 종류(피해·재사용 대기시간)별 레벨 분포",
          cardSets: "가장 큰 카드 세트의 이름·단계·각성 합계",
          topStats: "전투 특성 6종 중 가장 큰 값(주력 특성)",
          braceletStats: "팔찌에 그 전투 특성 줄이 있는 캐릭터 수(여러 특성에 셈)",
        },
        classEngravings: ready
          ? { known: 880, hidden: hidden(0, 880), cells: [cell("잔재된 기운", 640, 880), cell("버스트", 240, 880)] }
          : empty,
        engravingCombos: full
          ? { known, hidden: hidden(31, known), cells: [
              { engravings: ["돌격대장", "아드레날린", "원한", "잔재된 기운", "질량 증가"], count: Math.round(known * 0.42), share: 42 },
              { engravings: ["기습의 대가", "아드레날린", "원한", "잔재된 기운", "타격의 대가"], count: Math.round(known * 0.21), share: 21 },
            ] }
          : empty,
        engravings: full
          ? { known, hidden: hidden(12, known), cells: [cell("원한", Math.round(known * 0.94), known), cell("아드레날린", Math.round(known * 0.9), known), cell("돌격대장", Math.round(known * 0.5), known)] }
          : empty,
        arkPassivePoints: full
          ? {
              evolution: { known, hidden: hidden(3, known), cells: [value(140, Math.round(known * 0.7), known), value(130, Math.round(known * 0.2), known)] },
              enlightenment: { known, hidden: hidden(0, known), cells: [value(101, Math.round(known * 0.6), known), value(98, Math.round(known * 0.3), known)] },
              leap: { known, hidden: hidden(0, known), cells: [value(70, Math.round(known * 0.8), known)] },
            }
          : { evolution: empty, enlightenment: empty, leap: empty },
        gems: full
          ? {
              damage: { known: known * 6, hidden: hidden(4, known * 6), cells: [value(10, known * 3, known * 6), value(9, known * 2, known * 6)] },
              cooldown: { known: known * 5, hidden: hidden(2, known * 5), cells: [value(10, known * 2, known * 5), value(8, known * 2, known * 5)] },
            }
          : { damage: empty, cooldown: empty },
        cardSets: full
          ? { known, hidden: hidden(9, known), cells: [{ set: "세상을 구하는 빛", pieces: 6, awakening: 30, count: Math.round(known * 0.55), share: 55 }, { set: "카제로스의 군단장", pieces: 6, awakening: null, count: Math.round(known * 0.2), share: 20 }] }
          : empty,
        topStats: full ? { known, ties: 4, hidden: hidden(6, known), cells: [cell("특화", Math.round(known * 0.62), known), cell("치명", Math.round(known * 0.37), known)] } : { known: 0, ties: 0, hidden: hidden(0, 1), cells: [] },
        braceletStats: full ? { known, unread: 7, hidden: hidden(15, known), cells: [cell("특화", Math.round(known * 0.6), known), cell("치명", Math.round(known * 0.5), known)] } : { known: 0, unread: 0, hidden: hidden(0, 1), cells: [] },
        // 아크 그리드 코어 (api #1283; synthetic names): counted on the characters whose core names were read (60% here).
        // A week back (activeDays 7) the read sample is short (COLLECTING): no lists, the cards say the sample is coming.
        details: (() => {
          const read = Math.round(known * 0.6);
          const status = full && days !== 7 ? "READY" : "COLLECTING";
          const ready = status === "READY";
          const slot = (kind, position, names) => ({
            kind,
            position,
            known: ready ? read : 0,
            hidden: hidden(ready ? 4 : 0, ready ? read : 1),
            cells: ready ? names.map((name, i) => cell(`${kind}의 ${position} 코어 : ${name}`, Math.round(read * (i ? 0.3 : 0.6)), read)) : [],
          });
          const cores = (a, b, c, d, e, f) => [a, b, c, d, e, f].map((name, i) => (name == null ? null : `${i < 3 ? "질서" : "혼돈"}의 ${["해", "달", "별"][i % 3]} 코어 : ${name}`));
          const combo = (list, share) => ({ cores: list, count: Math.round((read * share) / 100), share });
          return {
            // Every saved v2 sample, 40 of them with no core read yet: more than the combinations' known (the note says known).
            detailedSamples: ready ? read + 40 : 12,
            coverage: ready ? 60 : 2.73,
            status,
            arkGridCores: ready
              ? [
                  slot("질서", "해", ["현란한 공격", "일격"]),
                  slot("질서", "달", ["불타는 일격", "웨이브"]),
                  slot("질서", "별", ["검기", "공격"]),
                  slot("혼돈", "해", ["공격", "일섬"]),
                  slot("혼돈", "달", ["일섬", "검기"]),
                  slot("혼돈", "별", ["웨이브", "불타는 일격"]),
                ]
              : [],
            arkGridCoreCombos: ready
              ? {
                  known: read,
                  hidden: hidden(11, read),
                  cells: [
                    combo(cores("현란한 공격", "불타는 일격", "검기", "공격", "일섬", "웨이브"), 38.5),
                    combo(cores("일격", "웨이브", null, "공격", null, null), 12.25),
                    combo(cores(null, null, null, null, null, null), 6),
                  ],
                }
              : { known: 0, hidden: hidden(0, 1), cells: [] },
            // 스킬 (PM 총괄 12-02 (c); made-up names): skills raised to level 2+, and per skill its tripods by tier and
            // runes. The second skill is the tallest (more tiers' rows, a tier the api could not read, three runes); the
            // third has no rune at all. skills.known differs from detailedSamples (the note says known).
            skills: ready
              ? { known: read - 6, hidden: hidden(9, read - 6), cells: [cell("회오리 베기", Math.round(read * 0.92), read - 6), cell("그림자 찌르기", Math.round(read * 0.81), read - 6), cell("폭풍 질주", Math.round(read * 0.4), read - 6)] }
              : { known: 0, hidden: hidden(0, 1), cells: [] },
            skillDetails: ready
              ? [
                  skillDetail("회오리 베기", Math.round(read * 0.92), [[1, "빠른 준비", 0.7], [1, "넓은 타격", 0.3], [2, "강화된 일격", 0.95], [3, "회전 폭발", 0.6]], [["질풍", 0.55], ["출혈", 0.2]], 6),
                  skillDetail(
                    "그림자 찌르기",
                    Math.round(read * 0.81),
                    [[1, "재빠른 손놀림", 0.6], [1, "약점 포착", 0.4], [2, "연속 찌르기", 0.5], [2, "깊은 상처", 0.45], [3, "그림자 폭발", 0.7], [3, "마무리 일격", 0.3], [null, "알 수 없는 효과", 0.05]],
                    [["질풍", 0.3], ["집중", 0.25], ["출혈", 0.1]],
                    0,
                  ),
                  skillDetail("폭풍 질주", Math.round(read * 0.4), [[2, "가속", 0.8]], [], 0),
                ]
              : [],
          };
        })(),
      };
      return send({ code: "STATS_CLASS_BUILDS_SUCCESS", message: "ok", data });
    }
  }
  // 직업 비율 추이 (api #1287): the built days within ?days= (KST, today included), oldest first. Every 5th day was not
  // built (absent). 홀리나이트's cell is under 5 on every 4th day (share null: a gap). Synthetic shares.
  if (url.pathname === "/api/v1/stats/class-share-trend") {
    const days = Number(url.searchParams.get("days") || 30);
    if (!(days >= 7 && days <= 365)) return send({ code: "INVALID_REQUEST", message: "days" }, 400);
    const base = { 바드: 14.2, 블래스터: 11.8, 소울이터: 10.1, 기상술사: 9.4, 슬레이어: 8.7, 도화가: 7.9, 버서커: 7.2, 홀리나이트: 5.3, 환수사: 2.1 };
    const today = Date.now() + 9 * 3_600_000;
    const dates = [];
    for (let back = days - 1; back >= 0; back--) {
      if (back % 5 === 3) continue;
      const date = new Date(today - back * 86_400_000).toISOString().slice(0, 10);
      const classes = Object.entries(base).map(([className, s], i) => {
        const gap = className === "홀리나이트" && back % 4 === 0;
        const share = gap ? null : Math.round((s + Math.sin((back + i) / 3) * 0.8) * 100) / 100;
        return { className, characters: gap ? null : Math.round(share * 120), dealers: null, supports: null, share };
      });
      dates.push({ date, population: 12000, classes });
    }
    return send({ code: "STATS_CLASS_SHARE_TREND_SUCCESS", message: "ok", data: { days, dates, era: 1 } });
  }
  // 전체 인구 (api #788): the weekly snapshot; ?server= scopes classes and levels.
  if (url.pathname === "/api/v1/stats/population") {
    const server = url.searchParams.get("server");
    const servers = [["루페온", 41230], ["카마인", 30210], ["아브렐슈드", 28870], ["카제로스", 26140], ["실리안", 24980], ["카단", 22310], ["아만", 21460], ["니나브", 9820]]
      .map(([name, count]) => ({ name, count }));
    // The scope's people, split over classes and over levels so both sum to it (as the api does).
    const total = server ? (servers.find((s) => s.name === server)?.count ?? 0) : servers.reduce((a, s) => a + s.count, 0);
    const spread = (weights) => {
      const sum = weights.reduce((a, w) => a + w, 0);
      const counts = weights.map((w) => Math.floor((total * w) / sum));
      counts[0] += total - counts.reduce((a, c) => a + c, 0);
      return counts;
    };
    const classNames = ["바드", "버서커", "블래스터", "홀리나이트", "도화가", "소울이터", "슬레이어", "기상술사", "아르카나", "리퍼", "발키리", "창술사", "가디언나이트", "차원술사"];
    const classCounts = spread([213, 152, 148, 139, 128, 121, 116, 99, 91, 88, 84, 76, 61, 33]);
    const classes = classNames.map((name, i) => ({ name, count: classCounts[i] }));
    // 10-level buckets from 1100 (roster-only characters) to 1780, a gap at 1300~1400.
    const froms = [];
    for (let from = 1100; from < 1780; from += 10) if (from < 1300 || from >= 1400) froms.push(from);
    const levelCounts = spread(froms.map((from) => (from >= 1640 ? 2600 - Math.abs(from - 1710) * 30 : 120)));
    const levels = froms.map((from, i) => ({ from, to: from + 10, count: levelCounts[i] }));
    return send({ code: "STATS_POPULATION_SUCCESS", message: "성공", data: { snapshotDate: "2026-10-31", server, total, servers, classes, levels, era: 1 } });
  }
  if (url.pathname.startsWith("/api/v1/stats/")) {
    const q = url.searchParams;
    const small = q.get("server") === "니나브";
    const scale = small ? 0.001 : q.get("activeDays") === "7" ? 0.4 : q.get("activeDays") === "90" ? 1.6 : 1;
    const minLevel = Number(q.get("itemLevelMin") || 1640);
    const conditions = {
      server: q.get("server"), role: q.get("role"), className: null, activeDays: Number(q.get("activeDays") || 30),
      itemLevelMin: minLevel, itemLevelMax: q.get("itemLevelMax") ? Number(q.get("itemLevelMax")) : null,
      combatPowerMin: null, combatPowerMax: null, representativeOnly: q.get("representativeOnly") === "true",
    };
    const classes = [
      ["바드", 9120, 0.82], ["홀리나이트", 6210, 0.74], ["도화가", 5880, 0.79], ["발키리", 4120, 0.68],
      ["블래스터", 6120, 0], ["소울이터", 5410, 0], ["버서커", 5230, 0], ["슬레이어", 4980, 0], ["기상술사", 4710, 0],
      ["스카우터", 4400, 0], ["아르카나", 4210, 0], ["데빌헌터", 3990, 0], ["리퍼", 3870, 0], ["창술사", 3720, 0],
      ["워로드", 3610, 0], ["인파이터", 3400, 0], ["건슬링어", 3310, 0], ["디스트로이어", 3010, 0], ["소서리스", 2950, 0],
      ["배틀마스터", 2890, 0], ["서머너", 2610, 0], ["블레이드", 2480, 0], ["데모닉", 2360, 0], ["호크아이", 2210, 0],
      ["스트라이커", 2080, 0], ["브레이커", 1720, 0], ["환수사", 25, 0],
    ].map(([className, n, sup], i) => {
      const count = Math.max(small ? 3 : 25, Math.round(n * scale));
      const ready = count >= 30;
      const base = 3000 + (i % 7) * 40 - (sup ? 300 : 0);
      return {
        className, count, share: 0, dealers: Math.round(count * (1 - sup)), supports: Math.round(count * sup), unknownRole: 0,
        supportShare: sup ? Math.round(sup * 10000) / 100 : null,
        itemLevelMean: ready ? Math.round((1712 + (i % 5) * 3.1) * 100) / 100 : null,
        gemMeanLevel: ready ? Math.round((8.2 + (i % 4) * 0.2) * 10) / 10 : null,
        combatPower: ready ? { p10: base - 520, p25: base - 260, p50: base, p75: base + 280, p90: base + 610 } : null,
        sampleStatus: ready ? "READY" : "COLLECTING",
      };
    });
    const population = classes.reduce((a, c) => a + c.count, 0);
    for (const c of classes) c.share = Math.round((c.count / population) * 10000) / 100;
    const meta = {
      population, conditions, aggregatedAt: new Date(Date.now() - 600_000).toISOString(), snapshot: "latest", ruleVersion: "stats-v1",
      minSample: 30, sampleStatus: population >= 30 ? "READY" : "COLLECTING", populationUnit: "CHARACTER",
      coverage: { observedCharacters: population + 120, knownCharacters: population + 4000, discoveredAccounts: Math.round(population / 4) },
    };
    const view = url.pathname.slice("/api/v1/stats/".length);
    const ok = (code, data) => send({ code, message: "성공", data: { meta, ...data } });
    // 보석 레벨 분포 (api #782): 12 fixed bins summing to gemSample (93% of the sample, as the summary says).
    if (view === "gem-levels") {
      const gemSample = Math.round(population * 0.93);
      const weights = [1, 1, 1, 2, 3, 5, 8, 12, 16, 20, 18, 13];
      const sum = weights.reduce((a, w) => a + w, 0);
      const counts = weights.map((w) => Math.floor((gemSample * w) / sum));
      counts[9] += gemSample - counts.reduce((a, c) => a + c, 0);
      const bins = counts.map((count, i) => ({ from: i === 0 ? null : 4.5 + i * 0.5, to: i === 11 ? null : 5 + i * 0.5, count }));
      return ok("STATS_GEM_LEVELS_SUCCESS", { gemSample, bins });
    }
    // 레벨별 전투력 (api #784): 5-level buckets with people, ascending; under 30 → no median. Counts sum to population.
    if (view === "level-combat-power") {
      // The ends are a handful of people (no median there), the rest share the sample.
      const weights = [0, 3, 8, 14, 20, 24, 22, 17, 11, 6, 3, 0];
      const sum = weights.reduce((a, w) => a + w, 0);
      const ends = Math.min(17, population);
      const counts = weights.map((w) => Math.floor(((population - ends) * w) / sum));
      counts[0] = Math.min(12, ends);
      counts[11] = ends - counts[0];
      counts[5] += population - counts.reduce((a, c) => a + c, 0);
      const buckets = counts
        .map((count, i) => ({ from: 1660 + i * 5, to: 1665 + i * 5, count, median: count >= 30 ? 2400 + i * 95 : null }))
        .filter((b) => b.count > 0);
      return send({ code: "STATS_LEVEL_COMBAT_POWER_SUCCESS", message: "성공", data: { meta: { ...meta, population }, buckets } });
    }
    if (view === "summary") {
      const supports = classes.reduce((a, c) => a + c.supports, 0);
      const dealers = population - supports;
      return ok("STATS_SUMMARY_SUCCESS", {
        itemLevelMean: small ? 1688.4 : 1714.52, itemLevelMedian: small ? 1684.5 : 1712.5, combatPowerMedian: small ? 2610 : 3058, combatPowerP90: small ? 2990 : 3712,
        dealers, supports, unknownRole: 0, supportShare: Math.round((supports / Math.max(1, dealers + supports)) * 10000) / 100,
        gemMeanLevel: small ? 7.6 : 8.4, gemSample: Math.round(population * 0.93),
      });
    }
    if (view === "classes") {
      // 구성 (api #779): support-capable classes split by role, every other class a dealer; sums to population.
      const supportClasses = classes.filter((c) => c.supportShare != null);
      const composition = {
        dealer: classes.filter((c) => c.supportShare == null).reduce((a, c) => a + c.count, 0),
        supportClassDealer: supportClasses.reduce((a, c) => a + c.dealers, 0),
        support: supportClasses.reduce((a, c) => a + c.supports, 0),
        unknownRole: supportClasses.reduce((a, c) => a + c.unknownRole, 0),
      };
      return ok("STATS_CLASSES_SUCCESS", { rows: classes, composition });
    }
    // Best combat power (api #477, L5): the classes' spread lifted a little
    // (best ≥ current), 95% of each class has a best seen; 니나브 all short.
    if (view === "best-combat-power") {
      const best = (count, p) => {
        const ready = count >= 30 && p;
        const lift = (v) => Math.round((v + 140) * 100) / 100;
        return {
          count,
          mean: ready ? lift(p.p50 + 20) : null,
          max: ready ? lift(p.p90 + 900) : null,
          percentiles: ready ? { p10: lift(p.p10), p25: lift(p.p25), p50: lift(p.p50), p75: lift(p.p75), p90: lift(p.p90) } : null,
          sampleStatus: ready ? "READY" : "COLLECTING",
        };
      };
      const rows = classes.map((c) => ({ className: c.className, value: best(Math.round(c.count * 0.95), c.combatPower) }));
      const counted = rows.reduce((a, r) => a + r.value.count, 0);
      return ok("STATS_BEST_COMBAT_POWER_SUCCESS", {
        overall: small ? best(24, null) : best(counted, { p10: 2480, p25: 2760, p50: 3058, p75: 3340, p90: 3712 }),
        classes: rows.sort((a, b) => b.value.count - a.value.count || a.className.localeCompare(b.className, "ko")),
      });
    }
    if (view === "servers") {
      const names = ["루페온", "실리안", "아만", "아브렐슈드", "카단", "카마인", "카제로스", "니나브"];
      const weights = [0.24, 0.12, 0.14, 0.11, 0.1, 0.1, 0.13, 0.06];
      return ok("STATS_SERVERS_SUCCESS", {
        rows: names.map((serverName, i) => {
          // 니나브 stays under the sample floor so the "표본 부족" state shows.
          const count = serverName === "니나브" ? 24 : Math.round(population * weights[i]);
          return { serverName, count, share: weights[i] * 100, itemLevelMedian: 1709 + i * 1.5, combatPowerMedian: 3010 + i * 12, knownCharacters: count * 3, rosters: Math.round(count / 5), sampleStatus: count >= 30 ? "READY" : "COLLECTING" };
        }),
      });
    }
    if (view === "distribution") {
      const metric = q.get("metric");
      if (metric !== "ITEM_LEVEL" && metric !== "COMBAT_POWER") return send({ code: "INVALID_REQUEST", message: "x" }, 400);
      const width = Number(q.get("width") || (metric === "ITEM_LEVEL" ? 10 : 100));
      // 카제로스 is a wide sample (A5): 전투력 1,200 ~ 10,700 in 100s, past 40 bars.
      const wide = metric === "COMBAT_POWER" && q.get("server") === "카제로스";
      const [lo, hi, mid, sd] = metric === "ITEM_LEVEL" ? [minLevel, 1780, 1712, 25] : wide ? [1200, 10700, 5000, 1800] : [2000, 4600, 3060, 420];
      const bins = [];
      for (let from = Math.floor(lo / width) * width; from < hi; from += width) {
        const x = from + width / 2;
        bins.push({ from, to: from + width, count: Math.round(population * (width / (sd * 2.5066)) * Math.exp(-((x - mid) ** 2) / (2 * sd * sd))) });
      }
      const total = bins.reduce((a, b) => a + b.count, 0);
      let percentileOf = null;
      if (q.get("percentileOf")) {
        const value = Number(q.get("percentileOf"));
        const above = bins.filter((b) => b.from >= value).reduce((a, b) => a + b.count, 0);
        const rank = Math.max(1, above);
        const top = Math.round((rank / total) * 10000) / 100;
        const tier = top <= 1 ? "TOP1" : top <= 5 ? "TOP5" : top <= 10 ? "TOP10" : top <= 25 ? "TOP25" : top <= 50 ? "TOP50" : "REST";
        percentileOf = { value, rank, total, topPercent: top, tier };
      }
      return ok("STATS_DISTRIBUTION_SUCCESS", { metric, width, bins: bins.filter((b) => b.count > 0), percentileOf });
    }
    return send({ code: "INVALID_REQUEST", message: "x" }, 400);
  }
  return NEXT;
}

/** Segment 'guildsRankings' of the mock's handler (moved as is from tests/mock-backend.mjs). */
export async function guildsRankings({ url, send }) {
  // Roster ranking (backend #298): three rosters, the last one short of six
  // characters (usedCharacters 4 of 4), values by basis and aggregate.
  // Guild tab (api #472, L36·K28·M10): 합성길드 has 12 members seen in 30 days
  // (7 days 6, 90 days 14, the 상세 character among them), 작은길드 is SMALL
  // (3), any other guild has none seen (404).
  {
    const guildPath = /^\/api\/v1\/guilds\/([^/]+)\/([^/]+)$/.exec(url.pathname);
    if (guildPath && guildPath[1] !== "popular") {
      const serverName = decodeURIComponent(guildPath[1]);
      const guildName = decodeURIComponent(guildPath[2]);
      const days = Number(url.searchParams.get("activeDays") || 30);
      const size = guildName === "합성길드" ? (days === 7 ? 6 : days === 90 ? 14 : 12) : guildName === "작은길드" ? 3 : 0;
      if (!size) return send({ code: "STATS_GUILD_NOT_OBSERVED", message: "", data: null }, 404);
      const classes = ["바드", "블레이드", "버서커", "소서리스", "건슬링어", "홀리나이트"];
      const grades = ["길드장", "부길드장", "길드원"];
      const members = Array.from({ length: size }, (_, i) => ({
        characterName: i === 0 ? "상세" : `합성길드원${i}`,
        className: classes[i % classes.length],
        itemLevel: Math.round((1745 - i * 7.5) * 100) / 100,
        combatPower: i % 4 === 3 ? null : Math.round((2420 - i * 61.3) * 100) / 100,
        guildMemberGrade: i === 0 ? "길드장" : i < 3 ? "부길드장" : i === size - 1 ? null : grades[2],
        observedAt: new Date(Date.UTC(2026, 9, 13 - (i % 5), 3, 0)).toISOString(),
        // api #494: one roster of three (the 상세 character's), one of two, the
        // rest alone; the last one's roster is not known.
        rosterGroup: i < 3 ? 1 : i < 5 ? 2 : i === size - 1 ? null : i - 2,
      }));
      const levels = members.map((m) => m.itemLevel).sort((a, b) => a - b);
      const powers = members.map((m) => m.combatPower).filter((v) => v != null).sort((a, b) => a - b);
      const avg = (list) => Math.round((list.reduce((a, b) => a + b, 0) / list.length) * 100) / 100;
      const median = (list) => {
        const mid = Math.floor(list.length / 2);
        return Math.round((list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2) * 100) / 100;
      };
      const bins = (list, width) => {
        const out = new Map();
        for (const v of list) {
          const from = Math.floor(v / width) * width;
          out.set(from, (out.get(from) ?? 0) + 1);
        }
        return [...out.entries()].sort((a, b) => a[0] - b[0]).map(([from, count]) => ({ from, count }));
      };
      const counts = new Map();
      for (const m of members) counts.set(m.className, (counts.get(m.className) ?? 0) + 1);
      return send({
        code: "GUILD_DETAIL_SUCCESS",
        message: "ok",
        data: {
          meta: {
            memberCount: size, sampleStatus: size < 5 ? "SMALL" : "READY", minMembers: 5, activeDays: days,
            aggregatedAt: new Date(Date.now() - 600_000).toISOString(), ruleVersion: "guild-detail-v1",
          },
          serverName,
          guildName,
          summary: {
            itemLevelAvg: avg(levels), itemLevelMedian: median(levels), itemLevelMax: levels.at(-1), itemLevelMin: levels[0],
            combatPowerAvg: powers.length ? avg(powers) : null, combatPowerMedian: powers.length ? median(powers) : null,
            combatPowerCount: powers.length,
          },
          classes: [...counts.entries()]
            .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ko"))
            .map(([className, count]) => ({ className, count, share: Math.round((count / size) * 10000) / 100 })),
          itemLevelBins: bins(levels, 10),
          combatPowerBins: bins(powers, 100),
          members,
        },
      });
    }
  }
  // Guild ranking (api #302): guilds of observed members; 아만 differs so a
  // server change brings other rows (A7 table widths).
  if (url.pathname === "/api/v1/rankings/guilds") {
    const server = url.searchParams.get("server");
    // Name search (api #466): matching rows keep their overall rank; "빠진" matches
    // two guilds left out for too few members seen.
    const guild = url.searchParams.get("guild");
    // CP_AVG (api #589): the item level 1750+ members' combat power average; a
    // guild with none of them (작은길드, 짧은길드) is null, last, sharing the last rank.
    const sort = url.searchParams.get("sort") ?? "AVG";
    const guilds = (server === "아만"
      ? [["합성길드아만", "아만", 9, 1702.35, 8, 3010.5, 4, 3105.2], ["짧은길드", "아만", 6, 1688, 0, null, 0, null]]
      : [["합성길드", "루페온", 24, 1731.12, 20, 3180.29, 15, 3402.18], ["두번째길드", "루페온", 12, 1712.5, 12, 3050.4, 8, 3221.6], ["작은길드", "카단", 5, 1690.4, 2, 2890.75, 0, null]]
    ).map(([guildName, serverName, memberCount, avg, cpCount, cpAvg, topCount, topAvg]) => ({
      serverName, guildName, memberCount,
      itemLevelAvg: avg,
      itemLevelSum: Math.round(avg * memberCount * 100) / 100,
      combatPowerAvg: cpAvg, combatPowerCount: cpCount,
      combatPowerAvgTop: topAvg, combatPowerTopCount: topCount,
      combatPowerTotal: cpAvg == null ? null : Math.round(cpAvg * cpCount * 100) / 100,
    }));
    const value = (row) =>
      ({ AVG: row.itemLevelAvg, SUM: row.itemLevelSum, CP_AVG: row.combatPowerAvgTop, CP_SUM: row.combatPowerTotal })[sort] ?? null;
    guilds.sort((a, b) => (value(b) ?? -Infinity) - (value(a) ?? -Infinity));
    const valued = guilds.filter((row) => value(row) != null).length;
    return send({
      code: "GUILD_RANKING_SUCCESS",
      message: "ok",
      data: {
        meta: {
          population: server === "아만" ? 12 : 318,
          conditions: { server, role: null, className: null, activeDays: 30, itemLevelMin: 1640, itemLevelMax: null, combatPowerMin: null, combatPowerMax: null, representativeOnly: false },
          aggregatedAt: "2026-10-11T07:00:00Z",
          snapshot: "latest",
          ruleVersion: "stats-v1",
          minSample: 30,
          sampleStatus: server === "아만" ? "COLLECTING" : "READY",
          coverage: { observedCharacters: 4200, knownCharacters: 5100, discoveredAccounts: 900 },
          populationUnit: "GUILD",
        },
        sort, page: 1, size: 50, minMembers: 5, excludedGuilds: server === "아만" ? 3 : 41,
        ...(guild
          ? {
              matchCount: guilds.filter((row) => row.guildName.toLowerCase().includes(guild.toLowerCase())).length,
              excludedMatches: guild === "빠진" ? 2 : 0,
            }
          : { matchCount: null, excludedMatches: null }),
        rows: guilds
          .map((row, i) => ({ rank: value(row) == null ? valued + 1 : i + 1, ...row }))
          .filter((row) => !guild || row.guildName.toLowerCase().includes(guild.toLowerCase()))
          // One page holds every guild here: a later page is empty.
          .filter(() => Number(url.searchParams.get("page") ?? 1) <= 1),
      },
    });
  }
  // 휘장 장착 (api #697 · #1291; made-up icon addresses on the official host): 5 listed 휘장 over the 5-wearer
  // minimum, the small ones on the hidden line; 아만 is a short sample (COLLECTING, shares still sent); 니나브 has none.
  // api #1343: every stats filter applies (a role counts its share of the characters; the rest are echoed, as the api's
  // conditions) and the answer says so in appliedFilters. 카마인 is an api before it: the server and the window only, the
  // other filters ignored, no appliedFilters, and the level the api echoes anyway (its default 1,640, never applied).
  if (url.pathname === "/api/v1/emblems/equipped") {
    const server = url.searchParams.get("server");
    const days = Number(url.searchParams.get("activeDays") ?? 30);
    const older = server === "카마인";
    const p = (key) => (older || url.searchParams.get(key) == null ? null : Number(url.searchParams.get(key)));
    const role = older ? null : url.searchParams.get("role");
    const scale = role === "SUPPORT" ? 0.25 : role === "DEALER" ? 0.75 : 1;
    const conditions = {
      server,
      role,
      className: null,
      activeDays: days,
      itemLevelMin: p("itemLevelMin") ?? 1640,
      itemLevelMax: p("itemLevelMax"),
      combatPowerMin: p("combatPowerMin"),
      combatPowerMax: p("combatPowerMax"),
      representativeOnly: !older && url.searchParams.get("representativeOnly") === "true",
    };
    const applied = older
      ? {}
      : { appliedFilters: ["server", "role", "className", "activeDays", "itemLevelMin", "itemLevelMax", "combatPowerMin", "combatPowerMax", "representativeOnly"] };
    const population = Math.round((server === "니나브" ? 0 : server === "아만" ? 24 : days === 7 ? 640 : 1200) * scale);
    const icon = (n) => `https://cdn-lostark.game.onstove.com/efui_iconatlas/emblem/emblem_${String(n).padStart(2, "0")}.png`;
    // 카단: an api before #1291 (every 휘장, one worn by 2, no hidden · limit · minCell): the web fails closed.
    if (server === "카단")
      return send({
        code: "TITLE_EQUIP_SUCCESS",
        message: "ok",
        data: {
          meta: {
            population: 800,
            conditions: { server, role: null, className: null, activeDays: days, itemLevelMin: 1640, itemLevelMax: null, combatPowerMin: null, combatPowerMax: null, representativeOnly: false },
            aggregatedAt: "2026-10-11T07:00:00Z",
            snapshot: "latest",
            ruleVersion: "stats-v1",
            minSample: 30,
            sampleStatus: "READY",
            coverage: { observedCharacters: 800, knownCharacters: 800, discoveredAccounts: 800 },
            populationUnit: "CHARACTER",
          },
          withoutEmblem: 160,
          emblems: [300, 90, 2].map((n, i) => ({ iconUrl: icon(i + 1), characters: n, percent: Math.round((n / 800) * 10000) / 100 })),
        },
      });
    // As the api: a 휘장 worn by fewer than minCell (5) after the role cut is not listed; its wearers join the hidden line
    // (role=SUPPORT leaves 3 on the 5th 휘장, and 2 and 2 on 아만).
    const scaled = (server === "니나브" ? [] : server === "아만" ? [9, 6] : [520, 310, 144, 61, 12]).map((n) => Math.round(n * scale));
    const wearers = scaled.filter((n) => n >= 5);
    const folded = scaled.filter((n) => n < 5).reduce((sum, n) => sum + n, 0);
    const hiddenCount = population ? Math.round(7 * scale) + folded : 0;
    const pct = (n) => (population ? Math.round((n / population) * 10000) / 100 : null);
    return send({
      code: "TITLE_EQUIP_SUCCESS",
      message: "ok",
      data: {
        meta: {
          population,
          conditions,
          aggregatedAt: "2026-10-11T07:00:00Z",
          snapshot: "latest",
          ruleVersion: "stats-v1",
          minSample: 30,
          sampleStatus: population >= 30 ? "READY" : "COLLECTING",
          coverage: { observedCharacters: population, knownCharacters: population, discoveredAccounts: population },
          populationUnit: "CHARACTER",
        },
        withoutEmblem: population ? Math.round(population * 0.2) : 0,
        emblems: wearers.map((n, i) => ({ iconUrl: icon(i + 1), characters: n, percent: pct(n) })),
        hidden: { characters: hiddenCount, percent: population ? pct(hiddenCount) : null },
        limit: 20,
        minCell: 5,
        ...applied,
      },
    });
  }
  // Title equip shares (api #314): the roster title names of the 상세 mock,
  // fewer rosters on 아만 (a small sample there).
  // Stored days of the title shares (칭호 contract v1.1): newest first.
  if (url.pathname === "/api/v1/titles/equipped/dates")
    return send({ code: "TITLE_EQUIP_DATES_SUCCESS", message: "ok", data: { dates: ["2026-11-09", "2026-11-08", "2026-11-07"] } });
  if (url.pathname === "/api/v1/titles/equipped") {
    const server = url.searchParams.get("server");
    const date = url.searchParams.get("date");
    // v1.2: a stored day is per server (or all) and 30 days only; a day with no record is 404.
    if (date && (url.searchParams.get("activeDays") ?? "30") !== "30")
      return send({ code: "INVALID_REQUEST", message: "date goes with 30 days only", data: null }, 400);
    if (date && !["2026-11-09", "2026-11-08", "2026-11-07"].includes(date))
      return send({ code: "TITLE_SNAPSHOT_NOT_FOUND", message: "no snapshot", data: null }, 404);
    const population = server === "아만" ? 24 : 1240;
    // api #1343: the server and the window, said in appliedFilters; 카마인 is an api before it (no such field). Both echo
    // the api's default level (1,640) in the conditions though it never applies here (rosters, not characters).
    const applied = server === "카마인" ? {} : { appliedFilters: ["server", "activeDays"] };
    // Older days hold fewer rosters (a small, steady rise to today).
    const back = date ? ["2026-11-09", "2026-11-08", "2026-11-07"].indexOf(date) + 1 : 0;
    // Grade, variant parent and 획득 조건 as in the title table's public draft (11-08,
    // text copied exactly); null = not in it. The table names variants only by a
    // sub-row label, so the variant here carries no 획득 조건 of its own.
    const catalog = {
      "빛을 꺼트리는 자": ["희귀", null, "카멘을 처치한다"],
      "별을 제패한 자": ["전설", null, "카멘을 처치한다"],
      "뇌전의 군주": ["전설", null, "카제로스 레이드 익스트림 3막을 나이트메어 난이도로 처음 클리어한다"],
      "뇌전의 군주 (첫 주 클리어)": ["전설", "뇌전의 군주", null],
      "심연의 끝을 마주한 자": ["유물", null, "익스트림 3막과 종막을 나이트메어 난이도로 모두 클리어한다(업적 보상)"],
      "카제로스 The 1st": ["고대", null, "카제로스 The FIRST 이벤트 1위 공격대"],
    };
    const rows = [
      ["빛을 꺼트리는 자", 400],
      ["에키드나를 쓰러뜨린 자", 310],
      ["뇌전의 군주", 96],
      ["뇌전의 군주 (첫 주 클리어)", 18],
      ["심연의 끝을 마주한 자", 41],
      ["별을 제패한 자", 12],
      ["카제로스 The 1st", 8],
      ["합성 칭호", 0],
    ]
      .map(([title, n]) => ({ title, equippedRosters: Math.max(0, (server === "아만" ? Math.round(n / 50) : n) - back * Math.round(n / 20)) }))
      .map((row) => ({ ...row, equippedPercent: Math.round((row.equippedRosters / population) * 10000) / 100 }))
      .map((row) => {
        const [grade, parentTitle, condition] = catalog[row.title] ?? [null, null, null];
        return { ...row, grade, parentTitle, condition };
      })
      // api #697: ever seen wearing it (a lower bound of owning it); under 30
      // characters the sample is not ready (별을 제패한 자 here).
      .map((row) => {
        const observedRosters = Math.round(row.equippedRosters * 1.2);
        return {
          ...row,
          observedRosters,
          observedPercent: Math.round((observedRosters / population) * 10000) / 100,
          newRosters30d: Math.round(observedRosters / 10),
          observedCharacters: observedRosters,
          sampleReady: observedRosters >= 30,
        };
      })
      .filter((row) => row.equippedRosters > 0);
    return send({
      code: "TITLE_EQUIP_SUCCESS",
      message: "ok",
      data: {
        meta: {
          population,
          conditions: { server, role: null, className: null, activeDays: Number(url.searchParams.get("activeDays") ?? 30), itemLevelMin: 1640, itemLevelMax: null, combatPowerMin: null, combatPowerMax: null, representativeOnly: false },
          aggregatedAt: "2026-10-11T07:00:00Z",
          snapshot: "latest",
          ruleVersion: "stats-v1",
          minSample: 30,
          sampleStatus: population < 30 ? "COLLECTING" : "READY",
          coverage: { observedCharacters: 5200, knownCharacters: 6100, discoveredAccounts: population },
          populationUnit: "ROSTER",
        },
        title: url.searchParams.get("title"),
        snapshotDate: date,
        titles: rows,
        ...applied,
      },
    });
  }
  if (url.pathname === "/api/v1/rankings/rosters") {
    const basis = url.searchParams.get("basis") ?? "ITEM_LEVEL";
    const aggregate = url.searchParams.get("aggregate") ?? "TOP6_AVG";
    const base = basis === "COMBAT_POWER" ? 3200 : 1720;
    const rosters = [
      ["합성원정대", "루페온", "바드", 8, 0],
      ["상세", "루페온", "블래스터", 7, -40],
      ["작은원정대", "아만", "블레이드", 4, -90],
      // A big roster last (QA 10-17, A37): '6 / 30명' is the widest 인원 a top-6 aggregate shows.
      ["큰원정대", "카단", "소서리스", 30, -120],
    ];
    const rows = rosters.map(([name, server, cls, count, delta], i) => {
      const members = Array.from({ length: count }, (_, k) => ({
        characterName: k === 0 ? name : `${name}${k + 1}`,
        className: k === 0 ? cls : "버서커",
        value: Math.round((base + delta - k * 12) * 100) / 100,
      }));
      const used = aggregate === "ALL_AVG" ? count : Math.min(6, count);
      const top = members.slice(0, used).map((m) => m.value);
      const sum = top.reduce((a, b) => a + b, 0);
      return {
        rank: i + 1,
        serverName: server,
        characterName: name,
        imageUrl: "https://cdn-lostark.game.onstove.com/armory/5/1f61ab26ba20544608685989f1c415e19ae64e362888e9766b76dd2cb54540d5.jpg",
        className: cls,
        itemLevel: 1720 + delta,
        combatPower: 3200 + delta,
        characterCount: count,
        usedCharacters: used,
        value: Math.round((aggregate === "TOP6_SUM" ? sum : sum / used) * 100) / 100,
        composition: members.slice(0, used),
      };
    });
    return send({
      code: "ROSTER_RANKING_SUCCESS",
      message: "ok",
      data: {
        meta: {
          population: 1240,
          conditions: { server: url.searchParams.get("server"), role: null, className: null, activeDays: 30, itemLevelMin: 1640, itemLevelMax: null, combatPowerMin: null, combatPowerMax: null, representativeOnly: false },
          aggregatedAt: "2026-10-11T07:00:00Z",
          snapshot: "latest",
          ruleVersion: "stats-v1",
          minSample: 30,
          sampleStatus: "READY",
          coverage: { observedCharacters: 6200, knownCharacters: 7400, discoveredAccounts: 1240 },
          populationUnit: "ROSTER",
        },
        basis,
        aggregate,
        page: 1,
        size: 50,
        excludedRosters: 2,
        rows,
      },
    });
  }
  // Collectible ranking (backend #295/#304, K33): three rosters; unit=CHARACTER
  // lists each 상세 roster character with the roster value.
  if (url.pathname === "/api/v1/rankings/collectibles") {
    const unit = url.searchParams.get("unit") ?? "ROSTER";
    const kinds = (done) => [
      { type: "모코코 씨앗", point: done ? 1569 : 1402, maxPoint: 1569 },
      { type: "섬의 마음", point: done ? 100 : 87, maxPoint: 100 },
      { type: "거인의 심장", point: 15, maxPoint: 15 },
    ];
    const roster = (rank, characterName, serverName, className, itemLevel, characterCount, done) => {
      const types = kinds(done);
      const point = types.reduce((a, t) => a + t.point, 0);
      const maxPoint = types.reduce((a, t) => a + t.maxPoint, 0);
      return { rank, serverName, characterName, className, imageUrl: "https://cdn-lostark.game.onstove.com/armory/5/1f61ab26ba20544608685989f1c415e19ae64e362888e9766b76dd2cb54540d5.jpg", itemLevel, characterCount, progressPercent: Math.round((point / maxPoint) * 10000) / 100, point, maxPoint, observedAt: "2026-10-11T07:00:00Z", types };
    };
    const rosters = [roster(1, "합성원정대", "루페온", "바드", 1740, 8, true), roster(2, "상세", "아만", "블래스터", 1780.83, 7, false), roster(3, "작은원정대", "아만", "블레이드", 1690, 4, false)];
    const rows = unit === "CHARACTER" ? [rosters[1], { ...rosters[1], characterName: "상세서포터", className: "바드", itemLevel: 1712.5 }] : rosters;
    return send({
      code: "COLLECTIBLE_RANKING_SUCCESS",
      message: "ok",
      data: {
        meta: {
          population: unit === "CHARACTER" ? 4210 : 1240,
          conditions: { server: url.searchParams.get("server"), role: null, className: null, activeDays: Number(url.searchParams.get("activeDays") ?? 30), itemLevelMin: 1640, itemLevelMax: null, combatPowerMin: null, combatPowerMax: null, representativeOnly: false },
          aggregatedAt: "2026-10-11T07:00:00Z",
          snapshot: "latest",
          ruleVersion: "stats-v1",
          minSample: 30,
          sampleStatus: "READY",
          coverage: { observedCharacters: 6200, knownCharacters: 7400, discoveredAccounts: 1240 },
          populationUnit: unit,
        },
        unit,
        page: 1,
        size: 50,
        rows,
      },
    });
  }
  return NEXT;
}
