// Synthetic backend for e2e: markets (split from tests/mock-backend.mjs, web mock split 12-01).
import { readFileSync } from "node:fs";
import { counts } from "./state.mjs";
import { NEXT } from "./next.mjs";

export const marketRead = (name) =>
  JSON.parse(
    readFileSync(new URL(`../market-fixtures/${name}`, import.meta.url), "utf8"),
  );

// Synthetic market catalogue. Special ids exercise every non-priced status.
export const catalogue = [
  { id: 101, name: "합성 재련 재료", grade: "희귀", bundleCount: 100, price: 12 },
  { id: 102, name: "합성 상급 재료", grade: "영웅", bundleCount: 10, price: 37.5 },
  { id: 103, name: "합성 파편 주머니", grade: "전설", bundleCount: 1, price: 520 },
  { id: 9001, name: "합성 페이지 이동 재료", grade: "희귀", bundleCount: 100, price: 10, status: "ITEM_NOT_IN_PAGE" },
  { id: 9002, name: "합성 거래 제한 재료", grade: "영웅", bundleCount: 1, price: 99, status: "TRADE_RESTRICTED_ITEM" },
  { id: 9003, name: "합성 가격 없음 재료", grade: "일반", bundleCount: 10, price: null, status: "PRICE_UNAVAILABLE" },
  { id: 9004, name: "합성 영골드 재료", grade: "일반", bundleCount: 10, price: 0, status: "ZERO_PRICE" },
];
export const nowIso = () => new Date().toISOString();
export const criteria = (url) => ({
  categoryCode: Number(url.searchParams.get("categoryCode")),
  characterClass: "",
  itemTier: null,
  itemGrade: "",
  itemName: url.searchParams.get("itemName") ?? "",
  pageNo: Number(url.searchParams.get("pageNo") ?? 1),
  sort: url.searchParams.get("sort") ?? "RECENT_PRICE",
  sortCondition: url.searchParams.get("sortCondition") ?? "ASC",
});
export async function market(url, req, send) {
  const key = `market:${url.pathname}`;
  counts[key] = (counts[key] || 0) + 1;
  // Market board (B-5): synthetic, deterministic prices per item id.
  if (url.pathname === "/api/v1/markets/tabs") {
    // A client marked by this documentation-range address gets no tab list: the server-drawn page then
    // has no tabs and shows its stand-ins (market-extra-tabs spec). Per request, so parallel tests are untouched.
    if (req.headers["x-forwarded-for"] === "203.0.113.180") return send({ code: "MARKET_TABS_UNAVAILABLE" }, 503);
    return send(marketRead("market-tabs.json"));
  }
  // Engraving icons (backend #780): keys without spaces; 질량 증가 has none (no icon shown).
  const boardItems = (tab) => {
    const refining = [
      [6861012, "아비도스 융화 재료", "희귀", 1, 195],
      [6861013, "상급 아비도스 융화 재료", "영웅", 1, 256],
      [66102006, "운명의 파괴석", "희귀", 100, 171],
      [66102007, "운명의 파괴석 결정", "영웅", 100, 889],
      [66102106, "운명의 수호석", "희귀", 100, 31],
      [66102107, "운명의 수호석 결정", "영웅", 100, 191],
      [66110225, "운명의 돌파석", "영웅", 1, 6],
      [66110226, "위대한 운명의 돌파석", "전설", 1, 34],
      [66130141, "운명의 파편 주머니(소)", "희귀", 1, 79],
      [66130142, "운명의 파편 주머니(중)", "영웅", 1, 197],
      [66130143, "운명의 파편 주머니(대)", "전설", 1, 231],
    ];
    const list = tab === "REFINING" ? refining : Array.from({ length: tab === "ENGRAVING_BOOK" ? 23 : 13 }, (_, i) => [7000000 + i * 7 + tab.length, `합성 ${tab} 품목 ${i + 1}`, ["일반", "고급", "희귀", "영웅", "전설", "유물"][i % 6], i % 3 ? 1 : 10, 20 + ((i * 37) % 400)]);
    return list.map(([itemId, name, grade, bundleCount, base]) => {
      const wobble = ((itemId % 23) - 11) / 100;
      const yesterday = base * (1 - wobble / 2);
      const current = Math.round(base * 10) / 10;
      const days = Array.from({ length: 7 }, (_, d) => ({ date: new Date(Date.now() - (7 - d) * 86400000).toISOString().slice(0, 10), averagePrice: Math.round(base * (1 + Math.sin(itemId + d) * 0.05) * 10) / 10 }));
      // Volume (Wave C #22): the last completed day and its 7 days, deterministic per item; 운명의 돌파석 has none yet.
      const noVolume = itemId === 66110225;
      const trades7d = noVolume ? null : ((itemId % 97) + 3) * 2_100 + base * 13;
      const tradesYesterday = trades7d == null ? null : Math.round(trades7d / 7);
      const volumeDate = trades7d == null ? null : new Date(Date.now() + 9 * 3600_000 - 86_400_000).toISOString().slice(0, 10);
      return { itemId, name, icon: null, grade, bundleCount, tradeRemainCount: null, currentMinPrice: current, recentPrice: current, yesterdayAvgPrice: Math.round(yesterday * 10) / 10, changeDay: Math.round((current / yesterday - 1) * 1000) / 10, changeWeek: Math.round(wobble * 700) / 10, spark7: days, historyAvailable: true, tradesYesterday, trades7d, volumeDate };
    });
  };
  // 즐겨찾기 묶음 시세 (api #857): READY from the tab's board, 운명의 파괴석 결정 PENDING (its tab not scanned
  // this time), anything else NOT_FOUND; in the request's order, the first of a repeated id only.
  if (url.pathname === "/api/v1/markets/items/prices" && req.method === "POST") {
    let body = "";
    for await (const chunk of req) body += chunk;
    const request = JSON.parse(body);
    if (!Array.isArray(request.items) || !request.items.length || request.items.length > 50) return send({ code: "INVALID_REQUEST" }, 400);
    // As the api (Item.isTierAllowed): a tier on a tab without tiers refuses the WHOLE batch.
    if (request.items.some((item) => item.tier != null && !["REFINING", "REFINING_EXTRA"].includes(item.tab))) return send({ code: "INVALID_REQUEST", message: "tier" }, 400);
    const seen = new Set();
    const observedAt = new Date(Date.now() - 60000).toISOString();
    const items = request.items
      .filter((item) => !seen.has(item.itemId) && seen.add(item.itemId))
      .map(({ itemId, tab }) => {
        const found = boardItems(tab).find((item) => item.itemId === itemId);
        const empty = { itemId, name: null, icon: null, grade: null, bundleCount: null, tradeRemainCount: null, currentMinPrice: null, recentPrice: null, yesterdayAvgPrice: null, changeDay: null };
        if (itemId === 66102007) return { ...empty, status: "PENDING", observedAt: null };
        if (!found) return { ...empty, status: "NOT_FOUND", observedAt };
        const { name, icon, grade, bundleCount, tradeRemainCount, currentMinPrice, recentPrice, yesterdayAvgPrice, changeDay } = found;
        return { itemId, status: "READY", name, icon, grade, bundleCount, tradeRemainCount, currentMinPrice, recentPrice, yesterdayAvgPrice, changeDay, observedAt };
      });
    return send({ code: "MARKET_ITEM_PRICES_SUCCESS", message: "성공", data: { items } });
  }
  if (url.pathname === "/api/v1/markets/board") {
    const tab = url.searchParams.get("tab");
    const tabs = marketRead("market-tabs.json").data.tabs;
    const def = tabs.find((t) => t.tab === tab);
    if (!def) return send({ code: "INVALID_REQUEST" }, 400);
    const sort = url.searchParams.get("sort") ?? "default";
    const page = Number(url.searchParams.get("page") ?? 1);
    let items = boardItems(tab);
    // Name search (api #624): trimmed, 1~20 allowed letters, a part of the name
    // or of its initials (ㅇㅂㄷ); blank is no search. Then sort and page as usual.
    const q = (url.searchParams.get("q") ?? "").trim();
    if (q) {
      if (q.length > 20 || !/^[가-힣ㄱ-ㅎㅏ-ㅣA-Za-z0-9 ·()+\-:]+$/.test(q)) return send({ code: "INVALID_REQUEST", message: "q" }, 400);
      const initials = (name) =>
        [...name].map((ch) => {
          const code = ch.charCodeAt(0) - 0xac00;
          return code >= 0 && code < 11172 ? "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ"[Math.floor(code / 588)] : ch;
        }).join("");
      items = items.filter((item) => item.name.includes(q) || initials(item.name).includes(q));
    }
    // Grade filter (contract 11-13, market PR 4): any official grade name, over the whole tab like q;
    // echoed (null when omitted). 각인서 has 3 유물 and 4 전설 here. A client marked by this
    // documentation-range address gets an api from before the filter: no `grade` key at all and the
    // parameter ignored, as the real api today (market-engraving-grade spec).
    const beforeGrade = req.headers["x-forwarded-for"] === "203.0.113.181";
    const grade = beforeGrade ? null : url.searchParams.get("grade");
    if (grade) {
      if (!["일반", "고급", "희귀", "영웅", "전설", "유물", "고대", "에스더"].includes(grade)) return send({ code: "INVALID_REQUEST", message: "grade" }, 400);
      items = items.filter((item) => item.grade === grade);
    }
    if (sort === "high") items.sort((a, b) => b.currentMinPrice - a.currentMinPrice);
    if (sort === "low") items.sort((a, b) => a.currentMinPrice - b.currentMinPrice);
    if (sort === "rise") items.sort((a, b) => b.changeDay - a.changeDay);
    if (sort === "fall") items.sort((a, b) => a.changeDay - b.changeDay);
    // 거래량 순 (api): 7 days' volume, ties by the day's; no volume yet goes last, in the default order.
    if (sort === "volume")
      items.sort((a, b) => (b.trades7d ?? -1) - (a.trades7d ?? -1) || (b.tradesYesterday ?? -1) - (a.tradesYesterday ?? -1));
    const tier = url.searchParams.get("tier") ? Number(url.searchParams.get("tier")) : def.defaultTier;
    return send({ code: "MARKET_BOARD_SUCCESS", message: "성공", data: { ruleVersion: "market-board-v1", changeBasis: "changeDay = 현재 최저가 ÷ 전일 평균가 − 1 (합성 목 데이터)", tab, tabLabel: def.label, tier, sort, page, ...(!beforeGrade && { grade: grade || null }), pageSize: 10, observedAt: new Date(Date.now() - 60000).toISOString(), totalItems: items.length, scannedItems: items.length, complete: true, items: items.slice((page - 1) * 10, page * 10) } });
  }
  // Minute prices (api #484, K35): the two fusion materials are fetched about
  // every 30 seconds (minutes 20~22 unseen, minute 40 without listings), the
  // other refining materials every 10 minutes, anything else not at all.
  const minuteMatch = /^\/api\/v1\/markets\/items\/(\d+)\/minutes$/.exec(url.pathname);
  if (minuteMatch) {
    const itemId = Number(minuteMatch[1]);
    const window = Number(url.searchParams.get("minutes") ?? 60);
    if (!(window >= 1 && window <= 120)) return send({ code: "INVALID_REQUEST" }, 400);
    const now = Math.floor(Date.now() / 60000) * 60000;
    const from = now - (window - 1) * 60000;
    const fast = itemId === 6861012 || itemId === 6861013;
    const refining = boardItems("REFINING").some((item) => item.itemId === itemId);
    const every = fast ? 30 : refining ? 600 : null;
    const base = 50 + (itemId % 400);
    const points = every
      ? Array.from({ length: window }, (_, i) => i)
          .filter((i) => (fast ? i < 20 || i > 22 : i % 10 === 0))
          .map((i) => ({
            minute: new Date(from + i * 60000).toISOString(),
            currentMinPrice: fast && i === 40 ? null : Math.round(base * (1 + Math.sin(itemId + i / 6) * 0.03) * 10) / 10,
            recentPrice: Math.round(base * (1 + Math.cos(itemId + i / 6) * 0.03) * 10) / 10,
          }))
      : [];
    return send({
      code: "MARKET_ITEM_MINUTES_SUCCESS",
      message: "성공",
      data: {
        itemId,
        itemName: every ? (boardItems("REFINING").find((item) => item.itemId === itemId)?.name ?? null) : null,
        intervalSeconds: 60,
        sampleEverySeconds: every,
        from: new Date(from).toISOString(),
        to: new Date(now).toISOString(),
        points,
      },
    });
  }
  const historyMatch = /^\/api\/v1\/markets\/items\/(\d+)\/history$/.exec(url.pathname);
  if (historyMatch) {
    const itemId = Number(historyMatch[1]);
    if (itemId === 404) return send({ code: "MARKET_ITEM_NOT_FOUND" }, 404);
    const base = 50 + (itemId % 400);
    // api #920: ?range=7d|14d|30d|90d|365d (omitted = 14d), always echoed. The mock has 45 days
    // stored (official 14 + 31 kept), so 3개월 and 1년 come back short: no zero fill.
    const range = url.searchParams.get("range") ?? "14d";
    const span = { "7d": 7, "14d": 14, "30d": 30, "90d": 90, "365d": 365 }[range];
    if (!span) return send({ code: "INVALID_REQUEST", message: "range" }, 400);
    const kept = Math.min(span < 14 ? 14 : span, 45);
    const day = (d) => new Date(Date.now() - d * 86400000).toISOString().slice(0, 10);
    // Longer reads also have a 5-day hole (20–24 days ago, never stored): no row, no zero.
    const hole = (d) => span > 30 && d >= 20 && d <= 24;
    // 7d and 14d are the official 14 days only: nothing stored is read, so both stored fields are null (api #920).
    const official = span <= 14;
    const days = Array.from({ length: kept }, (_, d) => d).filter((d) => !hole(d)).map((d) => ({ date: day(d), averagePrice: Math.round(base * (1 + Math.sin(itemId / 7 + d / 2) * 0.08) * 10) / 10, tradeCount: Math.round(80000 + 60000 * Math.abs(Math.cos(itemId + d))), partial: d === 0 }));
    return send({ code: "MARKET_ITEM_HISTORY_SUCCESS", message: "성공", data: { itemId, range, observedAt: new Date(Date.now() - 120000).toISOString(), baseDate: days[0].date, variants: [{ name: "합성 품목", tradeRemainCount: null, bundleCount: 1, recordedSince: official ? null : day(44), storedDays: official ? null : Math.max(0, days.length - 14), days, summary: { latestDate: days[1].date, latestAveragePrice: days[1].averagePrice, previousAveragePrice: days[2].averagePrice, dayChangeRate: 1.2, sevenDayDays: 7, sevenDayAveragePrice: base, sevenDayChangeRate: 0.4, sevenDayTradeCount: 700000 } }] } });
  }
  if (url.pathname === "/api/v1/markets/options")
    return send(marketRead("market-options.json"));
  if (url.pathname === "/api/v1/markets/items") {
    const name = url.searchParams.get("itemName") ?? "";
    if (name === "제한")
      return send({ code: "LOST_ARK_RATE_LIMITED", message: "private" }, 429, { "Retry-After": "3" });
    if (name === "오류") return send({ code: "LOST_ARK_API_ERROR", message: "private" }, 502);
    const items = catalogue
      .filter((item) => !name || item.name.includes(name) || name === "합성")
      .map((item) => ({
        id: item.id,
        name: item.name,
        grade: item.grade,
        icon: null,
        bundleCount: item.bundleCount,
        tradeRemainCount: item.status === "TRADE_RESTRICTED_ITEM" ? 0 : null,
        yDayAvgPrice: item.price,
        recentPrice: item.price,
        currentMinPrice: item.price,
      }));
    return send({
      code: "MARKET_SEARCH_SUCCESS",
      message: "성공",
      data: {
        source: "ACTIVE_LISTING",
        observedAt: nowIso(),
        windowFrom: null,
        windowTo: null,
        search: criteria(url),
        pageNo: 1,
        pageSize: 10,
        totalCount: items.length,
        items,
      },
    });
  }
  if (url.pathname === "/api/v1/markets/material-quotes" && req.method === "POST") {
    let body = "";
    for await (const chunk of req) body += chunk;
    const request = JSON.parse(body);
    const observedAt = nowIso();
    const lines = request.items.map((input) => {
      const item = catalogue.find((entry) => entry.id === input.itemId);
      const missing = Math.max(0, input.requiredQuantity - input.ownedQuantity);
      const base = {
        itemId: input.itemId,
        requiredQuantity: input.requiredQuantity,
        ownedQuantity: input.ownedQuantity,
        missingQuantity: missing,
        search: { categoryCode: input.search.categoryCode, characterClass: "", itemTier: null, itemGrade: "", itemName: input.search.itemName, pageNo: input.search.pageNo, sort: "RECENT_PRICE", sortCondition: "ASC" },
      };
      if (missing === 0)
        return { ...base, status: "COVERED_BY_INVENTORY", observedAt: null, itemName: null, bundleCount: null, pricePerBundle: null, purchase: { bundleQuantity: 0, purchaseQuantity: 0, surplusQuantity: 0, costGold: 0 } };
      if (!item || item.status === "ITEM_NOT_IN_PAGE")
        return { ...base, status: "ITEM_NOT_IN_PAGE", observedAt, itemName: null, bundleCount: null, pricePerBundle: null, purchase: null };
      if (item.status)
        return { ...base, status: item.status, observedAt, itemName: item.name, bundleCount: item.bundleCount, pricePerBundle: item.price, purchase: null };
      const bundles = Math.ceil(missing / item.bundleCount);
      return { ...base, status: "PRICED", observedAt, itemName: item.name, bundleCount: item.bundleCount, pricePerBundle: item.price, purchase: { bundleQuantity: bundles, purchaseQuantity: bundles * item.bundleCount, surplusQuantity: bundles * item.bundleCount - missing, costGold: Math.round(bundles * item.price * 100) / 100 } };
    });
    const known = lines.reduce((sum, line) => sum + (line.purchase?.costGold ?? 0), 0);
    const complete = lines.every((line) => line.purchase !== null);
    return send({
      code: "MATERIAL_QUOTE_SUCCESS",
      message: "성공",
      data: { ruleVersion: "material-purchase-v1", priceBasis: request.priceBasis, source: "ACTIVE_LISTING", calculatedAt: nowIso(), complete, knownCostGold: known, totalCostGold: complete ? known : null, items: lines },
    });
  }
  if (url.pathname === "/api/v1/markets/material-prices" && req.method === "POST") {
    let body = "";
    for await (const chunk of req) body += chunk;
    const request = JSON.parse(body);
    // Synthetic unit prices (not market data). 용암의 숨결 has no price for
    // the selected basis and books are bound, to exercise both statuses.
    const table = {
      "운명의 수호석": [100, 30],
      "운명의 파괴석": [100, 80],
      "운명의 돌파석": [1, 3],
      "아비도스 융화 재료": [1, 190],
      "빙하의 숨결": [1, 430],
      // 더보기 손익(은총의 파편 = 지평의 재련 재료 상자 구성 ÷ 60)용 결정 재료.
      "운명의 파괴석 결정": [100, 900],
      "운명의 수호석 결정": [100, 190],
      "위대한 운명의 돌파석": [1, 33],
      // 고통의 가시 최소 보장 가치(재료 상자 쪽 결과 중 하나).
      "운명의 파편 주머니(대)": [1, 232],
      // 로아샵 효율: 한 패키지(전투 지원)는 구성품 시세가 모두 있고, 성장 패키지는 용암의 숨결이 없어 미확인.
      "상급 아비도스 융화 재료": [1, 271],
      "빛나는 정령의 회복약": [1, 30],
      "빛나는 암흑 수류탄": [1, 25],
      "빛나는 성스러운 폭탄": [1, 28],
      "아드로핀 물약": [1, 15],
      "각성 물약": [1, 12],
      // 아비도스 제작 손익: 벌목·채광·수렵·고고학·식물채집 재료와 결과물. 낚시의 "생선"은 없어 미확인.
      "아비도스 융화 재료": [1, 90],
      "아비도스 목재": [100, 1000], "부드러운 목재": [100, 400], "목재": [100, 100],
      "아비도스 철광석": [100, 1100], "묵직한 철광석": [100, 420], "철광석": [100, 90],
      "아비도스 두툼한 생고기": [100, 1050], "다듬은 생고기": [100, 380], "두툼한 생고기": [100, 95],
      "아비도스 태양 잉어": [100, 980], "붉은 살 생선": [100, 390],
      "아비도스 유물": [100, 1200], "희귀한 유물": [100, 450], "고대 유물": [100, 110],
      "아비도스 들꽃": [100, 950], "수줍은 들꽃": [100, 360], "들꽃": [100, 80],
      // 생명의 기운 효율: 특별 등급(낚시는 없음). 낚시의 "생선"이 없어 낚시는 미확인.
      "튼튼한 목재": [100, 600], "단단한 철광석": [100, 650], "진귀한 가죽": [100, 20], "진귀한 유물": [100, 15], "화사한 들꽃": [100, 300],
    };
    const observedAt = nowIso();
    const items = [...new Set(request.names.map((n) => n.trim()))].map((name) => {
      const empty = { name, unitPriceGold: null, sourceItemName: null, bundleCount: null, bundlePrice: null, contentsPerItem: null, observedAt };
      if (name === "운명의 파편")
        return { ...empty, status: "PRICED", unitPriceGold: 0.077333, sourceItemName: "운명의 파편 주머니(대)", bundleCount: 1, bundlePrice: 232, contentsPerItem: 3000 };
      // MOCK_PRICE_UNAVAILABLE_REASON (api #600): why it has no price, e.g. RATE_LIMITED; unset = null.
      if (name === "용암의 숨결")
        return { ...empty, status: "PRICE_UNAVAILABLE", sourceItemName: name, bundleCount: 1, unavailableReason: process.env.MOCK_PRICE_UNAVAILABLE_REASON || null };
      // 로아샵: 공식 거래소에서 사고팔 수 없는 품목(백엔드 UNTRADEABLE, 검색하지 않음).
      if (["고급 생명의 기운 회복물약", "중급 생명의 기운 회복물약", "환희의 전설 카드 팩", "환희의 전설~영웅 카드 팩"].includes(name))
        return { ...empty, status: "UNTRADEABLE" };
      const row = table[name];
      if (!row) return { ...empty, status: "NOT_FOUND" };
      const [bundleCount, bundlePrice] = row;
      return { ...empty, status: "PRICED", unitPriceGold: Math.round((bundlePrice / bundleCount) * 1e6) / 1e6, sourceItemName: name, bundleCount, bundlePrice };
    });
    return send({ code: "MATERIAL_PRICE_SUCCESS", message: "성공", data: { priceBasis: request.priceBasis, items } });
  }
  return send({}, 404);
}

