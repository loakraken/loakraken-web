#!/usr/bin/env node
// Fails when the browser's built code holds a server-only module (#1251): ajv or a contract JSON (scripts/client-bundle.mjs).
// Run after `next build`; it reads every file under .next/static (what the site serves to browsers). A hit prints
// the file, the marks, and from the build's manifests the pages that load it and the "use client" modules that need it.
//
//   node scripts/check-client-bundle.mjs        # exit 1 on any hit, exit 2 when there is no build to read

import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { serverOnlyMarks, whereLoaded } from "./client-bundle.mjs";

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
  if (found.length) hits.push({ file: relative(ROOT, file).split(sep).join("/"), found });
}
// Read only on a hit: the pages' manifests of which browser files their "use client" modules need.
function manifests() {
  const all = {};
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (name.endsWith("_client-reference-manifest.js")) {
        const sandbox = {};
        runInNewContext(readFileSync(path, "utf8"), { globalThis: sandbox });
        Object.assign(all, sandbox.__RSC_MANIFEST);
      }
    }
  };
  try {
    walk(join(ROOT, ".next", "server", "app"));
  } catch {
    // Without them the hit still names the file and the marks.
  }
  return all;
}

const LIST = 8;
const list = (items) => (items.length > LIST ? `${items.slice(0, LIST).join(", ")} 외 ${items.length - LIST}개` : items.join(", ") || "(모름)");

if (hits.length) {
  console.error(`check-client-bundle: 브라우저 코드에 서버 전용 모듈 ${hits.length}개 파일 (#1251)`);
  const loaded = manifests();
  for (const { file, found } of hits) {
    const { routes, modules } = whereLoaded(loaded, file);
    console.error(`  ${file}: ${found.join(", ")}`);
    console.error(`    받는 화면: ${list(routes)}`);
    console.error(`    이 파일이 필요한 "use client" 모듈: ${list(modules)}`);
  }
  console.error('  "use client" 파일이 (다른 모듈을 거쳐서라도) 응답 검증 모듈을 가져왔습니다. 검증은 서버 쪽(lib/*/server.ts, route)에서만 합니다.');
  process.exit(1);
}
console.log(`check-client-bundle: 브라우저 스크립트 ${files.length}개, 서버 전용 모듈 0건`);
