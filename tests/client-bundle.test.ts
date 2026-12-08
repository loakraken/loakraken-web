import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { serverOnlyMarks } from "../scripts/client-bundle.mjs";

// The build check (#1251, scripts/check-client-bundle.mjs) reads the browser's built files for the server-only
// validators. Here: each form they take once bundled is caught, and ordinary client code is not.

const contract = JSON.parse(readFileSync(new URL("../contracts/home.openapi.json", import.meta.url), "utf8"));

test("a contract bundled as a JSON string is caught", () => {
  const chunk = `(self.webpackChunk=self.webpackChunk||[]).push([[1],{42:e=>{e.exports=JSON.parse('${JSON.stringify(contract)}')}}]);`;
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