/** Segment 'marketsAuction' of the mock's handler (moved as is from tests/mock-backend.mjs). */
export async function marketsAuction({ req, url, send }) {
  // T4 악세 경매 검색기 (N13, backend #431). Synthetic listings (not game data):
  // page 1 of a main-stat range search is partial (complete false, nextPage 2),
  // one listing is bid-only (buyPrice null), one cannot be traded again; minQuality
  // 99 answers 503 MARKET_SEARCH_BUSY with Retry-After.
  if (url.pathname === "/api/v1/markets/auctions/accessories/search" && req.method === "POST") {
    counts.accessorySearch = (counts.accessorySearch || 0) + 1;
    let body = "";
    for await (const chunk of req) body += chunk;
    const request = JSON.parse(body);
    if (request.minQuality === 99) {
      return send({ code: "MARKET_SEARCH_BUSY", message: "검색이 몰리고 있습니다.", data: null }, 503, { "Retry-After": "30" });
    }
    const page = request.page ?? 1;
    const ranged = request.mainStatRangeMinPct != null;
    const polishLine = (name, option, shortName, value, level) => ({ name, option, shortName, value, percentage: true, level });
    const listing = (i, extra = {}) => ({
      name: `테스트 장신구 ${page}-${i}`,
      grade: "고대",
      quality: 90 - i,
      polish: [
        polishLine("적에게 주는 피해 증가", "ENEMY_DAMAGE", "적주피", 2.0, "HIGH"),
        polishLine("추가 피해", "ADDITIONAL_DAMAGE", "추피", 1.6, "MID"),
        { name: "최대 생명력", option: null, shortName: null, value: 3250, percentage: false, level: null },
      ],
      polishStage: 3,
      enlightenment: 13,
      mainStat: 17000 - i * 100,
      mainStatRangePct: 68.5 - i,
      tradeAllowCount: 2,
      buyPrice: 1_200_000 + page * 100_000 + i * 50_000,
      bidStartPrice: 900_000,
      endDate: "2026-10-14T12:00:00Z",
      // An official CDN icon, as the search answer carries (the card shows it).
      icon: "https://cdn-lostark.game.onstove.com/efui_iconatlas/acc/acc_215.png",
      baseEffects: [],
      ...extra,
    });
    const items = [
      listing(1),
      listing(2, { buyPrice: null }),
      listing(3, { tradeAllowCount: 0 }),
    ];
    return send({
      code: "AUCTION_SEARCH_SUCCESS",
      message: "장신구 경매 검색에 성공했습니다.",
      data: {
        ruleVersion: "accessory-search-v1",
        totalCount: 245,
        page,
        observedAt: "2026-10-12T03:00:00Z",
        cached: false,
        complete: !ranged || page > 1,
        scannedPages: ranged ? 3 : 1,
        nextPage: ranged && page === 1 ? 4 : null,
        items,
      },
    });
  }
  // Auction cell history (api #920): one cell's last seen lowest price by day, newest first,
  // 45 stored days (a 5-day hole 20–24 days ago on ranges past 30), today partial. 작열 1레벨
  // (still PENDING on the board) has no rows yet.
  if (url.pathname === "/api/v1/markets/auctions/gems/history" || url.pathname === "/api/v1/markets/auctions/accessories/history") {
    const gem = url.pathname.includes("/gems/");
    const range = url.searchParams.get("range") ?? "14d";
    const span = { "7d": 7, "14d": 14, "30d": 30, "90d": 90, "365d": 365 }[range];
    if (!span) return send({ code: "INVALID_REQUEST", message: "range" }, 400);
    const empty = gem && url.searchParams.get("kind") === "작열" && url.searchParams.get("level") === "1";
    const seed = gem ? Number(url.searchParams.get("level")) * 7 + (url.searchParams.get("kind") === "겁화" ? 3 : 0) : (url.searchParams.get("levels") ?? "").length * 5;
    const base = gem ? 40000 * Math.pow(1.9, Number(url.searchParams.get("level")) - 5) : 180000 + seed * 9000;
    const day = (d) => new Date(Date.now() - d * 86400000).toISOString().slice(0, 10);
    const kept = empty ? 0 : Math.min(span, 45);
    const days = Array.from({ length: kept }, (_, d) => d)
      .filter((d) => !(span > 30 && d >= 20 && d <= 24))
      .map((d) => ({ date: day(d), minBuyPrice: Math.round(base * (1 + Math.sin(seed + d / 3) * 0.06)), totalCount: 20 + ((seed + d * 7) % 60), observedAt: new Date(Date.now() - d * 86400000 - 3600000).toISOString(), partial: d === 0 }));
    return send({ code: gem ? "AUCTION_GEMS_SUCCESS" : "AUCTION_ACCESSORIES_SUCCESS", message: "성공", data: { ruleVersion: "auction-board-v1", range, recordedSince: empty ? null : day(44), storedDays: days.length, days } });
  }
  // T4 gem auction board and listings (api #139): synthetic prices; 작열 1레벨
  // is still PENDING (blank cell), 겁화 10레벨 has listings over two pages.
  if (url.pathname === "/api/v1/markets/auctions/gems") {
    const observedAt = new Date(Date.now() - 4 * 60_000).toISOString();
    const cells = ["겁화", "작열"].flatMap((kind) =>
      [10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((level) => {
        const pending = kind === "작열" && level === 1;
        // api #690: 작열 2레벨's fresh value ran out; the last one, seen 2 hours before.
        const stale = kind === "작열" && level === 2;
        const price = Math.round((kind === "겁화" ? 2.4 : 1.1) * 3 ** (level - 1) * 40);
        return {
          kind, level, itemName: `${level}레벨 ${kind}의 보석`,
          minBuyPrice: pending ? null : price,
          totalCount: pending ? null : 30 + level * 7,
          previousDayChangeRate: pending ? null : level % 3 === 0 ? -2.5 : level % 3 === 1 ? 4 : 0,
          observedAt: pending ? null : stale ? new Date(Date.now() - 2 * 3_600_000).toISOString() : observedAt,
          status: pending ? "PENDING" : "READY",
          ...(stale ? { stale: true } : {}),
        };
      }),
    );
    return send({ code: "AUCTION_GEMS_SUCCESS", message: "ok", data: { ruleVersion: "auction-board-v1", complete: false, cells } });
  }
  // Gem listings by class and skill (api #542): two classes; 바드's 윈드 오브
  // 뮤직 works on 작열 only, so it is not offered for a 겁화 cell.
  if (url.pathname === "/api/v1/markets/auctions/gems/skills") {
    return send({
      code: "AUCTION_GEM_SKILLS_SUCCESS",
      message: "ok",
      data: {
        checkedOn: "2026-10-18",
        classes: [
          { className: "바드", skills: [{ code: 21170, name: "사운드 쇼크", kinds: ["겁화", "작열"] }, { code: 21140, name: "윈드 오브 뮤직", kinds: ["작열"] }] },
          { className: "블래스터", skills: [{ code: 30210, name: "플라즈마 스톰", kinds: ["겁화", "작열"] }] },
        ],
      },
    });
  }
  // The filter switched off on the backend (MARKET_GEM_FILTER_ENABLED=false)
  // while a shared address still names a class: '필터꺼짐' answers as it would.
  if (url.pathname === "/api/v1/markets/auctions/gems/listings" && url.searchParams.get("className") === "필터꺼짐")
    return send({ code: "GEM_FILTER_DISABLED", message: "직업·스킬 필터가 꺼져 있습니다." }, 404);
  if (url.pathname === "/api/v1/markets/auctions/gems/listings" && url.searchParams.get("className")) {
    const kind = url.searchParams.get("kind");
    const level = Number(url.searchParams.get("level"));
    const className = url.searchParams.get("className");
    const skill = url.searchParams.get("skill") ? Number(url.searchParams.get("skill")) : null;
    const skills = { 바드: { 21170: "사운드 쇼크", 21140: "윈드 오브 뮤직" }, 블래스터: { 30210: "플라즈마 스톰" } }[className];
    if (!skills || (skill && !skills[skill]) || (skill === 21140 && kind !== "작열"))
      return send({ code: "INVALID_GEM_FILTER", message: "보석 매물 직업·스킬 조건이 올바르지 않습니다.", data: null }, 400);
    const name = skill ? skills[skill] : Object.values(skills)[0];
    const items = [0, 1].map((i) => ({
      name: `${level}레벨 ${kind}의 보석`,
      grade: "고대",
      quality: null,
      buyPrice: 1000 * (i + 1) + 300_000,
      bidPrice: 0,
      bidStartPrice: 200_000,
      endDate: new Date(Date.now() + (i + 1) * 3_600_000).toISOString(),
      tradeAllowCount: 2,
      options: [{ type: "GEM_SKILL_DAMAGE", name, value: 44, percentage: true, level: null, className }],
    }));
    return send({
      code: "AUCTION_LISTINGS_SUCCESS",
      message: "ok",
      data: { totalCount: 2, page: 1, observedAt: new Date().toISOString(), items, filter: { className, skill, skillName: skill ? name : null } },
    });
  }
  if (url.pathname === "/api/v1/markets/auctions/gems/listings") {
    const kind = url.searchParams.get("kind");
    const level = Number(url.searchParams.get("level"));
    const page = Number(url.searchParams.get("page") ?? 1);
    const total = kind === "겁화" && level === 10 ? 14 : 3;
    const start = (page - 1) * 10;
    const items = Array.from({ length: Math.max(0, Math.min(10, total - start)) }, (_, i) => ({
      name: `${level}레벨 ${kind}의 보석`,
      grade: "고대",
      quality: null,
      buyPrice: 1000 * (start + i + 1) + 250_000,
      bidPrice: 0,
      bidStartPrice: 200_000,
      endDate: new Date(Date.now() + (start + i + 1) * 3_600_000).toISOString(),
      tradeAllowCount: i % 4 === 3 ? 0 : 2,
      icon: "https://cdn-lostark.game.onstove.com/efui_iconatlas/use/use_12_105.png",
      options: [{ type: "GEM_SKILL_DAMAGE", name: "합성 스킬", value: 44, percentage: true, level: null, className: i % 2 ? "바드" : "블래스터" }],
    }));
    return send({ code: "AUCTION_LISTINGS_SUCCESS", message: "ok", data: { totalCount: total, page, observedAt: new Date().toISOString(), items } });
  }
  // T4 accessory auction board and listings (api #139): synthetic prices by
  // key polish grade combinations; the ring's 하중 cell is still PENDING.
  if (url.pathname === "/api/v1/markets/auctions/accessories") {
    const role = url.searchParams.get("role") ?? "DEALER";
    const grade = url.searchParams.get("grade") ?? "ANCIENT";
    const minQuality = Number(url.searchParams.get("minQuality") ?? 70);
    const opt = (key, shortName) => ({ key, officialName: `${shortName} 증가`, shortName, values: [0.55, 1.2, 2] });
    const options = role === "SUPPORT"
      ? { NECKLACE: [opt("BRAND", "낙인력"), opt("IDENTITY", "아덴")], EARRING: [opt("WEAPON_ATTACK_PCT", "무공%")], RING: [opt("ALLY_ATTACK", "아공강"), opt("ALLY_DAMAGE", "아피강")] }
      : { NECKLACE: [opt("ENEMY_DAMAGE", "적주피"), opt("ADDITIONAL_DAMAGE", "추피")], EARRING: [opt("WEAPON_ATTACK_PCT", "무공%"), opt("ATTACK_PCT", "공%")], RING: [opt("CRIT_DAMAGE", "치피"), opt("CRIT_RATE", "치적")] };
    const word = { HIGH: "상", MID: "중", LOW: "하" };
    const pairs = [["HIGH", "HIGH"], ["HIGH", "MID"], ["MID", "HIGH"], ["MID", "MID"], ["HIGH", "LOW"], ["LOW", "HIGH"], ["MID", "LOW"], ["LOW", "MID"]];
    const observedAt = new Date(Date.now() - 3 * 60_000).toISOString();
    const slots = [["NECKLACE", "목걸이", 9], ["EARRING", "귀걸이", 5], ["RING", "반지", 4]].map(([slot, slotName, base]) => {
      const opts = options[slot];
      const combos = opts.length === 1 ? [["HIGH"], ["MID"], ["LOW"]] : pairs;
      return {
        slot, slotName, options: opts,
        cells: combos.map((levels, i) => {
          // 하상: a combination the board still shows (중하·하중 are left out, user 11-02).
          const pending = slot === "RING" && levels.join() === "LOW,HIGH";
          return {
            levels, label: levels.map((l) => word[l]).join(""),
            optionLabels: levels.map((l, k) => `${opts[k].shortName} ${word[l]}`),
            minBuyPrice: pending ? null : Math.round((base * 100_000 / (i + 1)) * (grade === "RELIC" ? 0.4 : 1)),
            totalCount: pending ? null : 4 + i * 3,
            previousDayChangeRate: pending ? null : i % 2 ? -3 : 1.5,
            observedAt: pending ? null : observedAt,
            status: pending ? "PENDING" : "READY",
          };
        }),
      };
    });
    return send({ code: "AUCTION_ACCESSORIES_SUCCESS", message: "ok", data: { ruleVersion: "auction-board-v1", grade, role, minQuality: minQuality || null, complete: false, slots } });
  }
  if (url.pathname === "/api/v1/markets/auctions/accessories/listings") {
    const slot = url.searchParams.get("slot");
    const page = Number(url.searchParams.get("page") ?? 1);
    const total = slot === "NECKLACE" ? 12 : 2;
    const start = (page - 1) * 10;
    const names = { NECKLACE: "합성 목걸이", EARRING: "합성 귀걸이", RING: "합성 반지" };
    const items = Array.from({ length: Math.max(0, Math.min(10, total - start)) }, (_, i) => ({
      name: names[slot] ?? "합성 장신구",
      grade: "고대",
      quality: 70 + ((start + i) % 30),
      buyPrice: 500_000 + (start + i) * 25_000,
      bidPrice: 0,
      bidStartPrice: 400_000,
      endDate: new Date(Date.now() + (start + i + 1) * 3_600_000).toISOString(),
      tradeAllowCount: 2,
      icon: "https://cdn-lostark.game.onstove.com/efui_iconatlas/acc/acc_215.png",
      options: [
        { type: "ACCESSORY_UPGRADE", name: "적주피", value: 2, percentage: true, level: "HIGH", className: null },
        { type: "ACCESSORY_UPGRADE", name: "추피", value: 1.6, percentage: true, level: "MID", className: null },
      ],
    }));
    return send({ code: "AUCTION_LISTINGS_SUCCESS", message: "ok", data: { totalCount: total, page, observedAt: new Date().toISOString(), items } });
  }
  if (url.pathname.startsWith("/api/v1/markets/"))
    return market(url, req, send);
  return NEXT;
}
