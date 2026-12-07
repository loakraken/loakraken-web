// 순위 기록 (api #1307): the series, the cells, the ticks, the answer check and the request.
import assert from "node:assert/strict";
import { test } from "node:test";
import { RANK_DAY, dayStart, rankSeries, rankSummary, rankText, rankTicks, type RankHistoryPoint } from "../lib/character/rank-history";
import { isRankHistoryEnvelope, requestRankHistory } from "../lib/character/rank-history.backend";
import { isRankHistoryEnabled } from "../lib/tools/flags";

const point = (date: string, rankAll: number, rankServer = 10, rankClass = 5): RankHistoryPoint => ({ date, rankAll, rankServer, rankClass });
const envelope = (points: RankHistoryPoint[], days = 35) => ({
  code: "CHARACTER_RANK_HISTORY_SUCCESS",
  message: "성공",
  data: { metric: "COMBAT_POWER", days, points, era: 1 },
});

test("a day is its KST start, one series per scope in date order, a missing day leaves a gap over one day", () => {
  assert.equal(dayStart("2026-12-03"), Date.parse("2026-12-02T15:00:00Z"));
  const points = [point("2026-12-01", 120, 12, 6), point("2026-12-02", 110, 11, 5), point("2026-12-04", 90, 9, 4)];
  const all = rankSeries(points, "rankAll");
  assert.deepEqual(all.map((s) => s.v), [120, 110, 90]);
  assert.equal(all[1].t - all[0].t, RANK_DAY);
  assert.ok(all[2].t - all[1].t > RANK_DAY);
  assert.deepEqual(rankSeries(points, "rankClass").map((s) => s.v), [6, 5, 4]);
});

test("cells: the rank now, the best is the smallest, up is the number going down; one day has no change", () => {
  const steps = rankSeries([point("2026-12-01", 120), point("2026-12-02", 80), point("2026-12-03", 95)], "rankAll");
  assert.deepEqual(rankSummary(steps), { current: 95, best: 80, delta: 25 });
  const worse = rankSeries([point("2026-12-01", 80), point("2026-12-02", 95)], "rankAll");
  assert.equal(rankSummary(worse)!.delta, -15);
  assert.deepEqual(rankSummary(rankSeries([point("2026-12-01", 7)], "rankAll")), { current: 7, best: 7, delta: null });
  assert.equal(rankSummary([]), null);
  assert.equal(rankText(12345), "12,345위");
});

test("ticks are whole ranks, never under 1위, and cover the values", () => {
  for (const [min, max] of [[1, 12], [98, 98], [1, 1], [1500, 2758], [42, 108], [3, 4]]) {
    const ticks = rankTicks(min, max);
    assert.ok(ticks.length >= 2, `${min}-${max}: ${ticks}`);
    assert.ok(ticks.every((t) => Number.isInteger(t) && t >= 1), `${min}-${max}: ${ticks}`);
    assert.ok(ticks[0] <= min && ticks.at(-1)! >= max, `${min}-${max}: ${ticks}`);
    assert.deepEqual([...ticks].sort((a, b) => a - b), ticks);
  }
  assert.deepEqual(rankTicks(98, 98), [97, 98, 99]);
  assert.deepEqual(rankTicks(1, 1), [1, 2]);
});

test("the answer check: contract, code, real days in order, whole ranks from 1, no more points than days", () => {
  assert.equal(isRankHistoryEnvelope(envelope([])), true);
  assert.equal(isRankHistoryEnvelope(envelope([point("2026-12-01", 3), point("2026-12-03", 2)])), true);
  assert.equal(isRankHistoryEnvelope({ ...envelope([]), code: "OTHER" }), false);
  assert.equal(isRankHistoryEnvelope(envelope([point("2026-12-03", 3), point("2026-12-01", 2)])), false);
  assert.equal(isRankHistoryEnvelope(envelope([point("2026-12-01", 3), point("2026-12-01", 2)])), false);
  assert.equal(isRankHistoryEnvelope(envelope([point("2026-12-01", 0)])), false);
  assert.equal(isRankHistoryEnvelope(envelope([point("2026-12-01", 1.5)])), false);
  assert.equal(isRankHistoryEnvelope(envelope([point("12/01", 3)])), false);
  assert.equal(isRankHistoryEnvelope(envelope([point("2026-12-01", 3), point("2026-12-02", 3)], 1)), false);
  assert.equal(isRankHistoryEnvelope({ code: "CHARACTER_RANK_HISTORY_SUCCESS", message: "", data: null }), false);
});

test("the request: name, server and metric checked before anything leaves; errors allow-listed", async () => {
  const seen: URL[] = [];
  const fetcher = (async (input: URL) => {
    seen.push(input);
    return Response.json(envelope([point("2026-12-01", 3)]));
  }) as unknown as typeof fetch;
  const origin = "http://127.0.0.1:8080";
  assert.equal((await requestRankHistory("", "아만", null, origin, { fetcher })).ok, false);
  assert.equal((await requestRankHistory("상세", "", null, origin, { fetcher })).ok, false);
  assert.equal((await requestRankHistory("상세", "아만", "GEM", origin, { fetcher })).ok, false);
  assert.equal(seen.length, 0);
  const ok = await requestRankHistory(" 상세 ", "아만", "ITEM_LEVEL", origin, { fetcher });
  assert.equal(ok.ok, true);
  assert.equal(seen[0].pathname, "/api/v1/characters/rank-history");
  assert.equal(seen[0].searchParams.get("characterName"), "상세");
  assert.equal(seen[0].searchParams.get("serverName"), "아만");
  assert.equal(seen[0].searchParams.get("metric"), "ITEM_LEVEL");
  await requestRankHistory("상세", "아만", null, origin, { fetcher });
  assert.equal(seen[1].searchParams.has("metric"), false);
  const failing = (async () => Response.json({ code: "STATS_UNAVAILABLE", message: "secret" }, { status: 503 })) as unknown as typeof fetch;
  assert.deepEqual(await requestRankHistory("상세", "아만", null, origin, { fetcher: failing }), {
    ok: false,
    error: { code: "STATS_UNAVAILABLE", status: 503 },
  });
});

test("a 429 from the STATS limiter stays the client's limit (not a 502)", async () => {
  const limited = (async () =>
    new Response(JSON.stringify({ code: "CLIENT_RATE_LIMITED", message: "", data: null }), {
      status: 429,
      headers: { "Content-Type": "application/json", "Retry-After": "30" },
    })) as unknown as typeof fetch;
  const answer = await requestRankHistory("상세", "아만", null, "http://127.0.0.1:8080", { fetcher: limited });
  assert.equal(answer.ok, false);
  if (!answer.ok) {
    assert.equal(answer.error.code, "CLIENT_RATE_LIMITED");
    assert.equal(answer.error.status, 429);
  }
});

test("RANK_HISTORY is fail-closed: exactly 'on' only", () => {
  assert.equal(isRankHistoryEnabled({}), false);
  assert.equal(isRankHistoryEnabled({ RANK_HISTORY: "off" }), false);
  assert.equal(isRankHistoryEnabled({ RANK_HISTORY: "true" }), false);
  assert.equal(isRankHistoryEnabled({ RANK_HISTORY: "1" }), false);
  assert.equal(isRankHistoryEnabled({ RANK_HISTORY: " ON " }), true);
});
