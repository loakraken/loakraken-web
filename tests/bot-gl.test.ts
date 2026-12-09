import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { GL_CHECK_KEY, GL_STORAGE_KEY, GL_VERSION, glRenderer, hardwareGl, storedGl, storeGl } from "../components/bot/bot-gl";

// #2609: the mascot is drawn in a worker only on a clearly hardware GL renderer; anything else goes to the page.

test("hardware renderer names keep the worker", () => {
  for (const name of [
    "ANGLE (Intel, Intel(R) UHD Graphics 620 (0x00005917) Direct3D11 vs_5_0 ps_5_0, D3D11)",
    "ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002503) Direct3D11 vs_5_0 ps_5_0, D3D11)",
    "ANGLE (AMD, AMD Radeon RX 6600 (0x000073FF) Direct3D11 vs_5_0 ps_5_0, D3D11)",
    "ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version)",
    "Apple GPU",
    "Adreno (TM) 650",
    "Mali-G78 MC14",
    "NVIDIA GeForce GTX 980, or similar",
    "Mesa Intel(R) Xe Graphics (TGL GT2)",
  ])
    assert.equal(hardwareGl(name), true, name);
});

test("software, hidden, empty and unknown renderer names go to the page", () => {
  for (const name of [
    "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)",
    "Google SwiftShader",
    "llvmpipe (LLVM 15.0.7, 256 bits)",
    "Mesa/X.org, llvmpipe (LLVM 17.0.6, 256 bits)",
    "softpipe",
    "lavapipe",
    "Microsoft Basic Render Driver",
    "ANGLE (Microsoft, Microsoft Basic Render Driver (0x0000008C) Direct3D11 vs_5_0 ps_5_0, D3D11)",
    "Software Rasterizer",
    "WebKit WebGL",
    "Mozilla",
    "Some Vendor GPU",
    "",
    "   ",
    null,
    undefined,
  ])
    assert.equal(hardwareGl(name), false, String(name));
});

const fakeGl = (opts: { lost?: boolean; info?: boolean; name?: unknown; throws?: boolean }) => {
  const calls = { lose: 0 };
  const gl = {
    isContextLost: () => opts.lost === true,
    getExtension: (ext: string) => {
      if (ext === "WEBGL_lose_context") return { loseContext: () => void calls.lose++ };
      if (ext === "WEBGL_debug_renderer_info") return opts.info === false ? null : { UNMASKED_RENDERER_WEBGL: 37446 };
      return null;
    },
    getParameter: (p: number) => {
      if (opts.throws) throw new Error("gl");
      return p === 37446 ? opts.name : null;
    },
  };
  return { canvas: { getContext: () => gl }, calls };
};

test("the renderer is read once and the context let go at once", () => {
  const ok = fakeGl({ name: "Apple GPU" });
  assert.equal(glRenderer(ok.canvas), "Apple GPU");
  assert.equal(ok.calls.lose, 1);
  for (const [why, fake] of [
    ["lost context", fakeGl({ lost: true, name: "Apple GPU" })],
    ["hidden name (no debug info)", fakeGl({ info: false })],
    ["not a string", fakeGl({ name: 42 })],
    ["throws", fakeGl({ throws: true })],
  ] as const) {
    assert.equal(glRenderer(fake.canvas), "", why);
    assert.equal(fake.calls.lose, 1, `${why}: context let go`);
  }
  assert.equal(glRenderer({ getContext: () => null }), "", "no context");
  assert.equal(glRenderer({ getContext: () => { throw new Error("no gl"); } }), "", "getContext throws");
});

test("the verdict is kept per user agent and read back safely", () => {
  const map = new Map<string, string>();
  const storage = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v) };
  assert.equal(storedGl(storage, "UA 1"), null);
  storeGl(storage, "UA 1", false);
  assert.equal(storedGl(storage, "UA 1"), false);
  assert.equal(storedGl(storage, "UA 2"), null, "another browser checks again");
  storeGl(storage, "UA 2", true);
  assert.equal(storedGl(storage, "UA 2"), true);
  map.set(GL_STORAGE_KEY, "{not json");
  assert.equal(storedGl(storage, "UA 2"), null);
  map.set(GL_STORAGE_KEY, JSON.stringify({ v: GL_VERSION, ua: "UA 2", gpu: "yes" }));
  assert.equal(storedGl(storage, "UA 2"), null);
  // A verdict under another rule version (the name lists changed) is checked again; one without a version too.
  map.set(GL_STORAGE_KEY, JSON.stringify({ v: GL_VERSION + 1, ua: "UA 2", gpu: false }));
  assert.equal(storedGl(storage, "UA 2"), null);
  map.set(GL_STORAGE_KEY, JSON.stringify({ ua: "UA 2", gpu: false }));
  assert.equal(storedGl(storage, "UA 2"), null);
  const broken = { getItem: () => { throw new Error("denied"); }, setItem: () => { throw new Error("full"); } };
  assert.equal(storedGl(broken, "UA"), null);
  assert.doesNotThrow(() => storeGl(broken, "UA", true));
  assert.equal(storedGl(null, "UA"), null);
});

