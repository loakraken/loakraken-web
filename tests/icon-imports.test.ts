import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { posix } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { escapeRegExp } from "../scripts/regex-escape.mjs";

// One icon per file (components/ui/icons/icon.tsx says why): the build keeps a module whole, so one file of every icon
// sent all 62 to each page that showed one, the site nav and theme toggle included (13.0 KB gz in the code every page
// loads). A file that gathers icons again, or an import of the folder, would bring that back.
const root = fileURLToPath(new URL("../", import.meta.url)).replace(/\\/g, "/");
const dir = new URL("../components/ui/icons/", import.meta.url);
const ICONS = "components/ui/icons";
const SELF = "tests/icon-imports.test.ts";

// Every code file in the repo (relative paths), skipping installed packages, build output and dot folders.
const SKIP = new Set(["node_modules", "out", "build", "coverage", "test-results", "playwright-report"]);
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
const isIconFile = (path: string | null) => !!path?.startsWith(`${ICONS}/`);

// Every module a file names: from "x" / 'x', a bare import "x", import("x") / import(`x`), require("x").
const SPEC = /(?:\bfrom|\bimport|\brequire)\s*\(?\s*(["'`])([^"'`\n]+)\1/g;
// A re-export: export * from, export * as N from, export { … } from (also across lines, also "export type").
const REEXPORT = /\bexport\s+(?:type\s+)?(?:\*(?:\s+as\s+[\w$]+)?|\{[^}]*\})\s*from\s*(["'`])([^"'`\n]+)\1/g;
// A static import with its clause: default, { names }, * as N.
const IMPORT = /\bimport\s+(?:type\s+)?([^;'"`()]*?)\s*\bfrom\s*(["'`])([^"'`\n]+)\2/g;

// The icon files a file imports, and the local names it gives them.
function iconImports(from: string, text: string) {
  const files = new Set<string>();
  const names = new Set<string>();
  for (const [, clause, , spec] of text.matchAll(IMPORT)) {
    const path = target(from, spec);
    if (!isIconFile(path)) continue;
    files.add(path!);
    for (const part of (clause.match(/\{([^}]*)\}/)?.[1] ?? "").split(",")) {
      const name = part.trim().replace(/^type\s+/, "").split(/\s+as\s+/).pop();
      if (name) names.add(name);
    }
    for (const name of clause.replace(/\{[^}]*\}/, "").match(/[\w$]+/g) ?? []) if (name !== "as") names.add(name);
  }
  return { files, names };
}

// Top-level statements: each starts at a line with no indent (not a closing bracket) and runs to the next one.
const statements = (code: string) =>
  code.split(/\n(?=[^\s}\])])/).map((s) => s.trim()).filter(Boolean);
// A function value (a component or a callback): rendering icons inside it is the normal use, not gathering them.
const isFunction = (init: string) => /^(?:async\s+)?(?:function\b|\([^)]*\)\s*(?::[^=]*)?=>|[\w$]+\s*=>)/.test(init);
// Uses one of the names as a value (JSX tags such as <Add /> are rendering, not values).
const usesAsValue = (code: string, names: Set<string>) => {
  const values = code.replace(/<\/?[\w$.]+/g, "<");
  return [...names].some((name) => new RegExp(`(?<![\\w$.])${escapeRegExp(name)}(?![\\w$])`).test(values));
};

// Outside the icons folder, a file that imports two or more icon files must not export them in any form: the names
// themselves (export { Add, Box }, export default Add), or a value that holds them (export const X = { … },
// export default [ … ], or a local const that holds them, exported by name). Components that render icons are fine.
function gathers(from: string, text: string): string[] {
  const { files, names } = iconImports(from, text);
  if (files.size < 2) return [];
  const code = text
    .replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "")
    .replace(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/g, '""');
  const all = statements(code);
  const holders = new Set(names);
  for (const s of all) {
    const local = s.match(/^(?:const|let|var)\s+([\w$]+)[^=]*=\s*([\s\S]*)$/);
    if (local && !isFunction(local[2]) && usesAsValue(local[2], holders)) holders.add(local[1]);
  }
  const found: string[] = [];
  for (const s of all) {
    if (!/^export\b/.test(s)) continue;
    if (/^export\s+(?:default\s+)?(?:async\s+)?(?:function|class|type|interface|enum|declare)\b/.test(s)) continue;
    if (/^export\s+(?:type\s+)?(?:\*|\{[^}]*\})\s*from\b/.test(s)) continue; // a re-export: REEXPORT checks it
    const list = s.match(/^export\s*\{([^}]*)\}/)?.[1];
    const fallback = s.match(/^export\s+default\s+([\s\S]*)$/)?.[1];
    const init = s.match(/^export\s+(?:const|let|var)\s+[\w$]+[^=]*=\s*([\s\S]*)$/)?.[1];
    let bad = false;
    if (list !== undefined) bad = list.split(",").some((part) => holders.has(part.trim().split(/\s+as\s+/)[0]));
    else if (fallback !== undefined) {
      const expr = fallback.replace(/;\s*$/, "").trim();
      bad = /^[\w$]+$/.test(expr) ? holders.has(expr) : !isFunction(expr) && usesAsValue(expr, holders);
    } else if (init !== undefined) bad = !isFunction(init) && usesAsValue(init, holders);
    if (bad) found.push(`${from}: exports the icons it imports (${s.split("\n")[0].slice(0, 60)})`);
  }
  return found;
}

