import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { serverOnlyMarks, whereLoaded } from "../scripts/client-bundle.mjs";

// The build check (#1251, scripts/check-client-bundle.mjs) reads the browser's built files for the server-only
// validators. Here: each form they take once bundled is caught, and ordinary client code is not.

const contract = JSON.parse(readFileSync(new URL("../contracts/home.openapi.json", import.meta.url), "utf8"));

test("a contract bundled as a JSON string is caught", () => {
  const chunk = `(self.webpackChunk=self.webpackChunk||[]).push([[1],{42:e=>{e.exports=JSON.parse('${JSON.stringify(contract)}')}}]);`;
  assert.deepEqual(serverOnlyMarks(chunk), ["계약 JSON"]);
});

test("a contract bundled as a JSON string in double quotes (its quotes escaped) is caught", () => {
  const chunk = `42:e=>{e.exports=JSON.parse(${JSON.stringify(JSON.stringify(contract))})}`;
  assert.ok(chunk.includes('\\"openapi\\":\\"3.'));
  assert.deepEqual(serverOnlyMarks(chunk), ["계약 JSON"]);
});

test("a contract bundled as an object literal is caught", () => {
  const chunk = `42:e=>{e.exports={openapi:"${contract.openapi}",info:{title:"x"}}}`;
  assert.deepEqual(serverOnlyMarks(chunk), ["계약 JSON"]);
});

test("ajv's runtime, minified, is caught", () => {
  const chunk = 'message:({params:{missingProperty:e}})=>(0,r.str)`must have required property \'${e}\'`,';
  assert.deepEqual(serverOnlyMarks(chunk), ["ajv (응답 검증기)"]);
});

test("ordinary client code passes, a word like openapi in text included", () => {
  const chunk = 'let t="openapi 문서";function f(e){return e?.data?.items??[]}const o={version:"3.1"};';
  assert.deepEqual(serverOnlyMarks(chunk), []);
});

test("a hit names the pages that load the file and the project's modules that need it", () => {
  const chunk = (name: string) => `/_next/static/chunks/${name}.js`;
  const manifests = {
    "/page": {
      clientModules: {
        "[project]/components/home/home.tsx <module evaluation>": { chunks: [chunk("shared"), chunk("hit")] },
        "[project]/components/home/home.tsx": { chunks: [chunk("shared"), chunk("hit")] },
        "[project]/node_modules/ajv/dist/ajv.js": { chunks: [chunk("hit")] },
        "[project]/components/site/nav.tsx": { chunks: [chunk("shared")] },
      },
    },
    "/about/page": { clientModules: { "[project]/components/site/nav.tsx": { chunks: [chunk("shared")] } } },
    // Served under an asset prefix: the same file.
    "/market/page": {
      clientModules: { "[project]/components/market/board.tsx": { chunks: [`https://cdn.example${chunk("hit")}`] } },
    },
  };
  assert.deepEqual(whereLoaded(manifests, ".next/static/chunks/hit.js"), {
    routes: ["/", "/market"],
    modules: ["components/home/home.tsx", "components/market/board.tsx"],
  });
  assert.deepEqual(whereLoaded(manifests, ".next/static/chunks/none.js"), { routes: [], modules: [] });
});