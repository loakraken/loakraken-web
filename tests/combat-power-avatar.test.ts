// 아바타 등급 in the simulator (api #1169, AVATAR_GRADE; its switch off by default).
import assert from "node:assert/strict";
import test from "node:test";
import {
  AVATAR_ALL,
  NO_EDITS,
  avatarGradeName,
  avatarGradeOf,
  avatarPartName,
  currentAvatar,
  kindName,
  parseSimulateRequest,
  setAvatarGrade,
  toChanges,
  type AvatarRow,
  type Current,
  type Edits,
} from "../lib/combat-power/model";
import { applySaved, parseSaved, serializeSaved, type Identity } from "../lib/combat-power/history";

const on = { avatarParts: ["WEAPON", "HEAD", "TOP", "BOTTOM", "ALL"], avatarTargetGrades: ["LEGENDARY", "HERO", "NONE"] };
const off = { avatarParts: [], avatarTargetGrades: [] };
const row = (part: string, grade: string, extra: Partial<AvatarRow> = {}): AvatarRow => ({
  part,
  grade,
  overlay: false,
  onePiece: false,
  ...extra,
});
const worn = [row("WEAPON", "LEGENDARY"), row("HEAD", "HERO"), row("TOP", "LEGENDARY"), row("BOTTOM", "RARE")];
const base: Current = { gems: [], gear: [] };
const withAvatar = (grades: readonly AvatarRow[] = worn, options = on): Current => ({ ...base, avatar: currentAvatar(grades, options) });
const edit = (avatar: Record<string, string>): Edits => ({ ...NO_EDITS, avatar });
const range = { min: 10, max: 25 };

test("switch off: no avatar card and no AVATAR_GRADE change, whatever the edits say", () => {
  // Lists empty (the api's switch off), or no rows (an api before #1169, or the 2부 guard).
  assert.equal(currentAvatar(worn, off), null);
  assert.equal(currentAvatar(worn, { avatarParts: on.avatarParts, avatarTargetGrades: [] }), null);
  assert.equal(currentAvatar(worn, { avatarParts: [], avatarTargetGrades: on.avatarTargetGrades }), null);
  assert.equal(currentAvatar([], on), null);
  assert.equal(currentAvatar(undefined, on), null);
  assert.equal(currentAvatar(worn, null), null);
  // A saved edit from a day the switch was on sends nothing while it is off.
  for (const current of [withAvatar(worn, off), base])
    assert.deepEqual(toChanges(edit({ TOP: "HERO", ALL: "NONE" }), current, range), []);
});

test("switch on: the rows the options offer, a one-piece avatar as one row (TOP changes 상의 and 하의)", () => {
  const avatar = currentAvatar(worn, on);
  assert.deepEqual(avatar?.rows.map((r) => r.part), ["WEAPON", "HEAD", "TOP", "BOTTOM"]);
  assert.deepEqual(avatar?.grades, ["LEGENDARY", "HERO", "NONE"]);
  const onePiece = [row("WEAPON", "HERO"), row("HEAD", "HERO"), row("TOP", "LEGENDARY", { onePiece: true }), row("BOTTOM", "LEGENDARY", { onePiece: true })];
  assert.deepEqual(currentAvatar(onePiece, on)?.rows.map((r) => r.part), ["WEAPON", "HEAD", "TOP"]);
  // A part the options do not offer is not a row; a target that is not a grade code is not offered.
  const partial = currentAvatar(worn, { avatarParts: ["TOP", "ALL"], avatarTargetGrades: ["HERO", "hero", "전설"] });
  assert.deepEqual(partial?.rows.map((r) => r.part), ["TOP"]);
  assert.deepEqual(partial?.grades, ["HERO"]);
});

