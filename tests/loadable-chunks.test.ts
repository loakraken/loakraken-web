import { test } from "node:test";
import assert from "node:assert/strict";
import { loadableReport } from "../scripts/loadable-chunks.mjs";

// The build check (#2610, scripts/check-loadable-chunks.mjs): every file a route's loadable list names was written.

const written = new Set([
  "static/chunks/a.js",
  "static/chunks/b.js",
  "static/chunks/c.css",
]);
const has = (file: string) => written.has(file);

test("lists whose files were all written: no missing file, the entries counted per route", () => {
  const report = loadableReport(
    [
      {
        route: "/character/[characterName]/page",
        manifest: {
          "10": { files: ["static/chunks/a.js", "static/chunks/c.css"] },
          "11": { files: ["static/chunks/b.js"] },
        },
      },
      { route: "/page", manifest: {} },
    ],
    has,
  );
  assert.deepEqual(report.missing, []);
  assert.deepEqual(report.counts, [
    { route: "/character/[characterName]/page", entries: 2 },
    { route: "/page", entries: 0 },
  ]);
});

test("a file the build did not write is named with its route and entry, on every route that lists it", () => {
  const manifest = {
    "45017": { files: ["static/chunks/x.js", "static/chunks/a.js"] },
  };
  const report = loadableReport(
    [
      { route: "/about/page", manifest },
      { route: "/character/[characterName]/page", manifest },
    ],
    has,
  );
  assert.deepEqual(report.missing, [
    { route: "/about/page", entry: "45017", file: "static/chunks/x.js" },
    {
      route: "/character/[characterName]/page",
      entry: "45017",
      file: "static/chunks/x.js",
    },
  ]);
});

test("an entry without a file list counts and names nothing missing", () => {
  const report = loadableReport(
    [{ route: "/page", manifest: { "1": {} } }],
    has,
  );
  assert.deepEqual(report.missing, []);
  assert.deepEqual(report.counts, [{ route: "/page", entries: 1 }]);
});
