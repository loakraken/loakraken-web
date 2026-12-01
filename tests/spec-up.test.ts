import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { NO_EDITS } from "../lib/combat-power/model";
import { costPriceNote, costRoom, editsFor, gearTypeOf, groupStages, gemTarget, keepOrder, koreanGold, readTry, readTryPath, splitCandidates, tryParam, tryPathParam } from "../lib/spec-up/model";
import { requestSpecUp } from "../lib/spec-up/upstream";
import { isSpecUpEnvelope } from "../lib/spec-up/validate";

const fixture = (name: string) =>
  JSON.parse(readFileSync(new URL(`./spec-up-fixtures/${name}`, import.meta.url), "utf8"));

test("gold reads in Korean units with every digit kept", () => {
  assert.equal(koreanGold(0), "0");
  assert.equal(koreanGold(850), "850");
  assert.equal(koreanGold(10_000), "1만");
  assert.equal(koreanGold(12_340), "1만 2,340");
  assert.equal(koreanGold(620_000), "62만");
  assert.equal(koreanGold(2_620_000), "262만");
  assert.equal(koreanGold(123_456_789), "1억 2,345만 6,789");
  assert.equal(koreanGold(-5_000), "−5,000");
});

test("a cost cell holds the room of a longer cost of the same size", () => {
  assert.equal(costRoom(620_000), "888만 8,888G");
  assert.equal(costRoom(2_620_000), "8,888만 8,888G");
  assert.equal(costRoom(12_340_000), "88,888만 8,888G");
  assert.equal(costRoom(5_000), "8만 8,888G");
  assert.equal(costRoom(123_456_789), "88억 8,888만 8,888G");
  // ×1.37 of the original stays within the room (as wide or narrower).
  for (const a of [620_000, 2_620_000, 9_000, 75_000_000])
    assert.ok(`${koreanGold(Math.round(a * 1.37) + 9_400)}G`.length <= costRoom(a).length, String(a));
});

test("a refresh keeps listed rows in place; new ones follow, a new sort starts over", () => {
  const rows = fixture("character-spec-up.json").data.candidates.slice(0, 3);
  const [a, b, c] = rows;
  // The backend now ranks c first: the rows on screen stay a, b, c.
  assert.deepEqual(keepOrder([c, a, b], [a.id, b.id, c.id]).map((r) => r.id), [a.id, b.id, c.id]);
  // A candidate not shown before goes after them, one gone is simply left out.
  assert.deepEqual(keepOrder([c, a], [a.id, b.id]).map((r) => r.id), [a.id, c.id]);
  assert.deepEqual(keepOrder([c, a, b], null).map((r) => r.id), [c.id, a.id, b.id]);
});

test("backend samples pass the contract, a changed code does not", () => {
  for (const name of ["character-spec-up.json", "character-spec-up-pending.json"])
    assert.ok(isSpecUpEnvelope(fixture(name)), name);
  assert.equal(isSpecUpEnvelope({ ...fixture("character-spec-up.json"), code: "OTHER" }), false);
  // A new kind or status string is not a contract break.
  const added = fixture("character-spec-up.json");
  added.data.candidates[0].kind = "NEW_KIND";
  added.data.candidates[0].cost.status = "ESTIMATED";
  assert.ok(isSpecUpEnvelope(added));
});

test("OK rows keep the backend order; the rest fold one line per reason", () => {
  const { candidates } = fixture("character-spec-up.json").data;
  const { ok, folded } = splitCandidates(candidates);
  assert.deepEqual(ok.map((c) => c.id), ["GEM_LEVEL:0:9", "GEM_LEVEL:0:10", "EQUIPMENT_QUALITY:0:100"]);
  const model = folded.find((f) => f.code === "MODEL_UNCONFIRMED");
  assert.ok(model);
  assert.ok(model.kinds.includes("재련") && model.kinds.includes("카르마"));
  assert.equal(new Set(folded.map((f) => f.code)).size, folded.length, "one line per reason code");
  assert.equal(
    folded.reduce((n, f) => n + f.candidates.length, 0) + ok.length,
    candidates.length,
    "no candidate is lost",
  );
  // The unranked part is in a fixed order whatever order the list came in
  // (a new order moved its rows on screen, #857 review).
  assert.deepEqual(splitCandidates([...candidates].reverse()).folded, folded);
});