test("only real differences go out, one change per part, in the api's shape", () => {
  const current = withAvatar();
  assert.deepEqual(toChanges(edit({ TOP: "HERO", HEAD: "HERO", BOTTOM: "NONE" }), current, range), [
    { kind: "AVATAR_GRADE", part: "TOP", grade: "HERO" },
    { kind: "AVATAR_GRADE", part: "BOTTOM", grade: "NONE" },
  ]);
  // A grade the options do not offer (RARE, a code typed in by hand) is not sent.
  assert.deepEqual(toChanges(edit({ BOTTOM: "RARE", HEAD: "MYTHIC" }), current, range), []);
  // On a one-piece avatar a BOTTOM edit (an old save) is not sent: TOP stands for both.
  const onePiece = withAvatar([row("WEAPON", "HERO"), row("TOP", "LEGENDARY", { onePiece: true }), row("BOTTOM", "LEGENDARY", { onePiece: true })]);
  assert.deepEqual(toChanges(edit({ BOTTOM: "HERO" }), onePiece, range), []);
  assert.deepEqual(toChanges(edit({ TOP: "HERO" }), onePiece, range), [{ kind: "AVATAR_GRADE", part: "TOP", grade: "HERO" }]);
});

test("전체 is one ALL change, never beside parts, and nothing when every part already wears it", () => {
  const current = withAvatar();
  assert.deepEqual(toChanges(edit({ ALL: "HERO" }), current, range), [{ kind: "AVATAR_GRADE", part: "ALL", grade: "HERO" }]);
  const same = withAvatar([row("WEAPON", "HERO"), row("HEAD", "HERO")]);
  assert.deepEqual(toChanges(edit({ ALL: "HERO" }), same, range), []);
  // ALL not offered: not sent.
  const noAll = withAvatar(worn, { ...on, avatarParts: ["WEAPON", "HEAD", "TOP", "BOTTOM"] });
  assert.deepEqual(toChanges(edit({ ALL: "HERO" }), noAll, range), []);
});

test("one part set while 전체 is set: 전체 spreads to the other rows, so each row shows what is sent", () => {
  const rows = currentAvatar(worn, on)!.rows;
  const next = setAvatarGrade(edit({ ALL: "HERO" }), rows, "TOP", "NONE");
  assert.deepEqual(next.avatar, { WEAPON: "HERO", HEAD: "HERO", TOP: "NONE", BOTTOM: "HERO" });
  assert.deepEqual(
    toChanges(next, withAvatar(), range).map((c) => `${c.part}:${c.grade}`),
    ["WEAPON:HERO", "TOP:NONE", "BOTTOM:HERO"],
  );
  assert.equal(avatarGradeOf(edit({ ALL: "HERO" }), worn[0]), "HERO");
  assert.equal(avatarGradeOf(edit({ ALL: "HERO", WEAPON: "NONE" }), worn[0]), "NONE");
  assert.equal(avatarGradeOf(NO_EDITS, worn[3]), "RARE");
});

test("names: the game's own words; a grade or part this screen does not know reads neutrally, never the code", () => {
  assert.equal(kindName("AVATAR_GRADE"), "아바타 등급");
  assert.deepEqual(["LEGENDARY", "HERO", "RARE", "NONE", "UNKNOWN"].map(avatarGradeName), ["전설", "영웅", "희귀", "없음", "읽지 못함"]);
  assert.equal(avatarGradeName("MYTHIC"), "다른 등급");
  assert.equal(avatarGradeName("toString"), "다른 등급");
  assert.deepEqual(["WEAPON", "HEAD", "TOP", "BOTTOM"].map(avatarPartName), ["무기", "머리", "상의", "하의"]);
  assert.equal(avatarPartName("CAPE"), "다른 부위");
});

