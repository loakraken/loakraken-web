// Synthetic backend for e2e: character (split from tests/mock-backend.mjs, web mock split 12-01).
import { readFileSync } from "node:fs";
import { STAGGER_MANY, STAGGER_MISSING, STAGGER_OLD, held, rankAsks, read, receiptCalls, receiptFill, staggerSkills } from "./state.mjs";
import { ROLE_ROSTER } from "./gear.mjs";
import { NEXT } from "./next.mjs";

/** Segment 'characterRoster' of the mock's handler (moved as is from tests/mock-backend.mjs). */
export async function characterRoster({ req, url, send }) {
  // Roster combat power (L19): records only; 원정대전투력 has two without a
  // record, the refill (POST, ~1.5 s) fills them and starts the cooldown.
  if (url.pathname.startsWith("/api/v1/characters/roster-combat-power")) {
    const who = url.searchParams.get("characterName") ?? "";
    const now = Date.now();
    const at = (hours) => new Date(now - hours * 3_600_000).toISOString();
    // best: the highest combat power seen (backend #463), at least the current one.
    const row = (characterName, className, itemLevel, combatPower, hours, best = combatPower) => ({
      characterName, serverName: "아만", className, itemLevel, combatPower,
      combatPowerObservedAt: combatPower == null ? null : at(hours),
      bestCombatPower: best,
    });
    const filled = req.method === "POST";
    // 원정대개편전 (api #1325, 2부 day): the same roster, 전투력셋 holding only a record from before the rework
    // (previousEra, no value) until the refill reads it; the other rows carry no field (an api before #1325).
    const roster = who === "원정대전투력" || who === "전투력쿨다운" || who === "원정대개편전";
    const items = roster
      ? [
          row(who, "블래스터", 1780.83, 3180.29, 3.5, 3401.52),
          row("전투력둘", "바드", 1750, 2012.4, 26),
          row("전투력셋", "버서커", 1720, filled ? 2650.1 : null, 0),
          row("전투력넷", "소서리스", 1700, 2890.75, 50),
          row("전투력다섯", "도화가", 1680, filled ? 1500 : null, 0),
        ]
      : [{ ...row("원정대캐릭터", "바드", 1650, 2345.67, 5), serverName: "카단" }];
    if (who === "원정대개편전") items[2] = { ...items[2], previousEra: !filled };
    const missingCount = items.filter((item) => item.combatPower == null).length;
    if (url.pathname.endsWith("/refresh") && filled) {
      if (who === "전투력쿨다운")
        return send({ code: "ROSTER_REFRESH_COOLDOWN", message: "private" }, 429, { "Retry-After": "420" });
      await new Promise((resolve) => setTimeout(resolve, 1500));
      return send({
        code: "CHARACTER_ROSTER_COMBAT_POWER_REFRESH_SUCCESS",
        message: "성공",
        data: { items, fetched: 2, remaining: 0, refreshAvailableAt: new Date(now + 600_000).toISOString() },
      });
    }
    if (url.pathname.endsWith("/roster-combat-power"))
      return send({
        code: "CHARACTER_ROSTER_COMBAT_POWER_SUCCESS",
        message: "성공",
        data: { items, missingCount, refreshAvailableAt: null },
      });
  }
  // Public summary (api #177, cache only): 공개요약 is indexable; 미기록요약 and
  // 정지저장 (a processing-stop character found only in stored records) both
  // answer 404 CHARACTER_NOT_CACHED; 발견만 (roster list only, no combat power)
  // and 정지캐시 (processing-stop, live cache) come back not indexable.
  if (url.pathname === "/api/v1/characters/public-summary") {
    const who = url.searchParams.get("characterName") ?? "";
    if (who === "미기록요약" || who === "정지저장")
      return send({ code: "CHARACTER_NOT_CACHED", message: "private" }, 404);
    const indexable = !/^(발견만|정지캐시)/.test(who);
    return send({
      code: "CHARACTER_PUBLIC_SUMMARY_SUCCESS",
      message: "ok",
      data: {
        characterName: who, serverName: "아만", className: "블레이드", characterLevel: 70, itemLevel: 1770,
        combatPower: who.startsWith("발견만") ? null : 4000, arkPassiveTitle: "버스트",
        observedAt: "2026-10-12T03:00:00Z", dataSource: "STORED_OBSERVATION", indexable,
      },
    });
  }
  if (url.pathname === "/api/v1/characters/siblings") {
    const who = url.searchParams.get("characterName");
    if (who === "원정대오류") return send({ code: "LOST_ARK_API_ERROR" }, 502);
    // 원정대조금늦음*: late (after the page's 150ms wait, inside the server's 1s cap): held until the test sees the page out
    // without it (POST /__release?key=siblings:<name>) or 900ms, so the tab takes the server's answer (web #2472 review P3).
    if (who.startsWith("원정대조금늦음")) await held(`siblings:${who}`, 900);
    const now = Date.now();
    const base = JSON.parse(readFileSync(new URL("../siblings-fixtures/character-siblings.json", import.meta.url), "utf8"));
    base.data.characterName = who;
    // L19: the same five as the roster-combat-power records.
    if (who === "원정대전투력" || who === "전투력쿨다운" || who === "원정대개편전")
      base.data.siblings = [
        [who, "블래스터", 1780.83],
        ["전투력둘", "바드", 1750],
        ["전투력셋", "버서커", 1720],
        ["전투력넷", "소서리스", 1700],
        ["전투력다섯", "도화가", 1680],
      ].map(([characterName, className, itemLevel]) => ({ characterName, serverName: "아만", className, characterLevel: 70, itemLevel }));
    // 주간 획득 골드 (M7): six on 아만 at the reference roster's levels, one
    // more below them and one on another server, neither of which counts.
    else if (who === "주간골드")
      base.data.siblings = [
        [who, 1770],
        ["주간골드둘", 1725],
        ["주간골드셋", 1705],
        ["주간골드넷", 1585],
        ["주간골드다섯", 1580],
        ["주간골드여섯", 1560],
        ["주간골드일곱", 1500],
      ]
        .map(([characterName, itemLevel]) => ({ characterName, serverName: "아만", className: "블레이드", characterLevel: 70, itemLevel }))
        .concat({ characterName: "주간골드다른서버", serverName: "루페온", className: "바드", characterLevel: 70, itemLevel: 1780 });
    // X4 (a) (web #1975): one character per 지옥 key level, one between two levels, one below the lowest.
    else if (who === "지옥원정대")
      base.data.siblings = [
        ["지옥원정대", "블래스터", 1712.5],
        ["지옥둘", "바드", 1760.83],
        ["지옥셋", "버서커", 1745],
        ["지옥넷", "소서리스", 1650],
        ["지옥다섯", "도화가", 1600],
      ].map(([characterName, className, itemLevel]) => ({ characterName, serverName: "아만", className, characterLevel: 70, itemLevel }));
    // Row 13: a roster on two servers (the siblings answer sends each character's server): the asked character's
    // server first though the other server has the highest item level.
    else if (who === "지옥두서버")
      base.data.siblings = [
        ["지옥두서버", "아만", "블래스터", 1712.5],
        ["아만둘", "아만", "바드", 1650],
        ["루페온하나", "루페온", "버서커", 1760.83],
        ["루페온둘", "루페온", "소서리스", 1745],
      ].map(([characterName, serverName, className, itemLevel]) => ({ characterName, serverName, className, characterLevel: 70, itemLevel }));
    // #1976 P3: one member breaks the name rule (a space); the rest are real-shaped names (12 Hangul, digits, mixed
    // case) and stay. '지옥모두나쁨': every member breaks a rule.
    else if (who === "지옥섞임")
      base.data.siblings = [
        ["지옥섞임", "블래스터", 1712.5],
        ["가나다라마바사아자차카타", "바드", 1745],
        ["Ab12Cd", "버서커", 1700],
        ["지옥99", "소서리스", 1650],
        ["나쁜 이름", "도화가", 1760],
      ].map(([characterName, className, itemLevel]) => ({ characterName, serverName: "아만", className, characterLevel: 70, itemLevel }));
    else if (who === "역할원정대") base.data.siblings = ROLE_ROSTER(who);
    else if (who === "역할딜러만") base.data.siblings = ROLE_ROSTER(who).map((s) => ({ ...s, position: "DEALER" }));
    else if (who === "지옥모두나쁨")
      base.data.siblings = [
        { characterName: "나쁜 이름", serverName: "아만", className: "바드", characterLevel: 70, itemLevel: 1700 },
        { characterName: "또<나쁨>", serverName: "아만", className: "바드", characterLevel: 70, itemLevel: 1700 },
      ];
    else base.data.siblings = [
      { characterName: who, serverName: "아만", className: "블래스터", characterLevel: 70, itemLevel: 1780.83 },
      { characterName: "합성원정대", serverName: "아만", className: "바드", characterLevel: 70, itemLevel: 1720 },
      { characterName: "합성부캐", serverName: "루페온", className: "버서커", characterLevel: 60, itemLevel: 1640 },
    ];
    base.data.fetchedAt = new Date(now - 60_000).toISOString();
    base.data.refreshAvailableAt = new Date(now + 240_000).toISOString();
    return send(base);
  }
  if (url.pathname === "/api/v1/characters/history") {
    const who = url.searchParams.get("characterName");
    if (who === "기록끔") return send({ code: "CHARACTER_HISTORY_DISABLED" }, 503);
    const day = 86_400_000;
    const start = Date.now() - 40 * day;
    // '기록하나' (PM 총괄 12-02): one record only (seen once, nothing changed since): the note in place of each chart.
    const values =
      who === "기록없음" ? [] : who === "기록하나" ? [[1780.83, 3180.29, 364]] : [[1740, 2600, 350], [1750, 2780, 352], [1765, 2950, 358], [1780.83, 3180.29, 364]];
    const points = values.map(([itemLevel, combatPower, expeditionLevel], i) => ({
      observedAt: new Date(start + i * 12 * day).toISOString(),
      lastConfirmedAt: new Date(start + i * 12 * day + (i === values.length - 1 ? 4 * day : day)).toISOString(),
      className: "블래스터", characterLevel: 70, itemLevel, combatPower, expeditionLevel,
    }));
    return send({ code: "CHARACTER_HISTORY_SUCCESS", message: "성공", data: { characterName: who, serverName: url.searchParams.get("serverName"), points, era: 1 } });
  }
  // 순위 기록 (api #1307): built days only, date-ascending, KST days ending today. '기록없음' (new / excluded /
  // unknown: the same 200 with no points), '기록하나' (one day), '순위기록오류' (503). Everyone else: 35 days with
  // two days missing (12 and 25 days ago: no snapshot), ranks going up over the window; 아이템 레벨 its own numbers.
  if (url.pathname === "/api/v1/characters/rank-history") {
    const who = url.searchParams.get("characterName");
    const metric = url.searchParams.get("metric") || "COMBAT_POWER";
    if (!["COMBAT_POWER", "ITEM_LEVEL"].includes(metric) || !who || !url.searchParams.get("serverName"))
      return send({ code: "INVALID_REQUEST", message: "bad" }, 400);
    if (who === "순위기록오류") return send({ code: "STATS_UNAVAILABLE", message: "unavailable" }, 503);
    const kstDay = (back) => new Date(Date.now() + 9 * 3_600_000 - back * 86_400_000).toISOString().slice(0, 10);
    const il = metric === "ITEM_LEVEL";
    const days = who === "기록없음" ? [] : who === "기록하나" ? [0] : Array.from({ length: 35 }, (_, i) => 34 - i).filter((back) => back !== 12 && back !== 25);
    const points = days.map((back) => ({
      date: kstDay(back),
      rankAll: (il ? 1800 : 1500) + back * 37,
      rankServer: (il ? 160 : 120) + back * 4,
      rankClass: (il ? 70 : 42) + back * 2,
    }));
    return send({ code: "CHARACTER_RANK_HISTORY_SUCCESS", message: "성공", data: { metric, days: 35, points, era: 1 } });
  }
  // Name autocomplete (backend #372): names starting with q, item level order, max 8.
  if (url.pathname === "/api/v1/characters/suggest") {
    const q = (url.searchParams.get("q") ?? "").trim();
    const known = [
      { characterName: "상세", serverName: "아만", className: "블래스터", itemLevel: 1780.83, characterImage: null },
      { characterName: "상세서포터", serverName: "루페온", className: "바드", itemLevel: 1712.5, characterImage: null },
      { characterName: "상수", serverName: "카단", className: "버서커", itemLevel: 1690, characterImage: null },
    ];
    const items = q.length < 1 ? [] : known.filter((c) => c.characterName.startsWith(q)).slice(0, 8);
    return send({ code: "CHARACTER_SUGGEST_SUCCESS", message: "ok", data: { items } });
  }
  // Popular guilds (api #467, M21): rank, server and guild only. 24h has 10
  // guilds on two servers, 7d four; 니나브 is still collecting.
  if (url.pathname === "/api/v1/guilds/popular") {
    const period = url.searchParams.get("period") || "24h";
    const server = url.searchParams.get("server");
    // The 10th: a guild name as long as the game allows (12), so a row that must stay one line is in the list (#2593).
    const all = Array.from({ length: period === "7d" ? 4 : 10 }, (_, i) => ({
      serverName: i % 2 ? "카단" : "아만",
      guildName: i === 9 ? "가나다라마바사아자차카타" : `인기길드${i + 1}`,
    }));
    const collecting = server === "니나브";
    const items = collecting ? [] : all.filter((g) => !server || g.serverName === server).map((g, i) => ({ rank: i + 1, ...g }));
    return send({
      code: "GUILD_POPULAR_SUCCESS",
      message: "성공",
      data: {
        period,
        aggregatedAt: new Date().toISOString(),
        sampleStatus: collecting ? "COLLECTING" : "READY",
        ruleVersion: "popular-guild-v1",
        items,
      },
    });
  }
  if (url.pathname === "/api/v1/characters/popular") {
    // Backend F-10 sample; 7d shows the collecting state.
    const body = JSON.parse(readFileSync(new URL("../popular-fixtures/characters-popular.json", import.meta.url), "utf8"));
    const period = url.searchParams.get("period") || "24h";
    body.data.period = period;
    body.data.aggregatedAt = new Date().toISOString();
    // 10 rows, as the backend gives (its sample has 4): the sample's rows, then more under new names. Heights measured on
    // the sample's 4 rows were far under the real card (#2593). The 10th has the longest name (12) and server · class
    // label the game has, so a row that must stay one line is in the list.
    const sample = body.data.items;
    body.data.items = Array.from({ length: 10 }, (_, i) =>
      i < sample.length
        ? sample[i]
        : i === 9
          ? { rank: 10, characterName: "가나다라마바사아자차카타", serverName: "아브렐슈드", className: "가디언나이트", itemLevel: 1780.83 }
          : { ...sample[sample.length - 1], rank: i + 1, characterName: `인기${String.fromCharCode(72 + i - sample.length)}` },
    );
    if (period === "7d") Object.assign(body.data, { sampleStatus: "COLLECTING", items: [] });
    return send(body);
  }
  if (url.pathname === "/api/v1/characters/card-collection") {
    // Backend F-6 samples; card art swapped for official legend card icons.
    const who = url.searchParams.get("characterName");
    // 기록한도: this visitor's share is used up for the card record (contract 429 CLIENT_RATE_LIMITED).
    if (who === "기록한도") return send({ code: "CLIENT_RATE_LIMITED", message: "rate limited" }, 429, { "Retry-After": "30" });
    // 카드늦음: slower than the page's 1s wait, so the records arrive after the first paint.
    if (who === "카드늦음") await new Promise((resolve) => setTimeout(resolve, 1500));
    // 카드조금늦음*: late, after the page's 150ms wait but inside the server's 1s cap: held until the test sees the page out
    // without it (POST /__release?key=cards:<name>) or 900ms, so the panel takes the server's answer (web #2472 review P3).
    if (who.startsWith("카드조금늦음")) await held(`cards:${who}`, 900);
    const kind = who === "기록없음" || who === "희소" ? "empty" : who === "상세서포터" ? "supporter" : "dealer";
    const body = JSON.parse(readFileSync(new URL(`../card-fixtures/card-collection-${kind}.json`, import.meta.url), "utf8"));
    body.data.characterName = who;
    body.data.cards.forEach((card, i) => {
      card.icon = `https://cdn-lostark.game.onstove.com/efui_iconatlas/card_legend/card_legend_0${i % 3}_${i % 8}.png`;
    });
    return send(body);
  }
  return NEXT;
}

