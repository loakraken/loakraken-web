import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import test from "node:test";

// One icon per file (components/ui/icons/icon.tsx says why): the build keeps a module whole, so one file of every icon
// sent all 62 to each page that showed one, the site nav and theme toggle included (13.0 KB gz in the code every page
// loads). A file that gathers icons again, or an import of the folder, would bring that back.
const dir = new URL("../components/ui/icons/", import.meta.url);
const walk = (url: URL): URL[] =>
  readdirSync(url, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(new URL(`${e.name}/`, url)) : /\.(tsx?|mjs)$/.test(e.name) ? [new URL(e.name, url)] : []
  );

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

test("code imports each icon from its own file", () => {
  const roots = ["../app/", "../components/", "../lib/"].map((p) => new URL(p, import.meta.url));
  const bad = roots
    .flatMap(walk)
    .filter((url) => /from\s+"@\/components\/ui\/icons"/.test(readFileSync(url, "utf8")))
    .map((url) => url.pathname.replace(/^.*?\/(app|components|lib)\//, "$1/"));
  assert.deepEqual(bad, []);
});