test("the proxy guard takes AVATAR_GRADE as the api does and refuses what the api would 400", () => {
  const body = (...changes: unknown[]) => ({ characterName: "모험가", changes });
  const ok = parseSimulateRequest(body({ kind: "AVATAR_GRADE", part: "TOP", grade: "HERO" }, { kind: "AVATAR_GRADE", part: "WEAPON", grade: "NONE" }));
  assert.deepEqual(ok?.changes, [
    { kind: "AVATAR_GRADE", part: "TOP", grade: "HERO" },
    { kind: "AVATAR_GRADE", part: "WEAPON", grade: "NONE" },
  ]);
  assert.deepEqual(parseSimulateRequest(body({ kind: "AVATAR_GRADE", part: "ALL", grade: "LEGENDARY" }))?.changes, [
    { kind: "AVATAR_GRADE", part: "ALL", grade: "LEGENDARY" },
  ]);
  for (const bad of [
    [{ kind: "AVATAR_GRADE", part: "TOP" }],
    [{ kind: "AVATAR_GRADE", grade: "HERO" }],
    [{ kind: "AVATAR_GRADE", part: "CAPE", grade: "HERO" }],
    [{ kind: "AVATAR_GRADE", part: "TOP", grade: "hero" }],
    [{ kind: "AVATAR_GRADE", part: "TOP", grade: "영웅" }],
    [{ kind: "AVATAR_GRADE", part: "TOP", grade: "LEGENDARYXX" }],
    // Only the grades this kind takes (PM-프론트 #2037 P3): RARE is a worn grade, never a target.
    [{ kind: "AVATAR_GRADE", part: "TOP", grade: "RARE" }],
    [{ kind: "AVATAR_GRADE", part: "TOP", grade: "UNKNOWN" }],
    [{ kind: "AVATAR_GRADE", part: "TOP", grade: "MYTHIC" }],
    [{ kind: "AVATAR_GRADE", part: "TOP", grade: "HERO", level: 1 }],
    [{ kind: "AVATAR_GRADE", part: "TOP", grade: "HERO" }, { kind: "AVATAR_GRADE", part: "TOP", grade: "NONE" }],
    [{ kind: "AVATAR_GRADE", part: "ALL", grade: "HERO" }, { kind: "AVATAR_GRADE", part: "TOP", grade: "NONE" }],
    [{ kind: "AVATAR_GRADE", part: "TOP", grade: "NONE" }, { kind: "AVATAR_GRADE", part: "ALL", grade: "HERO" }],
  ])
    assert.equal(parseSimulateRequest(body(...bad)), null, JSON.stringify(bad));
  // part on another kind is not passed on.
  assert.deepEqual(parseSimulateRequest(body({ kind: "GEM_LEVEL", slot: 0, level: 7, part: "TOP" }))?.changes, [{ kind: "GEM_LEVEL", slot: 0, level: 7 }]);
});