/** Segment 'characterRank' of the mock's handler (moved as is from tests/mock-backend.mjs). */
export async function characterRank({ url, send }) {
  if (url.pathname === "/api/v1/characters/rank") {
    const who = url.searchParams.get("characterName") ?? "";
    // 순위늦음: slower than the page's 1s wait, so the rank arrives after the first paint.
    if (["순위늦음", "순위긴범위", "순위큰수늦음", "순위일곱자리늦음"].includes(who)) await new Promise((resolve) => setTimeout(resolve, 1500));
    // 미관측늦음: not observed, answered after the page's 150ms wait but inside its 1s rank wait (web #2455 review).
    if (who === "미관측늦음") await new Promise((resolve) => setTimeout(resolve, 500));
    // 순위조금늦음: ranked, 0.4s late (inside the page's 1s rank wait): the A/B row for a slow rank.
    if (who === "순위조금늦음") await new Promise((resolve) => setTimeout(resolve, 400));
    // 순위둘째늦음… (#2506): the page's first ask answers at once (the quick path), every later ask of the same name
    // (a tab move renders the page again) 0.4s late: past the page's 150ms wait, so that move takes the slow path.
    // Counted per name (specs use their own, e.g. a suffix per run).
    if (who.startsWith("순위둘째늦음")) {
      const asked = (rankAsks.get(who) ?? 0) + 1;
      rankAsks.set(who, asked);
      if (asked > 1) await new Promise((resolve) => setTimeout(resolve, 400));
    }
    if (who === "미관측" || who === "미관측늦음" || who === "비공개" || who === "희소") return send({ code: "STATS_CHARACTER_NOT_OBSERVED", message: "private" }, 404);
    // 순위한도: this visitor's rank share is used up (contract 429 CLIENT_RATE_LIMITED, #2446).
    if (who === "순위한도") return send({ code: "CLIENT_RATE_LIMITED", message: "rate limited" }, 429, { "Retry-After": "30" });
    const excluded = who === "조건밖";
    const entry = (metric, scope, scopeValue, rank, total, sampleStatus = "READY", gapAs = null) => {
      const top = sampleStatus === "READY" ? Math.round((rank / total) * 10000) / 100 : null;
      const tier = top == null ? null : top <= 1 ? "TOP1" : top <= 5 ? "TOP5" : top <= 10 ? "TOP10" : top <= 25 ? "TOP25" : top <= 50 ? "TOP50" : "REST";
      // api #481: the next tier up, its boundary (the K-th, K = ⌊% × total / 100⌋)
      // and the gap; none at the top, under the sample, or when K < 1.
      const order = ["REST", "TOP50", "TOP25", "TOP10", "TOP5", "TOP1"];
      const pct = { TOP50: 50, TOP25: 25, TOP10: 10, TOP5: 5, TOP1: 1 };
      const up = tier && tier !== "TOP1" ? order[order.indexOf(tier) + 1] : null;
      const k = up ? Math.floor((pct[up] * total) / 100) : 0;
      const nextTier = up && k >= 1 ? up : null;
      const step = metric === "ITEM_LEVEL" ? 0.25 : 3.17;
      const nextTierGap = nextTier ? (gapAs ?? Math.round((rank - k) * step * 100) / 100) : null;
      const value = metric === "ITEM_LEVEL" ? 1780.83 : 3180.29;
      const nextTierValue = nextTier ? Math.round((value + nextTierGap) * 100) / 100 : null;
      return { metric, scope, scopeValue, rank, total, topPercent: top, tier, sampleStatus, nextTier, nextTierValue, nextTierGap };
    };
    const collecting = who === "집계중" ? "COLLECTING" : "READY";
    // Long values as real data has them (QA 10-16 02시): big ranks, 연안 tiers,
    // four-digit gaps to the next tier, in every box of the narrow side column.
    const long = who === "가려짐긴값캐릭터";
    const entries = excluded ? [] : long ? [
      entry("COMBAT_POWER", "ALL", null, 9000, 20000, "READY", 1393.54),
      entry("COMBAT_POWER", "SERVER", "아브렐슈드", 1100, 2311, "READY", 583.67),
      entry("COMBAT_POWER", "CLASS", "데모닉", 300, 612, "READY", 2051.19),
      entry("ITEM_LEVEL", "ALL", null, 9100, 20000, "READY", 12.5),
      entry("ITEM_LEVEL", "SERVER", "아브렐슈드", 1150, 2311, "READY", 7.5),
      entry("ITEM_LEVEL", "CLASS", "데모닉", 301, 612, "READY", 5.83),
      // No server-class box: three boxes side by side, the narrowest cells.
    ] : who === "순위큰수" || who === "순위큰수늦음" ? [
      // The widest banner badge in practice (PM 11-16): a 6-digit rank, a 2-letter tier and a two-decimal
      // share ("연안 123,456위 · 상위 49.98%"); 100% is the lowest tier, which has no label, so shorter.
      // 순위큰수늦음: the same, after the page's 1s wait (the late path keeps a one-line row).
      entry("COMBAT_POWER", "ALL", null, 123456, 247000),
    ] : who.startsWith("순위바뀜") || who.startsWith("순위줄어듦") ? (() => {
      // A rank whose length changes between asks (the page's own ask, then a later one, e.g. a tab switch):
      // 순위바뀜… grows 4,120 → 123,456, 순위줄어듦… shrinks 123,456 → 4,120. Counted per name (specs use their own).
      const asked = (rankAsks.get(who) ?? 0) + 1;
      rankAsks.set(who, asked);
      const long = who.startsWith("순위바뀜") ? asked > 1 : asked === 1;
      return [long ? entry("COMBAT_POWER", "ALL", null, 123456, 247000) : entry("COMBAT_POWER", "ALL", null, 4120, 18231)];
    })() : who === "순위다섯자리긴값" ? [
      // The longest one-line badge: 5 digits and a two-decimal share ('99,999위 · 상위 47.62%'), on the
      // longest real server name (아브렐슈드, character mock above).
      entry("COMBAT_POWER", "ALL", null, 99999, 210000),
    ] : who === "순위다섯자리" ? [
      // The longest rank that stays one line (5 digits): '12,345위 · 상위 30.86%'.
      entry("COMBAT_POWER", "ALL", null, 12345, 40000),
    ] : who === "순위일곱자리" || who === "순위일곱자리늦음" ? [
      // A 7-digit rank, longer than any server has today: '1,234,567위 · 상위 61.73%' (no tier above 50%).
      entry("COMBAT_POWER", "ALL", null, 1234567, 2000000),
    ] : who === "순위긴범위" ? [
      // The longest real server + class pair, late like 순위늦음: the
      // server-class value takes two lines in a narrow box.
      ...["COMBAT_POWER", "ITEM_LEVEL"].flatMap((metric) => [
        entry(metric, "ALL", null, 4120, 18231),
        entry(metric, "SERVER", "아브렐슈드", 211, 2311),
        entry(metric, "CLASS", "가디언나이트", 37, 612),
        entry(metric, "SERVER_CLASS", "아브렐슈드/가디언나이트", 9, 88),
      ]),
    ] : [
      entry("COMBAT_POWER", "ALL", null, 4120, 18231),
      entry("COMBAT_POWER", "SERVER", "아만", 211, 2311),
      entry("COMBAT_POWER", "CLASS", "블래스터", 37, collecting === "READY" ? 612 : 21, collecting),
      entry("COMBAT_POWER", "SERVER_CLASS", "아만/블래스터", 9, collecting === "READY" ? 88 : 21, collecting),
      entry("ITEM_LEVEL", "ALL", null, 90, 18231),
      entry("ITEM_LEVEL", "SERVER", "아만", 140, 2311),
      entry("ITEM_LEVEL", "CLASS", "블래스터", 22, collecting === "READY" ? 612 : 21, collecting),
      entry("ITEM_LEVEL", "SERVER_CLASS", "아만/블래스터", 6, collecting === "READY" ? 88 : 21, collecting),
    ];
    return send({
      code: "CHARACTER_RANK_SUCCESS",
      message: "성공",
      data: {
        characterName: who, serverName: "아만", className: "블래스터", position: "DEALER", itemLevel: 1780.83, combatPower: 3180.29,
        refreshedAt: new Date(Date.now() - 3_600_000).toISOString(),
        rankVisibility: "VISIBLE", included: !excluded,
        conditions: { server: null, role: null, className: null, activeDays: 30, itemLevelMin: 1640, itemLevelMax: null, combatPowerMin: null, combatPowerMax: null, representativeOnly: false },
        aggregatedAt: new Date(Date.now() - 600_000).toISOString(), ruleVersion: "stats-v1", minSample: 30, entries,
      },
    });
  }
  // Roster receipt (backend #174/#208/#211): the backend sample; 영수증꺼짐 → route
  // absent (receipt off), 영수증한도 → 429. The first request leaves two
  // characters pending; asking again fills them. assumeBook=true swaps the
  // first assumption and lowers the equipment cost.
  if (url.pathname === "/api/v1/characters/receipt") {
    const who = url.searchParams.get("characterName") ?? "";
    if (who === "영수증꺼짐") return send({ code: "NOT_FOUND", message: "not found" }, 404);
    if (who === "영수증한도")
      return send({ code: "CLIENT_RATE_LIMITED", message: "rate limited" }, 429, { "Retry-After": "30" });
    const body = JSON.parse(readFileSync(new URL("../receipt-fixtures/character-receipt.json", import.meta.url), "utf8"));
    const data = body.data;
    // 영수증대원정대 (api receipt fan-out, PM-프론트's measure): a 20-member
    // roster filled 2 per request, at most 2 official calls per 6 s for the
    // visitor (20 per minute). nextAvailableAt says when the next 2 are
    // allowed; asking sooner gets a 429, so a too-fast client fails visibly.
    // A fresh fill starts after a minute without requests. Any name starting
    // with it is its own visitor (parallel test projects each use their own).
    if (who.startsWith("영수증대원정대")) {
      const now = Date.now();
      let fill = receiptFill.get(who);
      if (!fill || now - fill.lastAt > 60_000) fill = { ready: 0, allowedAt: 0, lastAt: now };
      fill.lastAt = now;
      if (now < fill.allowedAt) {
        receiptFill.set(who, fill);
        return send({ code: "CLIENT_RATE_LIMITED", message: "rate limited" }, 429, { "Retry-After": String(Math.ceil((fill.allowedAt - now) / 1000)) });
      }
      fill.ready = Math.min(20, fill.ready + 2);
      fill.allowedAt = now + 6_000;
      receiptFill.set(who, fill);
      const template = data.equipment.characters[0];
      data.characterName = who;
      data.computedAt = new Date().toISOString();
      data.equipment.characters = Array.from({ length: 20 }, (_, i) =>
        i < fill.ready
          ? { ...template, characterName: `대원정대${i + 1}`, complete: true, observedAt: new Date(now - i * 60_000).toISOString() }
          : { ...template, characterName: `대원정대${i + 1}`, status: "PENDING", gold: null, parts: [], excluded: [], complete: null, observedAt: null },
      );
      const pending = 20 - fill.ready;
      data.coverage = {
        rosterCharacters: 20,
        ready: fill.ready,
        pending,
        unavailable: 0,
        nextAvailableAt: pending > 0 ? new Date(fill.allowedAt).toISOString() : null,
      };
      data.total = { ...data.total, status: pending > 0 ? "PARTIAL" : "COMPLETE" };
      // api #761: silver of the counted parts as a quantity, never gold.
      data.total.nonGold = [{ name: "실링", amount: 98_000 * fill.ready }];
      return send(body);
    }
    data.characterName = who;
    data.computedAt = new Date().toISOString();
    receiptCalls.set(who, (receiptCalls.get(who) ?? 0) + 1);
    if (receiptCalls.get(who) > 1) {
      for (const c of data.equipment.characters)
        if (c.status === "PENDING") Object.assign(c, { status: "READY", gold: 2887361, complete: true });
      data.coverage = { ...data.coverage, ready: data.coverage.rosterCharacters, pending: 0, nextAvailableAt: null };
      data.total.status = "COMPLETE";
      // api #761: the filled members add silver and one 전율 armor 21 limit break.
      data.total.nonGold = [{ name: "실링", amount: 1_960_000 }, { name: "고통의 가시", amount: 15 }];
    } else {
      data.coverage.nextAvailableAt = new Date(Date.now() + 20_000).toISOString();
      data.total.nonGold = [{ name: "실링", amount: 1_240_000 }];
    }
    // 영수증새상태: a member and the total carry status values this web build
    // does not know (a newer api); the member reads as '확인 못 함'.
    if (who === "영수증새상태") {
      const row = data.equipment.characters.find((c) => c.status === "READY");
      Object.assign(row, { status: "SOMETHING_NEW", gold: null, parts: [], excluded: [], complete: null });
      data.total.status = "SOMETHING_NEW";
    }
    // 2부 guard (api #1127 / #1129): 영수증업데이트한명 — the first ready member's raw failed the shape check (enforce
    // on): UNAVAILABLE + unavailableReasonCode, equipment null in its row, nothing added; the others count as before.
    // 영수증업데이트전부 — CP_KILL_RECEIPT: every member UNAVAILABLE + the code, total 0 / UNAVAILABLE, nothing pending.
    const blocked = (c) =>
      Object.assign(c, { status: "UNAVAILABLE", unavailableReasonCode: "GAME_UPDATE_UNSUPPORTED", gold: null, parts: [], excluded: [], complete: null, observedAt: null });
    if (who === "영수증업데이트한명") {
      const row = data.equipment.characters.find((c) => c.status === "READY");
      data.equipment.gold -= row.gold ?? 0;
      data.total.gold -= row.gold ?? 0;
      blocked(row);
      data.coverage = { ...data.coverage, ready: data.coverage.ready - 1, unavailable: (data.coverage.unavailable ?? 0) + 1 };
      data.total.status = "PARTIAL";
    }
    if (who === "영수증업데이트전부") {
      for (const c of data.equipment.characters) blocked(c);
      const n = data.equipment.characters.length;
      data.coverage = { rosterCharacters: n, ready: 0, pending: 0, unavailable: n, nextAvailableAt: null };
      data.equipment.gold = 0;
      // As the api's killed receipt (#1129): nothing fetched, so no gems either.
      data.gems = { ...data.gems, gold: 0, tradable: 0, priced: 0, unpriced: 0, bound: 0, items: [] };
      data.total = { ...data.total, gold: 0, status: "UNAVAILABLE", nonGold: [] };
    }
    // 영수증시세없음 (backend #665): every price missing, nothing counted → UNAVAILABLE, no amount.
    if (who === "영수증시세없음") {
      for (const c of data.equipment.characters) {
        if (c.status !== "READY") continue;
        Object.assign(c, { gold: 0, parts: [], complete: false });
        c.excluded.push({ slot: "무기", name: null, reason: "PRICE_UNAVAILABLE", message: "「무기」: 재료 시세가 없어 산정하지 못했습니다." });
      }
      data.equipment.gold = 0;
      data.gems = { ...data.gems, gold: 0, priced: 0, unpriced: data.gems.tradable, items: data.gems.items.map((g) => ({ ...g, gold: null, unitPrice: null, status: "NO_PRICE" })) };
      data.total = { ...data.total, gold: 0, status: "UNAVAILABLE", nonGold: [] };
    }
    if (url.searchParams.get("assumeBook") === "true") {
      data.assumptions[0] = "책(재봉술·야금술) 효과가 항상 적용된다고 가정합니다(확률 미공개).";
      data.equipment.gold = Math.round(data.equipment.gold * 0.8);
      data.total.gold = data.equipment.gold + data.gems.gold;
    }
    return send(body);
  }
  // Roster titles (backend #123): first-seen order; 칭호없음 → none recorded yet.
  if (url.pathname === "/api/v1/characters/titles") {
    const who = url.searchParams.get("characterName") ?? "";
    const at = (d) => new Date(Date.now() - d * 86_400_000).toISOString();
    const titles = who === "칭호없음" ? [] : [
      ["빛을 꺼트리는 자", 41, 2, "상세"],
      ["카멘을 쓰러뜨린 자", 33, 1, "상세부캐"],
      ["에키드나를 쓰러뜨린 자", 33, 6, "상세"],
      ["별을 제패한 자", 12, 3, "상세"],
      ["하늘을 가른 자", 5, 0, "상세부캐"],
    ].map(([title, first, last, by], i) => ({
      title, firstObservedAt: at(first), lastObservedAt: at(last), observedOrder: i + 1, recordedBy: by, source: "OBSERVED",
      // KST date of firstObservedAt (backend #176).
      firstObservedDate: new Date(Date.parse(at(first)) + 9 * 3_600_000).toISOString().slice(0, 10),
    }));
    return send({
      code: "CHARACTER_TITLES_SUCCESS",
      message: "성공",
      data: { characterName: who, serverName: "아만", rosterCharacters: 6, observedCharacters: titles.length ? 2 : 0, ruleVersion: "title-record-v1", titles },
    });
  }
  return NEXT;
}

