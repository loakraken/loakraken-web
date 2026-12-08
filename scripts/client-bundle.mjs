// What must never reach the browser's code (#1251): the response validators are server-only (#1027). Ajv and the
// contract JSON are large, and a "use client" file that imports a validator, even through another module, would put
// them back in the files every page downloads. Nothing in the import graph stops that, so the built files are read
// instead (scripts/check-client-bundle.mjs).
//
// Each mark is something the minifier keeps: a string ajv's runtime builds its messages from, and a contract's
// version field as it appears in any form a bundler writes a JSON import (an object literal, or a JSON string in
// single quotes or, its quotes escaped, in double quotes).
export const SERVER_ONLY_MARKS = [
  { name: "ajv (응답 검증기)", pattern: /must have required property/ },
  { name: "계약 JSON", pattern: /(\\?["'])?openapi(\\?["'])?\s*:\s*\\?["']3\.\d/ },
];

/** The names of the marks found in one built file's text (empty when it is clean). */
export const serverOnlyMarks = (text) => SERVER_ONLY_MARKS.filter((mark) => mark.pattern.test(text)).map((mark) => mark.name);

// A built file's name is a hash, so a hit alone does not say where to look. Next writes, per page, which browser
// files each of its "use client" modules needs (the client reference manifests, keyed "/about/page"): from those,
// the pages that load the file and the project's own modules that need it.
const routeOf = (key) => key.replace(/\/(page|route)$/, "") || "/";
const moduleOf = (id) => id.replace(/^\[project\]\//, "").replace(/ .*$/, "");

/**
 * Where one built file (".next/static/chunks/x.js") is loaded, from the parsed manifests ({ [key]: { clientModules } }).
 * Each list is sorted and without repeats; modules under node_modules are left out.
 */
export function whereLoaded(manifests, file) {
  // Matched by the end of the path, so a base path or an asset prefix before "/static/..." changes nothing.
  const served = `/${file.replace(/^\.next\//, "")}`;
  const routes = new Set();
  const modules = new Set();
  for (const [key, manifest] of Object.entries(manifests)) {
    for (const [id, entry] of Object.entries(manifest.clientModules ?? {})) {
      if (!entry.chunks?.some((chunk) => chunk.endsWith(served))) continue;
      routes.add(routeOf(key));
      if (!id.includes("node_modules")) modules.add(moduleOf(id));
    }
  }
  return { routes: [...routes].sort(), modules: [...modules].sort() };
}
