import assert from "node:assert/strict";
import test from "node:test";
import { cleanRoster, keyLevelFor, memberOf, rosterOf, rosterServers } from "../lib/tools/hell-roster";
import type { SiblingsEnvelope } from "../lib/character/validate";

const LEVELS = [1640, 1700, 1730, 1750];

// X4 (a) (web #1975): a character's card sets the highest key level it can enter.
test("hell roster: key level = the highest entry level at or below the item level", () => {
  for (const [itemLevel, level] of [
    [1760.83, 1750],
    [1750, 1750],
    [1749.99, 1730],
    [1745, 1730],
    [1712.5, 1700],
    [1700, 1700],
    [1650, 1640],
    [1640, 1640],
    [1639.99, null],
    [0, null],
  ] as const)
    assert.equal(keyLevelFor(itemLevel, LEVELS), level, String(itemLevel));
  assert.equal(keyLevelFor(1745, [1750, 1640, 1730, 1700]), 1730, "any order of levels");
});

test("hell roster: the answer kept highest item level first, ties by name, nothing else taken", () => {
  const envelope = {
    code: "CHARACTER_SIBLINGS_SUCCESS",
    message: "",
    data: {
      characterName: "지옥원정대",
      fetchedAt: "2026-11-28T01:00:00Z",
      refreshAvailableAt: null,
      siblings: [
        { characterName: "지옥원정대", serverName: "아만", className: "블래스터", characterLevel: 70, itemLevel: 1712.5 },
        { characterName: "나", serverName: "아만", className: "바드", characterLevel: 70, itemLevel: 1760.83 },
        { characterName: "가", serverName: "루페온", className: "버서커", characterLevel: 70, itemLevel: 1760.83 },
      ],
    },
  } as unknown as SiblingsEnvelope;
  assert.deepEqual(rosterOf(envelope), {
    name: "지옥원정대",
    fetchedAt: "2026-11-28T01:00:00Z",
    members: [
      { characterName: "가", className: "버서커", itemLevel: 1760.83, serverName: "루페온" },
      { characterName: "나", className: "바드", itemLevel: 1760.83, serverName: "아만" },
      { characterName: "지옥원정대", className: "블래스터", itemLevel: 1712.5, serverName: "아만" },
    ],
    picked: null,
  });
});

// Row 13: the cards by server, from the server the roster api already sends (no other call).
test("hell roster: cards by server, the asked character's server first, then by highest item level", () => {
  const roster = rosterOf(
    envelopeOf([
      { ...member("지옥섞임", "블래스터", 1712.5), serverName: "아만" },
      { ...member("루페온하나", "버서커", 1760.83), serverName: "루페온" },
      { ...member("카단하나", "바드", 1750), serverName: "카단" },
      { ...member("아만둘", "바드", 1650), serverName: "아만" },
    ]),
  )!;
  assert.deepEqual(
    rosterServers(roster).map((g) => [g.server, g.members.map((m) => m.characterName)]),
    [
      ["아만", ["지옥섞임", "아만둘"]],
      ["루페온", ["루페온하나"]],
      ["카단", ["카단하나"]],
    ],
  );
  // One server: one group (drawn as the plain list).
  assert.equal(rosterServers(rosterOf(envelopeOf([member("지옥섞임"), member("아만둘")]))!).length, 1);
  // An odd or missing server is read as unknown; the member stays.
  assert.equal(memberOf({ ...member("바드둘"), serverName: 7 })?.serverName, null);
  assert.equal(memberOf({ ...member("바드둘"), serverName: "x".repeat(21) })?.serverName, null);
  const noServer: Record<string, unknown> = { ...member("바드둘") };
  delete noServer.serverName;
  assert.equal(memberOf(noServer)?.serverName, null);
});

test("hell roster: the asked name in any case or with stray spaces still puts its own server first (#2073 P3)", () => {
  const m = (characterName: string, serverName: string, itemLevel: number) => ({ characterName, className: "바드", itemLevel, serverName });
  const members = [m("Top1", "루페온", 1760), m("MyBard", "아만", 1700)];
  for (const name of ["MyBard", "mybard", " MYBARD ", "My Bard"])
    assert.deepEqual(rosterServers({ name, members }).map((g) => g.server), ["아만", "루페온"], JSON.stringify(name));
  // Another name: no own server, by highest item level.
  assert.deepEqual(rosterServers({ name: "Other", members }).map((g) => g.server), ["루페온", "아만"]);
});