/** Segment 'characterCards' of the mock's handler (moved as is from tests/mock-backend.mjs). */
export async function characterCards({ req, url, send }) {
  // Card record refill (backend #138): POST, ~2 s; 쿨다운 → 429 cooldown.
  if (url.pathname === "/api/v1/characters/card-collection/refresh" && req.method === "POST") {
    const who = url.searchParams.get("characterName") ?? "";
    if (who === "쿨다운")
      return send({ code: "CARD_COLLECTION_REFRESH_COOLDOWN", message: "private" }, 429, { "Retry-After": "420" });
    await new Promise((resolve) => setTimeout(resolve, 2000));
    return send({
      code: "CHARACTER_CARD_COLLECTION_REFRESH_SUCCESS",
      message: "성공",
      data: { rosterCharacters: 14, refreshed: 11, skipped: 1, failed: 1, remaining: 1, nextAvailableAt: new Date(Date.now() + 600_000).toISOString() },
    });
  }
  if (url.pathname === "/api/v1/characters/views") {
    const who = url.searchParams.get("characterName");
    if (who === "기록끔") return send({ code: "CHARACTER_VIEWS_DISABLED" }, 503);
    // 기록한도: the views too (contract 429 CLIENT_RATE_LIMITED since the web's copy caught up with the api, #2458).
    if (who === "기록한도") return send({ code: "CLIENT_RATE_LIMITED", message: "rate limited" }, 429, { "Retry-After": "30" });
    const length = Number(url.searchParams.get("days") || 112);
    const today = new Date(Date.now() + 9 * 3_600_000);
    const days = Array.from({ length }, (_, i) => {
      const date = new Date(today.getTime() - (length - 1 - i) * 86_400_000).toISOString().slice(0, 10);
      // Deterministic, weekly-ish pattern with quiet stretches.
      const count = i % 9 === 0 ? 0 : ((i * 37) % 11) * (i > length - 30 ? 2 : 1) % 9;
      return { date, count };
    });
    const rangeTotal = days.reduce((sum, d) => sum + d.count, 0);
    return send({
      code: "CHARACTER_VIEWS_SUCCESS",
      message: "성공",
      data: { characterName: who, timezone: "Asia/Seoul", from: days[0].date, to: days.at(-1).date, days, rangeTotal, total: rangeTotal + 184 },
    });
  }
  // Remaining official tooltip lines (backend #227), keyed to the search
  // response's equipment order. "툴팁캐시없음" has no cache (404).
  // Official armory page details (backend draft 19:58): on for 상세 (the
  // mock skills' tripods with levels and a skill code), off (200, all null)
  // for everyone else, as the backend answers with its flag off.
  if (url.pathname === "/api/v1/characters/armory-page") {
    const who = url.searchParams.get("characterName") ?? "";
    if (who === "툴팁캐시없음") return send({ code: "CHARACTER_NOT_CACHED", message: "no cache" }, 404);
    const on = who === "상세";
    // api #545's shape: no skills and no skillCode (the skill code has its own route).
    if (who === "상세서포터")
      return send({
        code: "CHARACTER_ARMORY_PAGE_SUCCESS",
        message: "성공",
        data: { characterName: who, enabled: true, source: "공식 전투정보실 페이지", fetchedAt: "2026-10-18T03:00:00Z", lifeSkills: [{ name: "채집", level: 70 }] },
      });
    return send({
      code: "CHARACTER_ARMORY_PAGE_SUCCESS",
      message: "성공",
      data: on
        ? {
            characterName: who,
            enabled: true,
            source: "공식 전투정보실 페이지",
            fetchedAt: "2026-10-11T10:00:00Z",
            skills: [
              { name: "합성 포격", tripods: [{ tier: 0, slot: 1, name: "기동 포격", level: 5 }, { tier: 1, slot: 2, name: "연발 포격", level: 4 }, { tier: 2, slot: 1, name: "화약 추가", level: 1 }] },
              { name: "합성 화염", tripods: [{ tier: 0, slot: 2, name: "장전", level: 5 }] },
            ],
            skillCode: "MOCK-SKILL-CODE-1234",
            lifeSkills: [{ name: "채집", level: 70, grade: null }],
          }
        : { characterName: who, enabled: false, source: null, fetchedAt: null, skills: null, skillCode: null, lifeSkills: null },
    });
  }
  return NEXT;
}

