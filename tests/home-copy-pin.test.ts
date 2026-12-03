import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// The home title and the site description are the user's own copy (the description's ending was decided on 11-03;
// a copy sweep overwrote it once, #2099). Pinned byte for byte: a change here is the user's call, never a sweep's.
// The root layout cannot be imported under node (fonts), so its source is read.
const layout = readFileSync(new URL("../app/layout.tsx", import.meta.url), "utf8");

test("the home title is the user's, byte for byte", () => {
  assert.ok(layout.includes('const TITLE = "LOAKraken(로아크라켄) — 로스트아크 캐릭터 검색·시세·성장 도구";'));
});

test("the site description (with its 11-03 ending) is the user's, byte for byte", () => {
  assert.ok(
    layout.includes(
      '"로아크라켄(LOAKraken)에서 로스트아크 캐릭터를 검색해 장비·각인·아크 그리드와 크라켄 점수를 확인하고, 거래소·경매장 시세와 스펙업·재련 계산기를 이용할 수 있습니다."',
    ),
  );
});

test("the home page keeps the root's title and description (no page-level copy of its own)", () => {
  const home = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(home, /title:|description:/);
});
