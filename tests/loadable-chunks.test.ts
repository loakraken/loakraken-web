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
  assert.equal(report.unreadable, null);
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
    [
      {
        route: "/page",
        manifest: { "1": {}, "2": { files: ["static/chunks/a.js"] } },
      },
    ],
    has,
  );
  assert.deepEqual(report.missing, []);
  assert.deepEqual(report.counts, [{ route: "/page", entries: 2 }]);
  assert.equal(report.unreadable, null);
});

// An upgrade that moves the lists, or drops their file names, leaves nothing to check: that must fail, not pass.
test("no list found at all is unreadable, not a pass", () => {
  const report = loadableReport([], has);
  assert.equal(report.unreadable, "no-manifests");
  assert.deepEqual(report.missing, []);
});

test("lists with entries but no file names anywhere are unreadable", () => {
  const report = loadableReport(
    [
      { route: "/page", manifest: { "1": {} } },
      { route: "/about/page", manifest: { "1": { files: [] } } },
    ],
    has,
  );
  assert.equal(report.unreadable, "no-files");
});

test("routes whose lists are all empty are read (a build with no dynamic part)", () => {
  const report = loadableReport([{ route: "/page", manifest: {} }], has);
  assert.equal(report.unreadable, null);
});