/** Segment 'itemTooltips' of the mock's handler (moved as is from tests/mock-backend.mjs). */
export async function itemTooltips({ url, send }) {
  if (url.pathname === "/api/v1/characters/item-tooltips") {
    const who = url.searchParams.get("characterName") ?? "";
    if (who === "툴팁캐시없음") return send({ code: "CHARACTER_NOT_CACHED", message: "no cache" }, 404);
    const equipment = read("character-full-data.json").loadout.equipment.map((item, index) => ({
      index,
      type: item.type,
      extraLines: ["분해불가", "[제작] 대도시", "내구도 61 / 66"],
    }));
    // 무력화 count (#2111 P3): STAGGER_MANY's 12 skills, 11 with a '무력화' line (a two-digit count); STAGGER_OLD the same
    // skills as an older cache sends them (info lines empty; a title line, so a test can see the answer drawn);
    // STAGGER_MISSING full lines but without the 6th skill, one with a '무력화' line (an older cache that lacks it):
    // counting it as 'no 무력화' would read 10개.
    const skills = [STAGGER_MANY, STAGGER_OLD, STAGGER_MISSING].includes(who)
      ? staggerSkills().map((skill, i) => ({
          name: skill.name,
          titleLines: who === STAGGER_OLD ? ["옛 캐시 제목 줄"] : [],
          runeExtraLines: [],
          tripodOptions: [],
          infoLines: who === STAGGER_OLD ? [] : ["PvE", "스킬 레벨 10", ...(i < 11 ? ["무력화 : 중"] : []), "공격 타입 : 백 어택"],
        })).filter((_, i) => who !== STAGGER_MISSING || i !== 5)
      : [];
    return send({
      code: "CHARACTER_ITEM_TOOLTIPS_SUCCESS",
      message: "성공",
      data: { characterName: who, hidden: false, fetchedAt: new Date().toISOString(), equipment, gems: [], cards: [], skills },
    });
  }
  return NEXT;
}
