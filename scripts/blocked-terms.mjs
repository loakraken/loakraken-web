// Terms that must not appear anywhere in this public repository (other
// sites' names, real characters' names). The list itself would give away
// what it guards, so it is not in the repository — not even encoded.
// It is read from:
//
//   CI     the Actions secret BLOCKED_TERMS (env), one term per line or comma
//   local  .blocked-terms at the repository root, kept out of Git by
//          .git/info/exclude (worktrees fall back to the main clone's copy)
//
// A line may carry a kind for the report: "site: <term>" or
// "character: <term>"; a bare line is a site. "#" starts a comment.
// With neither source the checks print "건너뜀" instead of passing silently.
//
// Shared by scripts/check-regressions.mjs, the no-site-names e2e and any
// other checker (e.g. the verification-fixture check) — import from here.

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = fileURLToPath(new URL("..", import.meta.url));
export const BLOCKED_FILE = ".blocked-terms";

function parse(text) {
  const out = [];
  for (const raw of text.split(/\r?\n|,/)) {
    const line = raw.replace(/#.*/, "").trim();
    if (!line) continue;
    const m = /^(site|character)\s*:\s*(.+)$/.exec(line);
    out.push(m ? { kind: m[1], term: m[2].trim() } : { kind: "site", term: line });
  }
  return out;
}

function localFiles() {
  const files = [join(ROOT, BLOCKED_FILE)];
  try {
    const common = execFileSync("git", ["rev-parse", "--git-common-dir"], { cwd: ROOT, encoding: "utf8" }).trim();
    files.push(join(dirname(isAbsolute(common) ? common : join(ROOT, common)), BLOCKED_FILE));
  } catch {
    // not a Git checkout: only the root copy
  }
  return files;
}

/**
 * The blocked terms and where they came from ("BLOCKED_TERMS" or the local
 * file), or source null when there is no list. Never prints the terms.
 */
export function loadBlockedTerms() {
  if (process.env.BLOCKED_TERMS?.trim()) {
    return { terms: dedupe(parse(process.env.BLOCKED_TERMS)), source: "BLOCKED_TERMS" };
  }
  const file = localFiles().find((f) => existsSync(f));
  if (file) return { terms: dedupe(parse(readFileSync(file, "utf8"))), source: BLOCKED_FILE };
  return { terms: [], source: null };
}

const dedupe = (terms) => [...new Map(terms.map((t) => [t.term.toLowerCase(), t])).values()];

/** A case-insensitive global pattern for the terms; ASCII terms match whole words only. */
export function blockedPattern(terms) {
  if (!terms.length) return null;
  const parts = terms
    .map((t) => t.term)
    .sort((a, b) => b.length - a.length)
    .map((term) => {
      const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return /^[\x20-\x7e]+$/.test(term) ? `(?<![A-Za-z0-9])${escaped}(?![A-Za-z0-9])` : escaped;
    });
  return new RegExp(parts.join("|"), "gi");
}

/** The kind ("site" | "character") of a matched text. */
export function kindOf(terms, matched) {
  return terms.find((t) => t.term.toLowerCase() === matched.toLowerCase())?.kind ?? "site";
}

/** A line with every blocked term masked, safe for a public CI log. */
export const mask = (line, pattern) => line.replace(pattern, "＊＊＊");

/**
 * A reference to the team's internal records, which are not in this public repository: the record store's own
 * name (English or Korean) or its folder shape: a two-digit number ending in 0, a space, a name, a slash and more of the
 * path (not a digit or a space, so '20 레벨/30 레벨' is not one). The Korean name is a whole word, a particle after it allowed (as a note would cite it), not inside a longer word,
 * and a game unit after the number ('10 레벨/전설', '20 단계/…') is not a folder. Write
 * the fact instead ("the internal design record"). Spelled as shapes (bracketed letters), so this file and its test
 * name no real folder and do not match themselves.
 */
export const INTERNAL_RECORD =
  /(?<![A-Za-z])va[u]lt(?![A-Za-z])|(?<![가-힣])볼[트](?:의|에서|에는|에|은|는|이|가|을|를|으로|로|와|과|도|만)?(?![가-힣])|(?<![0-9])[0-9]0 (?!(?:레벨|단계|등급|티어|관문|개|회|일|명|분|초|강|칸|줄|층|장)(?:[\s/·]|$))(?:P[M]|[가-힣][가-힣·]*(?: [가-힣·]+)*)\/(?=[^\s0-9])/gi;

/** The internal-record references in one line (empty when none). */
export const internalRecordHits = (line) => [...line.matchAll(INTERNAL_RECORD)].map((m) => m[0]);

/** The kinds ("site" | "character") of every blocked term in a text. */
const kindsIn = (terms, pattern, text) => new Set([...text.matchAll(pattern)].map((m) => kindOf(terms, m[0])));

/**
 * A tracked file's path as a public CI log may print it: blocked site names masked, and a path holding a real
 * character's name hidden whole (masking only the name would still print its pieces). Every check that prints a path
 * uses this, not the raw path.
 */
export function shownPath(path, terms, pattern) {
  if (!pattern) return path;
  pattern.lastIndex = 0;
  if (!kindsIn(terms, pattern, path).has("character")) return mask(path, pattern);
  const dir = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
  return dir && !kindsIn(terms, pattern, dir).has("character") ? `${mask(dir, pattern)}/(파일 이름 가림)` : "(파일 이름 가림)";
}