import { test } from "node:test";
import assert from "node:assert/strict";
import { escapeRegExp } from "../scripts/regex-escape.mjs";

// The shared escape for patterns built from names and values (repo checks, tests): each special character, the backslash
// included, matches only itself.

const SPECIALS = [".", "*", "+", "?", "^", "$", "{", "}", "(", ")", "|", "[", "]", "\\"];

test("escapeRegExp: every special character, the backslash included, matches only itself", () => {
  for (const ch of SPECIALS) {
    const exact = new RegExp(`^${escapeRegExp(ch)}$`);
    assert.ok(exact.test(ch), `${ch} matches itself`);
    assert.ok(!exact.test("a"), `${ch} does not match another character`);
    assert.equal(escapeRegExp(ch), `\\${ch}`);
  }
});

test("escapeRegExp: a string of all of them, and plain text, match only themselves", () => {
  const all = SPECIALS.join("");
  assert.ok(new RegExp(`^${escapeRegExp(all)}$`).test(all));
  assert.ok(!new RegExp(`^${escapeRegExp(all)}$`).test(all.slice(1)));
  // A backslash before a letter stays two characters, not an escape (\d is not a digit class here).
  assert.ok(new RegExp(`^${escapeRegExp("a\\d")}$`).test("a\\d"));
  assert.ok(!new RegExp(`^${escapeRegExp("a\\d")}$`).test("a1"));
  // Names and colours as the checks use them.
  assert.equal(escapeRegExp("$Icon_1"), "\\$Icon_1");
  assert.ok(new RegExp(escapeRegExp("rgb(1, 2, 3)")).test("linear-gradient(rgb(1, 2, 3), red)"));
  assert.equal(escapeRegExp("plain-name"), "plain-name");
});