test("적용해 보기 turns a change into simulator inputs, through the URL", () => {
  const gem = { kind: "GEM_LEVEL", slot: 0, index: null, level: 10, refine: null, quality: null, name: null };
  assert.deepEqual(editsFor(readTry(tryParam(gem)), NO_EDITS)?.gems, { 0: 10 });
  const quality = { ...gem, kind: "EQUIPMENT_QUALITY", slot: null, level: null, index: 0, quality: 100 };
  assert.deepEqual(editsFor(quality, NO_EDITS)?.quality, { 0: 100 });
  const engraving = { ...gem, kind: "ENGRAVING_LEVEL", slot: null, level: 4, name: "원한" };
  assert.deepEqual(editsFor(engraving, NO_EDITS)?.engraving, { 원한: 4 });
  // Refine (#1567): the weapon's step comes in; armour's, or one whose slot is unknown, does not (api #884).
  const gearType = gearTypeOf({ loadout: { equipment: [{ type: "무기" }, { type: "투구" }] } } as never);
  const refine = { ...gem, kind: "EQUIPMENT_REFINE", slot: null, level: null, index: 0, refine: 21 };
  assert.deepEqual(editsFor(readTry(tryParam(refine)), NO_EDITS, gearType)?.refine, { 0: 21 });
  assert.equal(editsFor({ ...refine, index: 1 }, NO_EDITS, gearType), null, "armour refine stays 준비 중");
  assert.equal(editsFor(refine, NO_EDITS), null, "no character, no slot");
  assert.equal(editsFor({ ...refine, index: 7 }, NO_EDITS, gearType), null, "no such slot");
  assert.equal(editsFor({ ...refine, refine: null }, NO_EDITS, gearType), null);
  // 완갑 (api #809): level and grade into 팔 보호구; without a grade the worn one stays.
  const guard = { ...gem, kind: "ARM_GUARD", slot: null, level: 18, grade: "유물" };
  assert.deepEqual(editsFor(guard, NO_EDITS)?.armGuard, { level: 18, grade: "유물" });
  assert.deepEqual(editsFor({ ...guard, grade: null }, NO_EDITS)?.armGuard, { level: 18 });
  assert.equal(editsFor({ ...guard, level: null }, NO_EDITS), null);
  // Through the address (#1256 codex P1): path → ?try= → edits keeps level and grade.
  const [back] = readTryPath(tryPathParam([guard]));
  assert.equal(back.grade, "유물");
  assert.deepEqual(editsFor(back, NO_EDITS)?.armGuard, { level: 18, grade: "유물" });
  assert.deepEqual(editsFor(readTry(tryParam(guard)), NO_EDITS)?.armGuard, { level: 18, grade: "유물" });
  // An unknown grade from a hand-written address is not read.
  assert.equal(readTry(JSON.stringify({ ...guard, grade: "<b>" }))?.grade, undefined);
  // 연마 path step lines (api #951): option and grade, or NONE without a grade, through the address.
  const polish = { ...gem, kind: "POLISH", slot: null, level: null, index: 3, line: 0, option: "추가 피해 %", grade: "HIGH" };
  const swapped = editsFor(readTry(tryParam(polish)), NO_EDITS);
  assert.deepEqual([swapped?.polish, swapped?.polishOption], [{ "3:0": "HIGH" }, { "3:0": "추가 피해 %" }]);
  const none = { ...polish, line: 2, option: "NONE", grade: null };
  const dropped = editsFor(readTry(tryParam(none)), { ...NO_EDITS, polish: { "3:2": "MID" } });
  assert.deepEqual([dropped?.polish, dropped?.polishOption], [{}, { "3:2": "NONE" }], "a NONE line keeps no grade");
  // A change that cannot be sent as it is opens nothing: no grade on a named option, no line, a list row's
  // line text (grade null), or a grade the request does not know.
  assert.equal(editsFor({ ...polish, grade: null }, NO_EDITS), null);
  assert.equal(editsFor({ ...polish, line: null }, NO_EDITS), null);
  assert.equal(editsFor({ ...polish, option: "추가 피해 +2.60%", grade: null }, NO_EDITS), null);
  assert.equal(editsFor({ ...polish, grade: "유물" }, NO_EDITS), null);
  assert.equal(readTry(JSON.stringify({ ...polish, grade: "<b>" }))?.grade, undefined);
  assert.equal(readTry(JSON.stringify({ ...polish, option: "x".repeat(33) }))?.option, null);
  assert.equal(editsFor(null, NO_EDITS), null);
  assert.equal(readTry("{"), null);
  assert.equal(readTry(JSON.stringify({ slot: 1 })), null);
  assert.equal(readTry(JSON.stringify({ kind: "GEM_LEVEL", slot: "0", level: 10 }))?.slot, null);
});

