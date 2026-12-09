// 캐릭터 화면으로 옮길 때 미리 받는 탭 코드(tab-code.ts): 주소의 ?tab=, 없으면 화면의 기본인 전투. 모르는 탭은 아무것도 받지 않는다.
import assert from "node:assert/strict";
import test from "node:test";
import { TAB_CODE, tabOfAddress } from "../components/character/tab-code";

const at = (path: string) => new URL(path, "https://example.test");

test("주소에 탭이 없으면 전투, 있으면 그 탭", () => {
  assert.equal(tabOfAddress(at("/character/%EC%83%81%EC%84%B8")), "combat");
  assert.equal(
    tabOfAddress(at("/character/%EC%83%81%EC%84%B8?tab=")),
    "combat",
  );
  assert.equal(
    tabOfAddress(at("/character/%EC%83%81%EC%84%B8?tab=siblings")),
    "siblings",
  );
  assert.equal(
    tabOfAddress(at("/character/%EC%83%81%EC%84%B8?tab=collectibles&sort=x")),
    "collectibles",
  );
});

test("목록의 탭마다 받을 코드가 있고, 모르는 탭에는 없다", () => {
  for (const id of [
    "combat",
    "skills",
    "arkpassive",
    "stats",
    "siblings",
    "evidence",
    "simulator",
    "specup",
    "guild",
    "collectibles",
    "avatars",
  ])
    assert.equal(typeof TAB_CODE[id], "function", id);
  assert.equal(TAB_CODE["no-such-tab"], undefined);
});
