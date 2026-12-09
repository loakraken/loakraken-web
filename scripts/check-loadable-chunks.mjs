#!/usr/bin/env node
// Fails when a route's react-loadable-manifest.json names a file the build did not write (scripts/loadable-chunks.mjs,
// #2610). Run after `next build`; it reads only the build output (no second build). Prints how many entries each route's
// list has, so a jump (every route suddenly listing the same dynamic parts) shows in the CI log too.
//
//   node scripts/check-loadable-chunks.mjs [.next dir]   # exit 1 on a missing file; exit 2 when there is no build, or no list to read

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { loadableReport } from "./loadable-chunks.mjs";

const NEXT =
  process.argv[2] ??
  join(fileURLToPath(new URL("..", import.meta.url)), ".next");
const APP = join(NEXT, "server", "app");

function* manifests(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* manifests(path);
    else if (name === "react-loadable-manifest.json") yield path;
  }
}

if (!existsSync(APP)) {
  console.error(
    "check-loadable-chunks: .next/server/app 없음. next build 뒤에 돌려 주세요.",
  );
  process.exit(2);
}
const routes = [...manifests(APP)].map((path) => ({
  route: "/" + relative(APP, path).split(sep).slice(0, -2).join("/"),
  manifest: JSON.parse(readFileSync(path, "utf8")),
}));
const { counts, missing, unreadable } = loadableReport(routes, (file) =>
  existsSync(join(NEXT, file)),
);
// Nothing to read is not a pass: an upgrade that moves the lists would otherwise turn this check off without a word.
if (unreadable) {
  console.error(
    unreadable === "no-manifests"
      ? "check-loadable-chunks: .next/server/app 아래에 react-loadable-manifest.json이 하나도 없어요. 빌드가 목록을 다른 곳에 두도록 바뀌었다면 이 검사도 같이 고쳐 주세요."
      : "check-loadable-chunks: 목록에 항목은 있는데 파일 이름(files)이 하나도 없어요. 목록 모양이 바뀌었다면 이 검사도 같이 고쳐 주세요.",
  );
  process.exit(2);
}

const listed = counts.filter((c) => c.entries > 0);
console.log(
  `지연 로드 목록: 화면 ${counts.length}개 중 ${listed.length}개에 항목, 모두 ${counts.reduce((a, c) => a + c.entries, 0)}개`,
);
for (const { route, entries } of listed)
  console.log(`  ${route}: ${entries}개`);
// One line in the same shape on every run, to compare runs or grep a log.
const kinds = (ext) => missing.filter(({ file }) => file.endsWith(ext)).length;
console.log(
  `loadable-chunks: routes=${counts.length} listed=${listed.length} entries=${counts.reduce((a, c) => a + c.entries, 0)} missing=${missing.length} (js=${kinds(".js")} css=${kinds(".css")})`,
);
if (missing.length) {
  console.error(
    `\n빌드가 만들지 않은 파일을 가리키는 항목 ${missing.length}개. 이 화면을 열면 그 파일을 받으려다 404가 납니다.`,
  );
  for (const { route, entry, file } of missing.slice(0, 20))
    console.error(`  ${route} 항목 ${entry}: ${file}`);
  if (missing.length > 20) console.error(`  … 외 ${missing.length - 20}개`);
  process.exit(1);
}
console.log("목록의 파일은 모두 빌드에 있어요.");
