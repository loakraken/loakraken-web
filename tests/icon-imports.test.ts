import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { posix } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import ts from "typescript";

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

// The code is read with the TypeScript parser (#2488), not patterns: comments, strings and line breaks can't hide or
// fake an import or an export, and statements end where the language says.
const KIND: Record<string, ts.ScriptKind> = { tsx: ts.ScriptKind.TSX, jsx: ts.ScriptKind.JSX, js: ts.ScriptKind.JS };
const parse = (from: string, text: string) => {
  const ext = from.slice(from.lastIndexOf(".") + 1);
  const kind = KIND[ext] ?? (/^[mc]?js$/.test(ext) ? ts.ScriptKind.JS : ts.ScriptKind.TS);
  return ts.createSourceFile(from, text, ts.ScriptTarget.Latest, false, kind);
};

const literal = (node: ts.Node | undefined) =>
  node && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) ? node.text : null;

/** The module an import()/require() call loads, when it is written out. */
const loaded = (node: ts.Node) =>
  ts.isCallExpression(node) &&
  (node.expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(node.expression) && node.expression.text === "require"))
    ? literal(node.arguments[0])
    : null;

/** The names a binding gives: x, { a, b: c }, [d, ...e]. */
const bound = (name: ts.BindingName): string[] =>
  ts.isIdentifier(name) ? [name.text] : name.elements.flatMap((e) => (ts.isOmittedExpression(e) ? [] : bound(e.name)));

const unwrap = (node: ts.Expression): ts.Expression =>
  ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isSatisfiesExpression(node) ||
  ts.isNonNullExpression(node) || ts.isTypeAssertionExpression(node) || ts.isAwaitExpression(node)
    ? unwrap(node.expression)
    : node;

/**
 * One walk over the tree:
 * - every module the file names (import / export … from, import x = require(), import(), require(), import("x").T);
 * - the icon files it loads (not re-exports) and the local names it gives them;
 * - the code that runs with the module, outside any function: where values are built, filled in and exported.
 */
function scan(from: string, file: ts.SourceFile) {
  const specs: { spec: string; reexport: boolean }[] = [];
  const files = new Set<string>();
  const names = new Set<string>();
  const moduleLevel: ts.Node[] = [];
  const visit = (node: ts.Node, inFunction: boolean) => {
    if (!inFunction) moduleLevel.push(node);
    let spec: string | null = null;
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) spec = literal(node.moduleSpecifier);
    else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference))
      spec = literal(node.moduleReference.expression);
    else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) spec = literal(node.argument.literal);
    else spec = loaded(node);
    if (spec !== null) {
      const reexport = ts.isExportDeclaration(node);
      specs.push({ spec, reexport });
      const path = target(from, spec);
      if (isIconFile(path) && !reexport && !ts.isImportTypeNode(node)) {
        files.add(path!);
        if (ts.isImportEqualsDeclaration(node)) names.add(node.name.text);
        const clause = ts.isImportDeclaration(node) ? node.importClause : undefined;
        if (clause?.name) names.add(clause.name.text);
        const bindings = clause?.namedBindings;
        if (bindings && ts.isNamespaceImport(bindings)) names.add(bindings.name.text);
        if (bindings && ts.isNamedImports(bindings)) for (const e of bindings.elements) names.add(e.name.text);
      }
    }
    // const { Add } = await import("…/add"), const Box = require("…/box"): the names it binds.
    if (ts.isVariableDeclaration(node) && node.initializer && isIconFile(target(from, loaded(unwrap(node.initializer)) ?? "")))
      for (const name of bound(node.name)) names.add(name);
    const inner = inFunction || isFunction(node);
    node.forEachChild((child) => visit(child, inner));
  };
  file.forEachChild((child) => visit(child, false));
  return { specs, files, names, moduleLevel };
}
const isFunction = (node: ts.Node) => ts.isFunctionLike(node) || ts.isClassLike(node);

/**
 * Whether the value of an expression can carry an icon (a name in `holders`) out with it: the name itself, an object
 * or array that holds one, a member of a holder, a branch of ?: / ?? / ||, a call given one, or a call of a local
 * function (`makers`) that returns one. A function or a JSX element is not a carrier: rendering icons is normal use.
 */
function holds(node: ts.Expression, holders: Set<string>, makers: Set<string>): boolean {
  const e = unwrap(node);
  const h = (x: ts.Expression) => holds(x, holders, makers);
  if (ts.isIdentifier(e)) return holders.has(e.text);
  if (ts.isObjectLiteralExpression(e))
    return e.properties.some((p) =>
      ts.isPropertyAssignment(p) ? h(p.initializer)
      : ts.isShorthandPropertyAssignment(p) ? holders.has(p.name.text)
      : ts.isSpreadAssignment(p) ? h(p.expression)
      : false,
    );
  if (ts.isArrayLiteralExpression(e)) return e.elements.some(h);
  if (ts.isSpreadElement(e)) return h(e.expression);
  if (ts.isConditionalExpression(e)) return h(e.whenTrue) || h(e.whenFalse);
  if (ts.isBinaryExpression(e)) {
    const op = e.operatorToken.kind;
    if (op === ts.SyntaxKind.CommaToken || op === ts.SyntaxKind.EqualsToken) return h(e.right);
    if (op === ts.SyntaxKind.BarBarToken || op === ts.SyntaxKind.QuestionQuestionToken || op === ts.SyntaxKind.AmpersandAmpersandToken)
      return h(e.left) || h(e.right);
    return false;
  }
  if (ts.isPropertyAccessExpression(e) || ts.isElementAccessExpression(e)) return h(e.expression);
  if (ts.isCallExpression(e) || ts.isNewExpression(e)) {
    const callee = unwrap(e.expression);
    if (ts.isIdentifier(callee) && makers.has(callee.text)) return true;
    return (e.arguments ?? []).some((a) => !isFunction(unwrap(a)) && h(a));
  }
  return false;
}