test("hell roster: a roster kept before servers reads back with no server, still one group", () => {
  const kept = cleanRoster({
    name: "지옥원정대",
    fetchedAt: "2026-11-28T01:00:00Z",
    members: [
      { characterName: "지옥원정대", className: "블래스터", itemLevel: 1712.5 },
      { characterName: "나", className: "바드", itemLevel: 1760.83 },
    ],
    picked: "나",
  })!;
  assert.deepEqual(kept.members.map((m) => m.serverName), [null, null]);
  assert.equal(kept.picked, "나");
  assert.equal(rosterServers(kept).length, 1);
});

const envelopeOf = (siblings: unknown[], extra: Record<string, unknown> = {}) =>
  ({
    code: "CHARACTER_SIBLINGS_SUCCESS",
    message: "",
    data: { characterName: "지옥섞임", fetchedAt: "2026-11-28T01:00:00Z", refreshAvailableAt: null, siblings, ...extra },
  }) as unknown as SiblingsEnvelope;
const member = (characterName: unknown, className: unknown = "바드", itemLevel: unknown = 1700) => ({
  characterName,
  serverName: "아만",
  className,
  characterLevel: 70,
  itemLevel,
});

// PM-프론트 #1976 P3: names by the site's rule, so real names are kept.
test("hell roster: real names stay (12 Hangul, digits, mixed case); a name with a space or a sign does not", () => {
  for (const name of ["가나다라마바사아자차카타", "Ab12Cd", "지옥99", "abcdefghijklmnop", "ＡＢ"])
    assert.equal(memberOf(member(name))?.characterName, name, name);
  for (const name of ["", " ", "나쁜 이름", "또<나쁨>", "a'b", 12])
    assert.equal(memberOf(member(name)), null, String(name));
  assert.equal(memberOf(member("바드", "x".repeat(31))), null, "a class name past 30");
  assert.equal(memberOf(member("바드", "바드", "1700")), null);
  assert.equal(memberOf(null), null);
});

test("hell roster: one bad member is dropped, the rest kept; nothing left reads as no roster", () => {
  const roster = rosterOf(envelopeOf([member("지옥섞임", "블래스터", 1712.5), member("나쁜 이름", "도화가", 1760), member("Ab12Cd", "버서커", 1745)]));
  assert.deepEqual(
    roster?.members.map((m) => m.characterName),
    ["Ab12Cd", "지옥섞임"],
  );
  assert.equal(rosterOf(envelopeOf([member("나쁜 이름"), member("또<나쁨>")])), null);
  assert.equal(rosterOf(envelopeOf([member("지옥섞임")], { fetchedAt: "어제" })), null);
  // A name listed twice is kept once.
  assert.equal(rosterOf(envelopeOf([member("지옥둘"), member("지옥둘")]))?.members.length, 1);
});

test("hell roster: a stored roster keeps its good members; a bad roster-level field or no member left reads as none", () => {
  const good = {
    name: "지옥원정대",
    fetchedAt: "2026-11-28T01:00:00Z",
    members: [{ characterName: "지옥둘", className: "바드", itemLevel: 1760.83 }],
    picked: "지옥둘",
  };
  // A roster kept before servers reads back whole, its members with no server (row 13).
  const kept = { ...good, members: good.members.map((m) => ({ ...m, serverName: null })) };
  assert.deepEqual(cleanRoster(good), kept);
  assert.equal(cleanRoster({ ...good, picked: "남" })?.picked, null);
  const mixed = cleanRoster({
    ...good,
    members: [...good.members, { characterName: "a b", className: "바드", itemLevel: 1700 }, null, { characterName: "지옥셋", className: "바드", itemLevel: "1745" }],
  });
  assert.deepEqual(mixed?.members, kept.members);
  for (const bad of [
    null,
    [],
    "x",
    { ...good, name: "" },
    { ...good, name: "<script>" },
    { ...good, fetchedAt: "어제" },
    { ...good, members: "x" },
    { ...good, members: [] },
    { ...good, members: [{ characterName: "a b", className: "바드", itemLevel: 1700 }] },
  ])
    assert.equal(cleanRoster(bad), null, JSON.stringify(bad));
});