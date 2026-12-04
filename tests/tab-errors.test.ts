import { test } from "node:test";
import assert from "node:assert/strict";
import { isChunkError } from "../lib/character/tab-errors";

const named = (name: string, message: string, code?: string) =>
  Object.assign(new Error(message), { name }, code ? { code } : {});

test("code that did not come, script or stylesheet, in every wording we know, is a chunk error", () => {
  for (const error of [
    // This build (the e2e abort legs log these).
    named("ChunkLoadError", "Failed to load chunk /_next/static/chunks/2whpa_x9iyd7t.js from module 53780"),
    named("ChunkLoadError", "Failed to load chunk /_next/static/chunks/2qbw2_ngj1q0s.css from module 42145"),
    // webpack: scripts, and stylesheets (mini-css: a plain Error with its own code).
    named("ChunkLoadError", "Loading chunk 482 failed.\n(error: http://x/_next/static/chunks/482.js)"),
    named("Error", "Loading CSS chunk 77 failed.\n(/_next/static/css/77.css)", "CSS_CHUNK_LOAD_FAILED"),
    named("Error", "Some other text", "CSS_CHUNK_LOAD_FAILED"),
    // Browsers on a failed dynamic import.
    new TypeError("Failed to fetch dynamically imported module: http://x/chunk.js"),
    new TypeError("error loading dynamically imported module: http://x/chunk.js"),
    new TypeError("Importing a module script failed."),
  ])
    assert.equal(isChunkError(error), true, `${error.name}: ${error.message}`);
});

test("anything else that breaks a tab is a bug in it, not the connection", () => {
  for (const error of [
    new TypeError("Cannot read properties of undefined (reading 'map')"),
    new Error("e2e: 그리기 오류"),
    new RangeError("Invalid array length"),
    named("Error", "Chunk of text failed to parse"),
    "a thrown string",
    null,
  ])
    assert.equal(isChunkError(error), false, String(error));
});