const source = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("the worker checks before it draws, and the page hands a canvas over only on hardware GL", () => {
  const worker = source("components/bot/bot-draw.worker.ts");
  assert.match(worker, /m\.t === "start"[\s\S]*glRenderer\(new OffscreenCanvas\(1, 1\)\)[\s\S]*hardwareGl\(renderer\)/);
  // Only a test's answer skips the real check, and only a boolean one (the app never sets GL_CHECK_KEY).
  assert.match(worker, /if \(typeof m\.forced === "boolean"\) \{\s*self\.postMessage\(\{ t: "ready", gpu: m\.forced, renderer: "test" \}\);\s*return;\s*\}\s*const renderer = glRenderer\(new OffscreenCanvas\(1, 1\)\);/, "the worker checks unless a test answered");
  assert.doesNotMatch(worker, /^self\.postMessage\(\{ t: "ready" \}\)/m, "no ready before the check");
  const page = source("components/bot/bot-mascot.tsx");
  assert.match(page, /if \(known === false\) return \(drawer = null\);/, "a stored software verdict: no worker");
  assert.match(page, /settle\(gpu\)/, "the worker is used only with gpu");
  // Checked on every start: a stored hardware verdict may be out of date (a GPU crash, a driver on the blocklist).
  assert.match(page, /worker\.postMessage\(typeof forced === "boolean" \? \{ t: "start", forced \} : \{ t: "start" \}\);/, "checked every time the worker starts");
  const appRefs = [...page.matchAll(/\[GL_CHECK_KEY\]/g)].length;
  assert.equal(appRefs, 1, "the page reads the test answer in one place only");
  assert.doesNotMatch(page, /known === (true|null)/, "a stored hardware verdict never skips the check");
  assert.match(page, /if \(known !== gpu\) storeGl\(storage, ua, gpu\);/, "a changed verdict is stored");
  // No verdict in time (or none at all): the page draws, and no canvas was handed over before.
  assert.match(page, /setTimeout\(\(\) => settle\(false\), READY_MS\)/, "a timed-out check goes to the page");
  assert.match(page, /drawer = ok && worker \? worker : null;/, "settle(false) leaves the page drawing");
  assert.match(page, /if \(starting\) return starting;\s*const storage/, "the verdict is read once while the worker starts");
  const support = source("e2e/support/bot-gl.mjs");
  assert.match(support, new RegExp(`GL_VERSION = ${GL_VERSION};`), "the e2e helper writes the same rule version");
  assert.match(support, new RegExp(`GL_CHECK_KEY = "${GL_CHECK_KEY}";`), "the e2e helper sets the same test answer");
});

test("the mascot draws only on change and pauses off screen or in a hidden tab", () => {
  const page = source("components/bot/bot-mascot.tsx");
  assert.match(page, /if \(!seen \|\| document\.hidden\) \{ prev = 0; el\.dataset\.botLoop = "parked"; return; \}/, "the frame loop stops off screen or hidden");
  assert.match(page, /new IntersectionObserver\(/);
  assert.match(page, /addEventListener\("visibilitychange"/);
  assert.match(page, /else \{\s*\/\/ Settled[^\n]*\n\s*draw\(rest\);\s*el\.dataset\.botLoop = "parked";/, "settled: one last frame, then the loop parks");
});

// The test answer (GL_CHECK_KEY) cannot come from a visitor: the app reads it only as a window property, which only a
// script in the page itself can set (the specs' Playwright init script). Never from the address, storage or cookies.
test("the check's test answer is read only from a window property, in one place", () => {
  const code = (path: string) =>
    source(path)
      .split("\n")
      .filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line))
      .join("\n");
  const files = (dir: string): string[] =>
    readdirSync(new URL(`../${dir}`, import.meta.url), { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? files(`${dir}/${e.name}`) : /\.(tsx?|m?js)$/.test(e.name) ? [`${dir}/${e.name}`] : [],
    );
  const app = ["app", "components", "lib"].flatMap(files);
  const users = app.filter((path) => /GL_CHECK_KEY|__loakrakenGlCheck/.test(code(path)));
  assert.deepEqual(users.sort(), ["components/bot/bot-gl.ts", "components/bot/bot-mascot.tsx"], "only the definition and the one read");
  assert.equal(code("components/bot/bot-gl.ts").match(/__loakrakenGlCheck/g)?.length, 1, "the name is defined once");
  const reads = code("components/bot/bot-mascot.tsx")
    .split("\n")
    .filter((line) => line.includes("GL_CHECK_KEY"))
    .map((line) => line.trim());
  assert.deepEqual(reads, [
    'import { GL_CHECK_KEY, storedGl, storeGl } from "./bot-gl";',
    "const forced = (window as unknown as Record<string, unknown>)[GL_CHECK_KEY];",
  ], "read from window only (no address, localStorage, sessionStorage or cookie)");
  assert.doesNotMatch(code("components/bot/bot-draw.worker.ts"), /GL_CHECK_KEY|__loakrakenGlCheck/, "the worker gets it only in the start message");
});