test("saved inputs keep the avatar grades, aimed at the part as worn; another avatar worn is left out", () => {
  const identity = (
    rows: { part: string; grade: string; onePiece: boolean }[],
    parts: readonly string[] = on.avatarParts,
    grades: readonly string[] = on.avatarTargetGrades,
  ): Identity => ({
    gems: [],
    gear: [],
    polish: [],
    bracelet: [],
    engravings: [],
    stones: [],
    arkPassive: [],
    cores: [],
    avatar: { rows, parts, grades },
  });
  const was = identity(worn);
  const saved = parseSaved(serializeSaved(edit({ TOP: "HERO", WEAPON: "NONE" }), new Date("2026-11-29T12:00:00Z"), was))!;
  assert.deepEqual(saved.edits.avatar, { TOP: "HERO", WEAPON: "NONE" });
  // The same avatar worn: both come back.
  const same = applySaved(saved, was);
  assert.ok(!("legacy" in same));
  assert.deepEqual(!("legacy" in same) && same.edits.avatar, { TOP: "HERO", WEAPON: "NONE" });
  // 상의 changed in game since: that one is left out and counted.
  const now = identity([row("WEAPON", "LEGENDARY"), row("HEAD", "HERO"), row("TOP", "HERO"), row("BOTTOM", "RARE")]);
  const changed = applySaved(saved, now);
  assert.deepEqual(!("legacy" in changed) && [changed.edits.avatar, changed.skipped], [{ WEAPON: "NONE" }, 1]);
  // 전체 is aimed at every part: any part changed leaves it out.
  const all = parseSaved(serializeSaved(edit({ ALL: "HERO" }), new Date("2026-11-29T12:00:00Z"), was))!;
  assert.deepEqual(!("legacy" in applySaved(all, was)) && (applySaved(all, was) as { edits: Edits }).edits.avatar, { ALL: "HERO" });
  assert.deepEqual((applySaved(all, now) as { edits: Edits }).edits.avatar, {});
  // Read from storage: only parts the request names and grade codes; 전체 beside parts keeps 전체 alone.
  const text = (avatar: unknown) => JSON.stringify({ edits: { ...NO_EDITS, avatar }, savedAt: "2026-11-29T12:00:00Z" });
  assert.deepEqual(parseSaved(text({ TOP: "HERO", CAPE: "HERO", HEAD: "영웅", WEAPON: 2 }))?.edits.avatar, { TOP: "HERO" });
  assert.deepEqual(parseSaved(text({ ALL: "NONE", TOP: "HERO" }))?.edits.avatar, { ALL: "NONE" });
  // A part or grade the options no longer offer is not restored, and is counted (PM-프론트 #2037 P3).
  const narrower = applySaved(saved, identity(worn, ["WEAPON", "HEAD", "BOTTOM", "ALL"], ["LEGENDARY", "NONE"]));
  assert.deepEqual(!("legacy" in narrower) && [narrower.edits.avatar, narrower.skipped], [{ WEAPON: "NONE" }, 1]);
  const noneOffered = applySaved(saved, identity(worn, ["WEAPON", "HEAD", "TOP", "BOTTOM"], ["LEGENDARY"]));
  assert.deepEqual(!("legacy" in noneOffered) && [noneOffered.edits.avatar, noneOffered.skipped], [{}, 2]);
  // An older save has none.
  assert.deepEqual(parseSaved(JSON.stringify({ edits: { gemAll: 7 }, savedAt: "2026-11-01T00:00:00Z" }))?.edits.avatar, {});
  // A save made with the switch off (no rows) has no avatar targets, so an avatar edit in it never applies.
  const offSave = parseSaved(serializeSaved(edit({ [AVATAR_ALL]: "HERO" }), new Date("2026-11-29T12:00:00Z"), identity([])))!;
  assert.deepEqual((applySaved(offSave, was) as { edits: Edits }).edits.avatar, {});
});

test("a part the api could not read (UNKNOWN): the card is read-only, nothing is sent, saved avatar edits are skipped", () => {
  // #1169's final rule: an odd or missing 상의 % gives TOP and BOTTOM UNKNOWN (not one-piece); the api then refuses
  // every avatar edit for this character (PM-프론트 #2037 P2).
  const unread = [row("WEAPON", "HERO"), row("HEAD", "LEGENDARY"), row("TOP", "UNKNOWN"), row("BOTTOM", "UNKNOWN")];
  const avatar = currentAvatar(unread, on);
  assert.equal(avatar?.locked, true);
  assert.deepEqual(avatar?.rows.map((r) => r.part), ["WEAPON", "HEAD", "TOP", "BOTTOM"]);
  assert.equal(currentAvatar(worn, on)?.locked, false);
  // A hidden row counts too (a one-piece BOTTOM is not a row of its own).
  assert.equal(currentAvatar([row("TOP", "HERO", { onePiece: true }), row("BOTTOM", "UNKNOWN", { onePiece: true })], on)?.locked, true);
  const current: Current = { ...base, avatar };
  for (const avatarEdit of [{ WEAPON: "NONE" }, { ALL: "HERO" }, { TOP: "LEGENDARY", HEAD: "NONE" }] as Record<string, string>[])
    assert.deepEqual(toChanges(edit(avatarEdit), current, range), [], JSON.stringify(avatarEdit));
  // A saved avatar edit for this character is not restored, and is counted as skipped.
  const identity: Identity = {
    gems: [], gear: [], polish: [], bracelet: [], engravings: [], stones: [], arkPassive: [], cores: [],
    avatar: { ...avatar!, rows: unread },
  };
  const saved = parseSaved(serializeSaved(edit({ WEAPON: "NONE" }), new Date("2026-11-29T12:00:00Z"), identity))!;
  const applied = applySaved(saved, identity);
  assert.deepEqual(!("legacy" in applied) && [applied.edits.avatar, applied.skipped], [{}, 1]);
});