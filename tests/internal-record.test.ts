import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { INTERNAL_RECORD, blockedPattern, internalRecordHits, shownPath } from "../scripts/blocked-terms.mjs";

// Samples are joined from pieces, so this file itself holds no internal-record reference (the scan reads it too).
const store = "va" + "ult";
const storeKo = "볼" + "트";
const folder = (n: string, name: string) => `${n}0 ${name}/`;

test("an internal-record reference is caught: the store's name, English or Korean, or a folder of it", () => {
  for (const line of [
    `// spec lives in the ${store} (see the design notes)`,
    `// ${store.toUpperCase()}: motion guide`,
    `# 사용자 지적 회귀 점검표(${storeKo} 기록)`,
    // With a particle, as a note would cite it.
    `// 출처는 ${storeKo}의 대조 기록`,
    `// 계산표는 ${storeKo}에 둠`,
    `// see ${folder("3", "P" + "M")}checklist`,
    `/* ${folder("6", "디자인 " + "시스템")}로고 */`,
    `"rule": "출처 목록은 ${folder("9", "성장 " + "도구")}대조"`,
    `// ${folder("0", "공" + "통")}작업 규칙`,
  ])
    assert.ok(internalRecordHits(line).length > 0, line);
});

test("ordinary text is not: numbers with units, other words, a longer number", () => {
  for (const line of [
    "// the internal design record",
    "const vaults = 3; // not the word itself",
    "// 10 단계 이상, 20 레벨/30 레벨 표",
    "price: 100 PM/x",
    "// 15 PM/ is not a folder (not ending in 0)",
    "<p>10 G</p>",
    // A game word that holds the Korean name inside it, and a number with a game unit before a slash.
    `스파이크${storeKo} 장비`,
    `${storeKo}라이트 무기`,
    `${storeKo}액션 소총`,
    "// 10 레벨/전설 장비, 20 단계/유물",
  ])
    assert.deepEqual(internalRecordHits(line), [], line);
});

test("the pattern's own files do not match themselves", () => {
  for (const file of ["../scripts/blocked-terms.mjs", "./internal-record.test.ts"]) {
    const lines = readFileSync(new URL(file, import.meta.url), "utf8").split("\n");
    const hits = lines.flatMap((line, i) => (internalRecordHits(line).length ? [`${file}:${i + 1}`] : []));
    assert.deepEqual(hits, [], hits.join(", "));
  }
  assert.ok(INTERNAL_RECORD.global && INTERNAL_RECORD.ignoreCase);
});

test("a path is printed as the name scan prints it: a blocked name masked, a character's name hidden whole", () => {
  // Made-up terms (the real list is not in this repository).
  const terms = [
    { kind: "site", term: "examplesite" },
    { kind: "character", term: "가상캐릭터" },
  ];
  const pattern = blockedPattern(terms);
  assert.equal(shownPath("docs/examplesite-notes.md", terms, pattern), "docs/＊＊＊-notes.md");
  assert.equal(shownPath("data/가상캐릭터.json", terms, pattern), "data/(파일 이름 가림)");
  assert.equal(shownPath("가상캐릭터/notes.md", terms, pattern), "(파일 이름 가림)");
  assert.equal(shownPath("app/globals.css", terms, pattern), "app/globals.css");
  // No list: the path as it is.
  assert.equal(shownPath("app/globals.css", [], null), "app/globals.css");
});