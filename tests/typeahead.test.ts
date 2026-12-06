import { test } from "node:test";
import assert from "node:assert/strict";
import { NOT_TYPING, typeKey, type Typing } from "../lib/ui/typeahead";

/** Types `keys` (ms after the first in `times`, 100ms apart by default) and gives each key's pick by name. */
function type(names: string[], chosen: number, keys: string[], times?: number[], disabled: boolean[] = []) {
  let state: Typing = NOT_TYPING;
  const lower = names.map((name) => name.toLowerCase());
  const picks: (string | null)[] = [];
  keys.forEach((key, i) => {
    const out = typeKey(state, key, 1000 + (times?.[i] ?? i * 100), lower, disabled, chosen);
    state = out.state;
    if (out.index !== -1) chosen = out.index;
    picks.push(out.index === -1 ? null : names[out.index]);
  });
  return picks;
}

const STAGES = Array.from({ length: 11 }, (_, i) => `${i}단계`);
const LEVELS = Array.from({ length: 40 }, (_, i) => String(i));

test("typeahead: one letter picks the next item starting with it", () => {
  assert.deepEqual(type(STAGES, 0, ["5"]), ["5단계"]);
});

test("typeahead: keys within 750ms are one word", () => {
  assert.deepEqual(type(STAGES, 0, ["1", "0"]), ["1단계", "10단계"]);
  assert.deepEqual(type(LEVELS, 0, ["2", "5"]), ["2", "25"]);
});

test("typeahead: a pause of 750ms starts a new word", () => {
  assert.deepEqual(type(STAGES, 0, ["1", "0"], [0, 800]), ["1단계", "0단계"]);
});

test("typeahead: the same letter again cycles when no label starts with a doubled letter", () => {
  assert.deepEqual(type(STAGES, 0, ["1", "1", "1"]), ["1단계", "10단계", "1단계"]);
});

test("typeahead: with a doubled-letter label ('11'), the same letter again makes the word (codex #2379 P2)", () => {
  assert.deepEqual(type(LEVELS, 0, ["1", "1"]), ["1", "11"]);
  assert.deepEqual(type(LEVELS, 0, ["2", "2"]), ["2", "22"]);
  assert.deepEqual(type(LEVELS, 0, ["3", "3"]), ["3", "33"]);
});

test("typeahead: a later letter goes on from the word's start, not from a value that has not caught up", () => {
  // The chosen index stays 0 (the parent's value lags): the word still reads '11'.
  let state: Typing = NOT_TYPING;
  const lower = LEVELS.map((name) => name.toLowerCase());
  const first = typeKey(state, "1", 1000, lower, [], 0);
  state = first.state;
  const second = typeKey(state, "1", 1100, lower, [], 0);
  assert.equal(LEVELS[first.index], "1");
  assert.equal(LEVELS[second.index], "11");
});

test("typeahead: a word that matches nothing is dropped (codex #2379 P3-2)", () => {
  assert.deepEqual(type(STAGES, 0, ["x", "5"]), [null, "5단계"]);
});

test("typeahead: the search goes round from the chosen item", () => {
  assert.deepEqual(type(STAGES, 10, ["1"]), ["1단계"]);
  assert.deepEqual(type(STAGES, 1, ["1"]), ["10단계"]);
});

test("typeahead: disabled items and items without a text label are skipped", () => {
  const disabled = STAGES.map((_, i) => i === 1);
  assert.deepEqual(type(STAGES, 0, ["1"], undefined, disabled), ["10단계"]);
  assert.deepEqual(type(["", "Apple", "Avocado"], -1, ["a"]), ["Apple"]);
  // A disabled doubled label does not stop cycling.
  assert.deepEqual(type(["aa", "ab", "ac"], 1, ["a", "a"], undefined, [true, false, false]), ["ac", "ab"]);
});
