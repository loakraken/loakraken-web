#!/usr/bin/env node
// Fails when the browser's built code holds a server-only module (#1251): ajv or a contract JSON (scripts/client-bundle.mjs).
// Run after `next build`; it reads every file under .next/static (what the site serves to browsers).
//
//   node scripts/check-client-bundle.mjs        # exit 1 on any hit, exit 2 when there is no build to read

import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { serverOnlyMarks } from "./client-bundle.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const STATIC = join(ROOT, ".next", "static");

function* scripts(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* scripts(path);
    else if (name.endsWith(".js")) yield path;
  }
}

let files;
try {
  files = [...scripts(STATIC)];
} catch {
  console.error("check-client-bundle: .next/static 없음. next build 뒤에 돌려 주세요.");
  process.exit(2);
}
// A build always serves some code: none read means the wrong folder, not a clean one.
if (!files.length) {
  console.error("check-client-bundle: .next/static에 스크립트가 없음. next build 뒤에 돌려 주세요.");
  process.exit(2);
}

const hits = [];
for (const file of files) {
  const found = serverOnlyMarks(readFileSync(file, "utf8"));
  if (found.length) hits.push(`${relative(ROOT, file).split(sep).join("/")}: ${found.join(", ")}`);
}
if (hits.length) {
  console.error(`check-client-bundle: 브라우저 코드에 서버 전용 모듈 ${hits.length}개 파일 (#1251)`);
  for (const hit of hits) console.error(`  ${hit}`);
  console.error('  "use client" 파일이 (다른 모듈을 거쳐서라도) 응답 검증 모듈을 가져왔습니다. 검증은 서버 쪽(lib/*/server.ts, route)에서만 합니다.');
  process.exit(1);
}
console.log(`check-client-bundle: 브라우저 스크립트 ${files.length}개, 서버 전용 모듈 0건`);
