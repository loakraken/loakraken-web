import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { posix } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

// One icon per file (components/ui/icons/icon.tsx says why): the build keeps a module whole, so one file of every icon
// sent all 62 to each page that showed one, the site nav and theme toggle included (13.0 KB gz in the code every page
// loads). A file that gathers icons again, or an import of the folder, would bring that back.
const root = fileURLToPath(new URL("../", import.meta.url)).replace(/\\/g, "/");
const dir = new URL("../components/ui/icons/", import.meta.url);
const ICONS = "components/ui/icons";
const SELF = "tests/icon-imports.test.ts";

// Every code file in the repo (relative paths), skipping installed packages, build output and dot folders.
const SKIP = new Set(["node_modules", "out", "coverage", "test-results", "playwright-report"]);
const walk = (rel: string): string[] =>
  readdirSync(root + rel, { withFileTypes: true }).flatMap((e) => {
    if (e.name.startsWith(".") || SKIP.has(e.name)) return [];
    const path = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) return walk(path);
    return /\.(tsx?|mts|cts|mjs|cjs|jsx?)$/.test(e.name) && !e.name.endsWith(".d.ts") ? [path] : [];
  });

// The repo path a specifier points at ("@/x" or a relative path; packages give null), without extension or /index.
function target(from: string, spec: string): string | null {
  let path: string;
  if (spec.startsWith("@/")) path = spec.slice(2);
  else if (spec.startsWith("./") || spec.startsWith("../")) path = posix.join(posix.dirname(from), spec);
  else return null;
  return posix.normalize(path).replace(/\.(tsx?|mts|cts|mjs|cjs|jsx?)$/, "").replace(/\/index$/, "").replace(/\/$/, "");
}

// Every module a file names: from "x" / from 'x', a bare import "x", import("x"), require("x").
const SPEC = /(?:\bfrom|\bimport|\brequire)\s*\(?\s*(["'])([^"'\n]+)\1/g;
// A re-export: export * from, export * as N from, export { … } from (also across lines, also "export type").
const REEXPORT = /\bexport\s+(?:type\s+)?(?:\*(?:\s+as\s+\w+)?|\{[^}]*\})\s*from\s*(["'])([^"'\n]+)\1/g;

// What is wrong in one file: naming the icons folder (or the old one-file module) as a module, or re-exporting an
// icon file from outside the icons folder.
function problems(from: string, text: string): string[] {
  const found: string[] = [];
  for (const [, , spec] of text.matchAll(SPEC))
    if (target(from, spec) === ICONS) found.push(`${from}: imports the icons folder ("${spec}")`);
  if (!from.startsWith(`${ICONS}/`))
    for (const [, , spec] of text.matchAll(REEXPORT))
      if (target(from, spec)?.startsWith(`${ICONS}/`)) found.push(`${from}: re-exports an icon ("${spec}")`);
  return found;
}

test("the check catches every way of naming the folder, and passes an import of one icon", () => {
  const cases: [string, string, number][] = [
    ['import { Add } from "@/components/ui/icons";', "app/page.tsx", 1],
    ["import { Add } from '@/components/ui/icons';", "app/page.tsx", 1],
    ['const m = await import("@/components/ui/icons");', "lib/x.ts", 1],
    ["const m = require('@/components/ui/icons');", "scripts/x.cjs", 1],
    ['import { Add } from "../ui/icons";', "components/site/nav.tsx", 1],
    ['import { Add } from "./icons";', "components/ui/button.tsx", 1],
    ['import { Add } from "@/components/ui/icons/index";', "app/page.tsx", 1],
    ['import { Add } from "@/components/ui/icons.tsx";', "app/page.tsx", 1],
    ['export { Add } from "@/components/ui/icons/add";\nexport { Bag } from "@/components/ui/icons/bag";', "lib/icons.ts", 2],
    ["export {\n  Add,\n} from '../components/ui/icons/add';", "lib/all-icons.ts", 1],
    ['export * from "@/components/ui/icons/add";', "components/all.ts", 1],
    // Fine: one icon from its own file, and the icon files themselves.
    ['import { Add } from "@/components/ui/icons/add";', "app/page.tsx", 0],
    ['import { icon } from "./icon";', "components/ui/icons/add.tsx", 0],
    ['import { Add } from "@/components/ui/icons-legacy";', "app/page.tsx", 0],
  ];
  for (const [text, from, count] of cases) assert.equal(problems(from, text).length, count, `${from}: ${text}`);
});

test("no file gathers the icons, and each icon file holds one icon", () => {
  assert.ok(!existsSync(new URL("../components/ui/icons.tsx", import.meta.url)), "components/ui/icons.tsx is back");
  for (const index of ["index.ts", "index.tsx"]) assert.ok(!existsSync(new URL(index, dir)), `components/ui/icons/${index}`);
  for (const name of readdirSync(dir)) {
    if (name === "icon.tsx") continue;
    const text = readFileSync(new URL(name, dir), "utf8");
    assert.equal([...text.matchAll(/^export /gm)].length, 1, `${name} exports more than one thing`);
    assert.ok(!/^export \* from|^export \{/m.test(text), `${name} re-exports`);
  }
});

test("code anywhere in the repo imports each icon from its own file and does not re-export icons", () => {
  const bad = walk("")
    .filter((path) => path !== SELF)
    .flatMap((path) => problems(path, readFileSync(root + path, "utf8")));
  assert.deepEqual(bad, []);
});