/** The expressions a function gives back (its returns, or an arrow's body), not those of functions inside it. */
function returned(fn: ts.SignatureDeclaration): ts.Expression[] {
  const body = (fn as ts.FunctionLikeDeclaration).body;
  if (!body) return [];
  if (!ts.isBlock(body)) return [body];
  const out: ts.Expression[] = [];
  const visit = (node: ts.Node) => {
    if (isFunction(node)) return;
    if (ts.isReturnStatement(node) && node.expression) out.push(node.expression);
    node.forEachChild(visit);
  };
  body.forEachChild(visit);
  return out;
}

/** The variable an assignment target belongs to: X for X = …, X.a = …, X["a"].b = …. */
const owner = (node: ts.Expression): string | null => {
  const e = unwrap(node);
  if (ts.isIdentifier(e)) return e.text;
  return ts.isPropertyAccessExpression(e) || ts.isElementAccessExpression(e) ? owner(e.expression) : null;
};
const isModuleExports = (node: ts.Expression) => {
  const e = unwrap(node);
  return (
    (ts.isIdentifier(e) && e.text === "exports") ||
    (ts.isPropertyAccessExpression(e) && ts.isIdentifier(e.expression) && e.expression.text === "module" && e.name.text === "exports")
  );
};
/** Whether an assignment target is module.exports / exports or a member of it. */
const toModuleExports = (node: ts.Expression): boolean => {
  const e = unwrap(node);
  if (isModuleExports(e)) return true;
  return ts.isPropertyAccessExpression(e) || ts.isElementAccessExpression(e) ? toModuleExports(e.expression) : false;
};
const hasExport = (node: ts.Node) =>
  ts.canHaveModifiers(node) && !!ts.getModifiers(node)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);

// Outside the icons folder, a file that loads two or more icon files must not export them in any form: the names
// themselves (export { Add, Box }, export default Add, export = …, module.exports = …), or a value that carries them
// (export const X = { … }, a local that holds them, filled in later, built by a local function, then exported).
// Components that render icons are fine, also when they render through createElement.
function gathers(from: string, file: ts.SourceFile, { files, names, moduleLevel }: ReturnType<typeof scan>): string[] {
  if (files.size < 2) return [];
  const holders = new Set(names);
  const makers = new Set<string>();
  // Until nothing more is found: a holder can be built from another one declared or filled in later.
  for (let grew = true; grew; ) {
    const before = holders.size + makers.size;
    for (const node of moduleLevel) {
      if (ts.isVariableDeclaration(node) && node.initializer) {
        const init = unwrap(node.initializer);
        if (isFunction(init)) {
          if (ts.isIdentifier(node.name) && returned(init as ts.SignatureDeclaration).some((r) => holds(r, holders, makers)))
            makers.add(node.name.text);
        } else if (holds(init, holders, makers)) for (const name of bound(node.name)) holders.add(name);
      } else if (ts.isFunctionDeclaration(node) && node.name) {
        if (returned(node).some((r) => holds(r, holders, makers))) makers.add(node.name.text);
      } else if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
        const name = owner(node.left);
        if (name && holds(node.right, holders, makers)) holders.add(name);
      } else if (ts.isCallExpression(node)) {
        // Object.assign(X, { Add, Box }) fills X in.
        const callee = node.expression;
        if (
          ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.expression) && callee.expression.text === "Object" &&
          callee.name.text === "assign" && node.arguments.length > 1
        ) {
          const name = owner(node.arguments[0]);
          if (name && node.arguments.slice(1).some((a) => holds(a, holders, makers))) holders.add(name);
        }
      }
    }
    grew = holders.size + makers.size > before;
  }
  const found: string[] = [];
  const report = (node: ts.Node) =>
    found.push(`${from}: exports the icons it imports (${node.getText(file).split("\n")[0].slice(0, 60)})`);
  for (const node of moduleLevel) {
    if (ts.isExportDeclaration(node) && !node.moduleSpecifier && !node.isTypeOnly) {
      // export { Add, Box as B }: by the local names.
      const list = node.exportClause && ts.isNamedExports(node.exportClause) ? node.exportClause.elements : [];
      if (list.some((e) => !e.isTypeOnly && holders.has((e.propertyName ?? e.name).text))) report(node);
    } else if (ts.isExportAssignment(node)) {
      // export default …, export = …
      if (holds(node.expression, holders, makers)) report(node);
    } else if (ts.isVariableStatement(node) && hasExport(node)) {
      if (node.declarationList.declarations.some((d) => d.initializer && holds(d.initializer, holders, makers))) report(node);
    } else if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken && toModuleExports(node.left)) {
      // module.exports = …, module.exports.x = …, exports.x = …
      if (holds(node.right, holders, makers)) report(node);
    }
  }
  return found;
}