test("the proxy checks the name and sends sort and limit", async () => {
  assert.deepEqual(await requestSpecUp("", null, "http://backend.test"), {
    ok: false,
    error: { code: "INVALID_REQUEST", status: 400 },
  });
  let seen = "";
  const fetcher = (async (url: URL | string) => {
    seen = String(url);
    return new Response(JSON.stringify(fixture("character-spec-up.json")), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;
  const result = await requestSpecUp("스펙캐시", "DELTA", "http://backend.test", { fetcher });
  assert.equal(result.ok, true);
  const url = new URL(seen);
  assert.equal(url.pathname, "/api/v1/characters/spec-up");
  assert.equal(url.searchParams.get("characterName"), "스펙캐시");
  assert.equal(url.searchParams.get("sort"), "DELTA");
  assert.equal(url.searchParams.get("limit"), "50");
  await requestSpecUp("스펙캐시", "WRONG", "http://backend.test", { fetcher });
  assert.equal(new URL(seen).searchParams.get("sort"), null, "an unknown sort is not forwarded");
});

test("disabled and not-cached answers keep their codes", async () => {
  for (const [name, code] of [
    ["character-spec-up-disabled.json", "SPEC_UP_DISABLED"],
    ["character-spec-up-not-cached.json", "CHARACTER_NOT_CACHED"],
  ] as const) {
    const fetcher = (async () =>
      new Response(JSON.stringify(fixture(name)), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      })) as typeof fetch;
    const result = await requestSpecUp("스펙캐시", null, "http://backend.test", { fetcher });
    assert.deepEqual(result.ok ? null : result.error.code, code);
  }
});

test("a 광휘 gem row keeps its name and adds its role (겁화·작열); other targets stay", () => {
  assert.equal(gemTarget("터닝 슬래쉬 · 6레벨 광휘", "DAMAGE"), "터닝 슬래쉬 · 6레벨 광휘(겁화)");
  assert.equal(gemTarget("터닝 슬래쉬 · 6레벨 광휘", "COOLDOWN"), "터닝 슬래쉬 · 6레벨 광휘(작열)");
  // Already a 겁화/작열 gem, no role, or a role this screen does not know: as it comes.
  assert.equal(gemTarget("테스트 스킬 · 8레벨 겁화", "DAMAGE"), "테스트 스킬 · 8레벨 겁화");
  assert.equal(gemTarget("터닝 슬래쉬 · 6레벨 광휘", null), "터닝 슬래쉬 · 6레벨 광휘");
  assert.equal(gemTarget("터닝 슬래쉬 · 6레벨 광휘", "SOMETHING_NEW"), "터닝 슬래쉬 · 6레벨 광휘");
  assert.equal(gemTarget("운명의 업화 무기", "DAMAGE"), "운명의 업화 무기");
});

test("a gem cost shows its price time; a last-known (stale) price never reads as current", () => {
  const now = Date.parse("2026-10-25T12:00:00Z"); // 21:00 KST
  assert.deepEqual(costPriceNote({ priceObservedAt: "2026-10-25T11:55:00Z", stale: false }, now), { stale: false, text: "20:55 시세" });
  assert.deepEqual(costPriceNote({ priceObservedAt: "2026-10-25T00:30:00Z", stale: true }, now), { stale: true, text: "이전 시세 09:30" });
  // Not today (KST): the date too.
  assert.deepEqual(costPriceNote({ priceObservedAt: "2026-10-24T12:05:00Z", stale: true }, now), { stale: true, text: "이전 시세 10.24 21:05" });
  // No price time (not a gem cost, or an older backend): nothing.
  assert.equal(costPriceNote({ priceObservedAt: null, stale: null }, now), null);
  assert.equal(costPriceNote({}, now), null);
  assert.equal(costPriceNote(null, now), null);
});

test("stages of one target group under their best stage, in the list's order (#26)", () => {
  const row = (id: string, change: Record<string, unknown> | null) => ({ id, change }) as unknown as Parameters<typeof groupStages>[0][number];
  const eng = (level: number) => ({ kind: "ENGRAVING_LEVEL", slot: null, index: null, level, refine: null, quality: null, name: "원한", grade: null });
  const gem = (slot: number, level: number) => ({ kind: "GEM_LEVEL", slot, index: null, level, refine: null, quality: null, name: null, grade: null });
  const list = [row("e2", eng(2)), row("g0-9", gem(0, 9)), row("e4", eng(4)), row("g1-9", gem(1, 9)), row("g0-10", gem(0, 10)), row("x", null), row("e3", eng(3))];
  const groups = groupStages(list);
  assert.deepEqual(groups.map((g) => g.head.id), ["e2", "g0-9", "g1-9", "x"]);
  assert.deepEqual(groups[0].more.map((c) => c.id), ["e4", "e3"]);
  assert.deepEqual(groups[1].more.map((c) => c.id), ["g0-10"]);
  // Cores (api #1259 shape: slot, index and name null): one target per slotIndex, its points as stages (F1 12-02).
  const core = (slotIndex: number, point: number) => ({ kind: "ARK_GRID_CORE", slot: null, index: null, level: null, refine: null, quality: null, name: null, grade: "유물", slotIndex, point });
  const cores = groupStages([row("c0-17", core(0, 17)), row("c1-17", core(1, 17)), row("c0-18", core(0, 18)), row("c2-17", core(2, 17)), row("c1-18", core(1, 18))]);
  assert.deepEqual(cores.map((g) => g.head.id), ["c0-17", "c1-17", "c2-17"]);
  assert.deepEqual(cores.map((g) => g.more.map((c) => c.id)), [["c0-18"], ["c1-18"], []]);
  assert.deepEqual(groups[2].more, []);
  assert.deepEqual(groups[3].more, []);
});
test("a kind the web does not know yet reads 기타 everywhere and opens nothing (PM 총괄 11-15, api adds kinds first)", async () => {
  const { kindLabel, UNKNOWN_KIND_LABEL } = await import("../lib/spec-up/model");
  const { stepKindLabel, simulatorPath } = await import("../lib/spec-up/goal");
  assert.equal(kindLabel("POLISH"), "연마");
  assert.equal(kindLabel("NEW_KIND"), UNKNOWN_KIND_LABEL);
  assert.equal(kindLabel("constructor"), UNKNOWN_KIND_LABEL);
  assert.equal(stepKindLabel("NEW_KIND"), "기타 단계");
  assert.equal(stepKindLabel("constructor"), "기타 단계");
  // The list folds it under its reason with the 기타 label, not its code.
  const { candidates } = fixture("character-spec-up.json").data;
  const odd = { ...candidates.find((c: { status: string }) => c.status !== "OK"), id: "NEW_KIND:0", kind: "NEW_KIND" };
  const { folded } = splitCandidates([...candidates, odd]);
  const line = folded.find((f) => f.candidates.some((c) => c.id === "NEW_KIND:0"));
  assert.ok(line?.kinds.includes(UNKNOWN_KIND_LABEL));
  assert.ok(!folded.some((f) => f.kinds.includes("NEW_KIND")));
  // No simulator edit for it, and a path step of that kind is skipped, not sent.
  const change = { kind: "NEW_KIND", slot: 0, index: 0, level: 1, refine: null, quality: null, name: "x" };
  assert.equal(editsFor(change, NO_EDITS), null);
  const step = { kind: "NEW_KIND", change, changes: [change] } as unknown as Parameters<typeof simulatorPath>[0][number];
  assert.deepEqual(simulatorPath([step]), { changes: [], skipped: 1 });
});

test("연마 rows with a combat-power gain carry one fixed basis line; without one, or another kind, none (PM 총괄 11-15)", async () => {
  const { polishBasis, POLISH_BASIS } = await import("../lib/spec-up/model");
  assert.equal(polishBasis({ kind: "POLISH", deltaCombatPower: 12.5 }), POLISH_BASIS);
  assert.equal(polishBasis({ kind: "POLISH", deltaCombatPower: 0 }), POLISH_BASIS);
  // The api flag off: no ΔCP on 연마 rows, so the line stays hidden.
  assert.equal(polishBasis({ kind: "POLISH", deltaCombatPower: null }), null);
  assert.equal(polishBasis({ kind: "GEM_LEVEL", deltaCombatPower: 30 }), null);
  // 계산 검증's wording (11-15 14:05): flat-value lines dropped; in the already-both-상 case the flat line is replaced.
  assert.match(POLISH_BASIS, /^점수에 쓰는 연마 효과 두 줄을 이 후보의 등급으로 바꾼 장신구로 셈해요\./);
  assert.match(POLISH_BASIS, /고정값 공격력·무기 공격력 줄은 빼고/);
  assert.match(POLISH_BASIS, /고정값 줄을 이 후보의 고정값 줄로 바꿔/);
});
