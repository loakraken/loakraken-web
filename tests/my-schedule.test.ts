import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import {
  MY_ENTRIES_MAX,
  MY_ROOM_SCRIPT,
  MY_SCHEDULE_KEY,
  MY_TITLE_MAX,
  draftProblem,
  emptyMySchedule,
  entriesOn,
  fallsOn,
  isDate,
  parseMySchedule,
  pruneOld,
  readMySchedule,
  readShow,
  removeEntry,
  saveDraft,
  serializeMySchedule,
  type MyEntry,
} from "../lib/home/my-schedule";
import { saveMySchedule } from "../lib/home/my-schedule-store";

const entry = (over: Partial<MyEntry> = {}): MyEntry => ({
  id: "a",
  title: "길드 레이드",
  date: "2026-12-09",
  time: "21:00",
  weekly: false,
  ...over,
});

test("저장된 글이 없거나 우리 것이 아니면 빈 내 일정(예전 상태: 키 없음)", () => {
  for (const text of [null, undefined, "", "{", "[]", "null", '{"version":2,"entries":[]}', '{"version":1}', '{"version":1,"entries":{}}'])
    assert.deepEqual(parseMySchedule(text), emptyMySchedule(), String(text));
});

test("읽을 수 없는 항목만 빼고 나머지는 그대로, 모르는 필드는 버림", () => {
  const text = JSON.stringify({
    version: 1,
    extra: true,
    entries: [
      { ...entry(), color: "red" },
      { ...entry({ id: "b" }), date: "2026-02-30" },
      { ...entry({ id: "c" }), time: "24:00" },
      { ...entry({ id: "d" }), title: "   " },
      { ...entry({ id: "a" }), title: "같은 id" },
      { ...entry({ id: "e", weekly: true }), title: "x".repeat(MY_TITLE_MAX + 5) },
      { ...entry({ id: "f" }), weekly: "yes" },
      42,
      null,
    ],
  });
  const parsed = parseMySchedule(text);
  assert.deepEqual(
    parsed.entries.map((item) => [item.id, item.title.length, item.weekly]),
    [
      ["a", 6, false],
      ["e", MY_TITLE_MAX, true],
      ["f", 6, false],
    ],
  );
  assert.equal("color" in parsed.entries[0], false);
});

test("최대 개수를 넘어도 모두 읽어 다음 저장에서 잘리지 않고, 새로 넣기만 막는다(PM-프론트 #2385)", () => {
  const entries = Array.from({ length: MY_ENTRIES_MAX + 3 }, (_, i) => entry({ id: `n${i}` }));
  const read = parseMySchedule(JSON.stringify({ version: 1, entries }));
  assert.equal(read.entries.length, MY_ENTRIES_MAX + 3);
  const draft = { title: "레이드", date: "2026-12-09", time: "21:00", weekly: false };
  assert.equal(draftProblem(read, draft, null), "full");
  const changed = saveDraft(read, draft, "n52", "unused");
  assert.equal(parseMySchedule(serializeMySchedule(changed)).entries.length, MY_ENTRIES_MAX + 3);
});

test("읽을 수 없는 글(나중 버전 · 깨진 글)은 빈 내 일정으로 보이고 덮어쓰지 않는다(codex P2-1 #2385)", () => {
  for (const text of ['{"version":2,"entries":[{"id":"x"}]}', "{not json", "[]", "null", '{"version":"1","entries":[]}', '{"version":1}'])
    assert.deepEqual(readMySchedule(text), { schedule: emptyMySchedule(), unsupported: true }, text);
  for (const text of [null, undefined, ""]) assert.equal(readMySchedule(text).unsupported, false, String(text));
  const ok = JSON.stringify({ version: 1, entries: [entry()] });
  assert.deepEqual(readMySchedule(ok), { schedule: parseMySchedule(ok), unsupported: false });
  const store = new Map<string, string>();
  const g = globalThis as Record<string, unknown>;
  const before = g.window;
  g.window = {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
      removeItem: (key: string) => void store.delete(key),
    },
    dispatchEvent: () => true,
  };
  const one = saveDraft(emptyMySchedule(), { title: "레이드", date: "2026-12-09", time: "21:00", weekly: false }, null, "n1");
  try {
    for (const kept of ['{"version":2,"entries":[{"id":"x","title":"새 모양"}]}', "{not json"]) {
      store.set(MY_SCHEDULE_KEY, kept);
      assert.equal(saveMySchedule(one), false, kept);
      assert.equal(saveMySchedule(emptyMySchedule()), false, kept);
      assert.equal(store.get(MY_SCHEDULE_KEY), kept);
    }
    store.delete(MY_SCHEDULE_KEY);
    assert.equal(saveMySchedule(one), true);
    assert.equal(store.get(MY_SCHEDULE_KEY), serializeMySchedule(one));
    // Nothing left: the key goes, so the next load holds no room for 내 일정.
    assert.equal(saveMySchedule(emptyMySchedule()), true);
    assert.equal(store.has(MY_SCHEDULE_KEY), false);
  } finally {
    g.window = before;
  }
});