// What is wrong in one file.
function problems(from: string, text: string): string[] {
  const found: string[] = [];
  const inside = from.startsWith(`${ICONS}/`);
  // From outside the folder, every way of naming it or a file in it spells "/icons" (@/…/icons, ./icons, ../icons/x):
  // a file without it is skipped before parsing.
  if (!inside && !text.includes("/icons")) return found;
  const file = parse(from, text);
  const read = scan(from, file);
  for (const { spec, reexport } of read.specs) {
    const path = target(from, spec);
    if (path === ICONS) found.push(`${from}: imports the icons folder ("${spec}")`);
    // An icon file takes only the shared factory from the folder, never another icon.
    else if (inside && isIconFile(path) && path !== `${ICONS}/icon`)
      found.push(`${from}: an icon file imports another icon ("${spec}")`);
    else if (!inside && reexport && isIconFile(path)) found.push(`${from}: re-exports an icon ("${spec}")`);
  }
  if (!inside) found.push(...gathers(from, file, read));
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

// The five things a pattern reader got wrong (#2488). Each is a file the parser reads right.
const PARSER_CASES: [string, string, string, number][] = (() => {
  const two = 'import { Add } from "@/components/ui/icons/add";\nimport { Box } from "@/components/ui/icons/box";\n';
  const load = (how: string) =>
    `const { Add } = ${how}("@/components/ui/icons/add");\nconst { Box } = ${how}("@/components/ui/icons/box");\n`;
  return [
    // 1. Comments and strings: '//' or '/*' inside a string is not a comment.
    ["1 // in a string", `${two}export const ICONS = { url: "https://x", Add, Box };`, "lib/icons.ts", 1],
    ["1 /* in a string", `${two}const GLOB = "**/*.ts";\nexport { Add, Box };\nconst END = "*/";`, "lib/icons.ts", 1],
    // 2. Statements end where the language says, whatever the indent.
    ["2 unindented object lines", `${two}export const ICONS = {\nadd: Add,\nbox: Box,\n};`, "lib/icons.ts", 1],
    ["2 indented export", `${two}  export { Add, Box };`, "lib/icons.ts", 1],
    // 3. Other ways of gathering.
    ["3 built by a function", `${two}const make = () => ({ Add, Box });\nexport const ICONS = make();`, "lib/icons.ts", 1],
    ["3 built by a function declaration", `${two}function make() {\n  return [Add, Box];\n}\nexport default make();`, "lib/icons.ts", 1],
    ["3 filled in later", `${two}const ICONS = {};\nICONS.add = Add;\nICONS["box"] = Box;\nexport default ICONS;`, "lib/icons.ts", 1],
    ["3 Object.assign", `${two}const ICONS = {};\nObject.assign(ICONS, { Add, Box });\nexport { ICONS };`, "lib/icons.ts", 1],
    ["3 await import()", `${load("await import")}export default { Add, Box };`, "lib/icons.ts", 1],
    ["3 require()", `${load("require")}module.exports = [Add, Box];`, "lib/icons.cjs", 1],
    ["3 module.exports", `${two}module.exports = { Add, Box };`, "lib/icons.js", 1],
    ["3 exports.x", `${two}exports.add = Add;\nexports.box = Box;`, "lib/icons.js", 2],
    ["3 export =", `${two}export = { Add, Box };`, "lib/icons.ts", 1],
    ["3 import = require()", 'import Add = require("@/components/ui/icons/add");\nimport Box = require("@/components/ui/icons/box");\nexport = [Add, Box];', "lib/icons.ts", 1],
    // 4. A component that draws icons through createElement is rendering, not gathering.
    ["4 memo(createElement)", `${two}import { createElement, memo } from "react";\nexport default memo(function () {\n  return createElement(Add, null, createElement(Box));\n});`, "components/bar.ts", 0],
    ["4 arrow createElement", `${two}import { createElement } from "react";\nexport const Bar = () => createElement(Add);`, "components/bar.ts", 0],
    // 5. 'import' in a comment starts nothing.
    ["5 import in a comment", `// import note\n${two}const note = "x";\nexport { note };`, "components/bar.tsx", 0],
    ["5 long comment", `/* ${"import x ".repeat(4000)}*/\n${two}export function Bar() {\n  return <Add />;\n}`, "components/bar.tsx", 0],
  ];
})();

test("the parser reads what patterns got wrong: strings, statement ends, other ways of gathering, createElement (#2488)", () => {
  for (const [label, text, from, count] of PARSER_CASES)
    assert.equal(problems(from, text).length, count, `${label}: ${from}: ${text.slice(0, 120)}`);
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