// What is wrong in one file.
function problems(from: string, text: string): string[] {
  const found: string[] = [];
  const inside = from.startsWith(`${ICONS}/`);
  for (const [, , spec] of text.matchAll(SPEC)) {
    const path = target(from, spec);
    if (path === ICONS) found.push(`${from}: imports the icons folder ("${spec}")`);
    // An icon file takes only the shared factory from the folder, never another icon.
    else if (inside && isIconFile(path) && path !== `${ICONS}/icon`)
      found.push(`${from}: an icon file imports another icon ("${spec}")`);
  }
  if (!inside) {
    for (const [, , spec] of text.matchAll(REEXPORT))
      if (isIconFile(target(from, spec))) found.push(`${from}: re-exports an icon ("${spec}")`);
    found.push(...gathers(from, text));
  }
  return found;
}

test("the check catches every way of naming the folder or gathering icons, and passes normal use", () => {
  const two = 'import { Add } from "@/components/ui/icons/add";\nimport { Box } from "@/components/ui/icons/box";\n';
  const cases: [string, string, number][] = [
    // Naming the folder.
    ['import { Add } from "@/components/ui/icons";', "app/page.tsx", 1],
    ["import { Add } from '@/components/ui/icons';", "app/page.tsx", 1],
    ['const m = await import("@/components/ui/icons");', "lib/x.ts", 1],
    ["const m = await import(`@/components/ui/icons`);", "lib/x.ts", 1],
    ["const m = require('@/components/ui/icons');", "scripts/x.cjs", 1],
    ['import { Add } from "../ui/icons";', "components/site/nav.tsx", 1],
    ['import { Add } from "./icons";', "components/ui/button.tsx", 1],
    ['import { Add } from "@/components/ui/icons/index";', "app/page.tsx", 1],
    ['import { Add } from "@/components/ui/icons/index.mjs";', "app/page.tsx", 1],
    ['import { Add } from "@/components/ui/icons.tsx";', "app/page.tsx", 1],
    // Re-exporting icon files.
    ['export { Add } from "@/components/ui/icons/add";\nexport { Bag } from "@/components/ui/icons/bag";', "lib/icons.ts", 2],
    ["export {\n  Add,\n} from '../components/ui/icons/add';", "lib/all-icons.ts", 1],
    ['export * from "@/components/ui/icons/add";', "components/all.ts", 1],
    // Importing icons one by one, then exporting them together.
    [`${two}export { Add, Box };`, "lib/icons.ts", 1],
    [`${two}export { Add as Plus, Box };`, "lib/icons.ts", 1],
    [`${two}export default { Add, Box };`, "lib/icons.ts", 1],
    [`${two}export default [Add, Box];`, "lib/icons.ts", 1],
    [`${two}export const ICONS = {\n  add: Add,\n  box: Box,\n};`, "lib/icons.ts", 1],
    [`${two}const ICONS = { add: Add, box: Box };\nexport default ICONS;`, "lib/icons.ts", 1],
    [`${two}const ICONS = [Add, Box];\nexport { ICONS };`, "lib/icons.ts", 1],
    ['import Add from "@/components/ui/icons/add";\nimport * as B from "@/components/ui/icons/box";\nexport { Add, B };', "lib/icons.ts", 1],
    // An icon file importing another icon.
    ['import { icon } from "./icon";\nimport { Box } from "./box";\nexport const Add = Box;', "components/ui/icons/add.tsx", 1],
    ['import { Box } from "@/components/ui/icons/box";', "components/ui/icons/add.tsx", 1],
    // Fine: one icon from its own file; the factory in an icon file; a look-alike path; rendering icons; a local map.
    ['import { Add } from "@/components/ui/icons/add";', "app/page.tsx", 0],
    ['import { icon } from "./icon";', "components/ui/icons/add.tsx", 0],
    ['import { Add } from "@/components/ui/icons-legacy";', "app/page.tsx", 0],
    [`${two}export function Bar() {\n  return <div><Add /><Box /></div>;\n}`, "components/bar.tsx", 0],
    [`${two}const Bar = () => <Add />;\nexport { Bar };`, "components/bar.tsx", 0],
    [`${two}const ICON = { add: Add, box: Box };\nexport function Bar({ k }) {\n  const I = ICON[k];\n  return <I />;\n}`, "components/bar.tsx", 0],
    [`${two}export const LABEL = { add: "Add", box: "Box" };`, "components/bar.tsx", 0],
    ['import { Add } from "@/components/ui/icons/add";\nexport const ONE = { add: Add };', "components/bar.tsx", 0],
  ];
  for (const [text, from, count] of cases) assert.equal(problems(from, text).length, count, `${from}: ${text}`);
});

test("no file gathers the icons, and each icon file holds one icon", () => {
  assert.ok(!existsSync(new URL("../components/ui/icons.tsx", import.meta.url)), "components/ui/icons.tsx is back");
  for (const index of ["index.ts", "index.tsx", "index.js", "index.jsx", "index.mjs", "index.cjs"])
    assert.ok(!existsSync(new URL(index, dir)), `components/ui/icons/${index}`);
  for (const name of readdirSync(dir)) {
    if (name === "icon.tsx") continue;
    const text = readFileSync(new URL(name, dir), "utf8");
    assert.equal([...text.matchAll(/^export /gm)].length, 1, `${name} exports more than one thing`);
    assert.ok(!/^export \* from|^export \{/m.test(text), `${name} re-exports`);
  }
});

test("code anywhere in the repo imports each icon from its own file and does not gather icons", () => {
  const bad = walk("")
    .filter((path) => path !== SELF)
    .flatMap((path) => problems(path, readFileSync(root + path, "utf8")));
  assert.deepEqual(bad, []);
});
