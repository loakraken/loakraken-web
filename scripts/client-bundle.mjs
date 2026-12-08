// What must never reach the browser's code (#1251): the response validators are server-only (#1027). Ajv and the
// contract JSON are large, and a "use client" file that imports a validator, even through another module, would put
// them back in the files every page downloads. Nothing in the import graph stops that, so the built files are read
// instead (scripts/check-client-bundle.mjs).
//
// Each mark is something the minifier keeps: a string ajv's runtime builds its messages from, and a contract's
// version field as it appears in either form a bundler writes a JSON import (an object literal, or a JSON string).
export const SERVER_ONLY_MARKS = [
  { name: "ajv (응답 검증기)", pattern: /must have required property/ },
  { name: "계약 JSON", pattern: /["']?openapi["']?\s*:\s*["']3\.\d/ },
];

/** The names of the marks found in one built file's text (empty when it is clean). */
export const serverOnlyMarks = (text) => SERVER_ONLY_MARKS.filter((mark) => mark.pattern.test(text)).map((mark) => mark.name);
