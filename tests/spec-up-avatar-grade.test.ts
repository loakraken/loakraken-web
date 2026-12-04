// 스펙업 아바타 등급 줄(api #1313): 웹 스위치 SPEC_UP_AVATAR_GRADE는 정확히 'on'일 때만(모든 호스트), 꺼지면 그 줄은 api가 보내지 않은
// 것처럼 빠진다. 종류 이름은 '아바타'. '적용해 보기'는 change.part · grade를 그대로 시뮬레이터의 아바타 편집(Edits.avatar[part])으로,
// ?try=로 넘겨도 그대로 돌아온다. 목록 줄이 보내지 않는 부위(ALL)나 등급(NONE · 그 밖)은 버튼이 없다. 크라켄 점수 정렬에서는 점수도
// 사유 코드도 없는 줄이라, 접힌 '아직 계산하지 않은 후보'가 아니라 순위 뒤 꼬리('—', 순위 없음)에 둔다(PM 총괄 12-04, A안).
import assert from "node:assert/strict";
import test from "node:test";
import { NO_EDITS } from "../lib/combat-power/model";
import {
  candidateKindLabel,
  editsFor,
  groupStages,
  hasRankKey,
  readTry,
  splitKrakenCandidates,
  tryParam,
  withAvatarRows,
  type Candidate,
  type SpecUpChange,
} from "../lib/spec-up/model";
import { isSpecUpAvatarGradeEnabled } from "../lib/tools/flags";

const change = (fields: Record<string, unknown>) =>
  ({ kind: "AVATAR_GRADE", slot: null, index: null, level: null, refine: null, quality: null, name: null, ...fields }) as unknown as SpecUpChange;

test("SPEC_UP_AVATAR_GRADE: on only when exactly 'on', on every host", () => {
  assert.equal(isSpecUpAvatarGradeEnabled({ SPEC_UP_AVATAR_GRADE: "on" }), true);
  assert.equal(isSpecUpAvatarGradeEnabled({ SPEC_UP_AVATAR_GRADE: " ON " }), true);
  for (const value of [undefined, "", "off", "true", "1", "yes"])
    for (const SITE_URL of ["http://localhost:3000", "https://loakraken.com"])
      assert.equal(isSpecUpAvatarGradeEnabled({ SPEC_UP_AVATAR_GRADE: value, SITE_URL }), false, `${value} ${SITE_URL}`);
});

test("off, the avatar rows are left out of the list; on, the list is as the api sent it", () => {
  const list = [{ kind: "GEM_LEVEL", id: "a" }, { kind: "AVATAR_GRADE", id: "b" }, { kind: "EQUIPMENT_REFINE", id: "c" }];
  assert.deepEqual(withAvatarRows(list, false).map((c) => c.id), ["a", "c"]);
  assert.deepEqual(withAvatarRows(list, true).map((c) => c.id), ["a", "b", "c"]);
  assert.equal(candidateKindLabel({ kind: "AVATAR_GRADE", change: change({ part: "TOP", grade: "HERO" }) }), "아바타");
});

test("'적용해 보기': the row's part and grade become the simulator's own avatar edit, sent as they came", () => {
  assert.deepEqual(editsFor(change({ part: "WEAPON", grade: "LEGENDARY" }), NO_EDITS)?.avatar, { WEAPON: "LEGENDARY" });
  assert.deepEqual(editsFor(change({ part: "BOTTOM", grade: "HERO" }), NO_EDITS)?.avatar, { BOTTOM: "HERO" });
  // Other edits stay as they were.
  assert.equal(editsFor(change({ part: "HEAD", grade: "HERO" }), { ...NO_EDITS, gemAll: 9 })?.gemAll, 9);
  // What a list row never sends opens nothing: ALL, NONE, a grade or part the web does not know, or none.
  for (const fields of [{ part: "ALL", grade: "HERO" }, { part: "TOP", grade: "NONE" }, { part: "TOP", grade: "RARE" }, { part: "LEG", grade: "HERO" }, { grade: "HERO" }, { part: "TOP" }])
    assert.equal(editsFor(change(fields), NO_EDITS), null, JSON.stringify(fields));
});

test("one row per part: a part's 영웅 and 전설 rows are one target, another part is its own", () => {
  const row = (part: string, grade: string) =>
    ({ id: `AVATAR_GRADE:${part}:${grade}`, kind: "AVATAR_GRADE", status: "OK", change: change({ part, grade }) }) as unknown as Candidate;
  const groups = groupStages([row("WEAPON", "HERO"), row("WEAPON", "LEGENDARY"), row("BOTTOM", "HERO"), row("BOTTOM", "LEGENDARY")]);
  assert.deepEqual(
    groups.map((g) => [g.head.id, ...g.more.map((c) => c.id)]),
    [
      ["AVATAR_GRADE:WEAPON:HERO", "AVATAR_GRADE:WEAPON:LEGENDARY"],
      ["AVATAR_GRADE:BOTTOM:HERO", "AVATAR_GRADE:BOTTOM:LEGENDARY"],
    ],
  );
});

test("?try= keeps the part and grade (the api's change, nulls and all)", () => {
  const back = readTry(tryParam(change({ part: "TOP", grade: "HERO" })));
  assert.equal(back?.part, "TOP");
  assert.equal(back?.grade, "HERO");
  assert.deepEqual(editsFor(back, NO_EDITS)?.avatar, { TOP: "HERO" });
  // A hand-edited address with a part the list never sends: neither comes back.
  const odd = readTry(JSON.stringify({ kind: "AVATAR_GRADE", part: "ALL", grade: "HERO" }));
  assert.equal(odd?.part, undefined);
  assert.equal(odd?.grade, undefined);
});

test("크라켄 점수 정렬: an avatar row (no score, no reason) is listed in the tail with no rank, not folded", () => {
  const row = (fields: Partial<Candidate>) =>
    ({ id: "x", kind: "GEM_LEVEL", status: "OK", deltaKrakenScore: null, krakenScorePer100kGold: null, ...fields }) as Candidate;
  const scored = row({ id: "GEM_LEVEL:0:9", deltaKrakenScore: 12, krakenScorePer100kGold: 3 });
  const avatar = row({ id: "AVATAR_GRADE:WEAPON:HERO", kind: "AVATAR_GRADE" });
  const unscored = row({ id: "GEM_LEVEL:1:9" });
  const { ok, folded } = splitKrakenCandidates([scored, avatar, unscored]);
  assert.deepEqual(ok.map((c) => c.id), ["GEM_LEVEL:0:9", "AVATAR_GRADE:WEAPON:HERO"]);
  assert.equal(hasRankKey("KRAKEN", avatar), false);
  // Any other OK row with no score still folds as before.
  assert.deepEqual(folded.flatMap((g) => g.candidates.map((c) => c.id)), ["GEM_LEVEL:1:9"]);
  // An avatar row the api could not compute (not OK) folds with its reason as any other.
  assert.deepEqual(splitKrakenCandidates([row({ id: "AVATAR_GRADE:TOP:HERO", kind: "AVATAR_GRADE", status: "UNSUPPORTED" })]).ok, []);
});