test("보드 스크립트: 저장된 글이 있으면 첫 그림 전에 자리를 잡고(data-mine), 없으면 그대로(codex P3-5 #2385)", () => {
  const run = (saved: string | null, throws = false) => {
    const attrs = new Map<string, string>();
    const parentElement = { setAttribute: (name: string, value: string) => void attrs.set(name, value) };
    vm.runInNewContext(MY_ROOM_SCRIPT, {
      document: { currentScript: { parentElement } },
      localStorage: {
        getItem: (key: string) => {
          if (throws) throw new Error("denied");
          return key === MY_SCHEDULE_KEY ? saved : null;
        },
      },
    });
    return attrs.has("data-mine");
  };
  assert.equal(run(JSON.stringify({ version: 1, entries: [entry()] })), true);
  assert.equal(run("{not json"), true);
  assert.equal(run(null), false);
  assert.equal(run(""), false);
  assert.equal(run("x", true), false);
});

test("저장 글은 키 순서가 하나, 읽고 다시 저장해도 같다", () => {
  const schedule = { version: 1 as const, entries: [entry({ weekly: true })] };
  const text = serializeMySchedule(schedule);
  assert.equal(text, '{"version":1,"entries":[{"id":"a","title":"길드 레이드","date":"2026-12-09","time":"21:00","weekly":true}]}');
  assert.equal(serializeMySchedule(parseMySchedule(text)), text);
});

test("날짜: 실제 있는 날만", () => {
  assert.equal(isDate("2026-12-09"), true);
  assert.equal(isDate("2028-02-29"), true);
  assert.equal(isDate("2026-02-29"), false);
  assert.equal(isDate("2026-1-09"), false);
});

test("매주 반복은 시작한 날부터 같은 요일에만", () => {
  const weekly = entry({ weekly: true });
  assert.equal(fallsOn(weekly, "2026-12-09"), true);
  assert.equal(fallsOn(weekly, "2026-12-16"), true);
  assert.equal(fallsOn(weekly, "2027-01-06"), true, "해를 넘어도");
  assert.equal(fallsOn(weekly, "2026-12-02"), false, "시작 전");
  assert.equal(fallsOn(weekly, "2026-12-10"), false);
  assert.equal(fallsOn(entry(), "2026-12-16"), false, "한 번만");
});

test("그날 일정은 시간, 그다음 제목 순", () => {
  const schedule = {
    version: 1 as const,
    entries: [
      entry({ id: "1", time: "21:00", title: "나" }),
      entry({ id: "2", time: "09:30", title: "다" }),
      entry({ id: "3", time: "21:00", title: "가" }),
      entry({ id: "4", date: "2026-12-02", weekly: true, time: "12:00", title: "라" }),
      entry({ id: "5", date: "2026-12-10" }),
    ],
  };
  assert.deepEqual(entriesOn(schedule, "2026-12-09").map((item) => item.id), ["2", "4", "3", "1"]);
});

test("저장할 수 없는 이유: 제목, 날짜 · 시간, 가득 참(고칠 때는 빼고)", () => {
  const draft = { title: "레이드", date: "2026-12-09", time: "21:00", weekly: false };
  const empty = emptyMySchedule();
  assert.equal(draftProblem(empty, draft, null), null);
  assert.equal(draftProblem(empty, { ...draft, title: "  " }, null), "title");
  assert.equal(draftProblem(empty, { ...draft, date: "" }, null), "when");
  assert.equal(draftProblem(empty, { ...draft, time: "9:00" }, null), "when");
  const full = { version: 1 as const, entries: Array.from({ length: MY_ENTRIES_MAX }, (_, i) => entry({ id: `n${i}` })) };
  assert.equal(draftProblem(full, draft, null), "full");
  assert.equal(draftProblem(full, draft, "n0"), null);
});

test("추가 · 고치기 · 삭제", () => {
  const draft = { title: "  레이드  ", date: "2026-12-09", time: "21:00", weekly: true };
  const added = saveDraft(emptyMySchedule(), draft, null, "x1");
  assert.deepEqual(added.entries, [{ id: "x1", title: "레이드", date: "2026-12-09", time: "21:00", weekly: true }]);
  const changed = saveDraft(added, { ...draft, title: "길드", weekly: false }, "x1", "unused");
  assert.deepEqual(changed.entries, [{ id: "x1", title: "길드", date: "2026-12-09", time: "21:00", weekly: false }]);
  assert.deepEqual(removeEntry(changed, "x1").entries, []);
});

test("보기: official · mine 말고는 전체", () => {
  assert.equal(readShow("official"), "official");
  assert.equal(readShow("mine"), "mine");
  for (const value of [undefined, null, "", "MINE", ["mine"]]) assert.equal(readShow(value), "all");
});

test("지난 한 번짜리 일정은 7일이 지나면 지우고, 매주 일정은 둔다(없으면 같은 것)", () => {
  const schedule = {
    version: 1 as const,
    entries: [
      entry({ id: "old", date: "2026-12-01" }),
      entry({ id: "edge", date: "2026-12-02" }),
      entry({ id: "weekly", date: "2026-10-01", weekly: true }),
      entry({ id: "later", date: "2026-12-20" }),
    ],
  };
  assert.deepEqual(pruneOld(schedule, "2026-12-09").entries.map((item) => item.id), ["edge", "weekly", "later"]);
  const kept = { version: 1 as const, entries: [entry()] };
  assert.equal(pruneOld(kept, "2026-12-09"), kept);
});
