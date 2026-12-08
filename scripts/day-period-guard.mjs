// Guard for hydration error #418 (web #2017 CI): a date formatter with an hour but the default 12-hour cycle lets the
// engine's locale data write the day period, and engines disagree ('오전' on the server, 'AM' in one WebKit build), so
// the first client render differs from the server HTML. Every clock either says hourCycle "h23" / hour12: false
// (digits only) or uses lib/time/kst-clock.ts (오전 · 오후 from our own code).

// lazyDateFormat (lib/time/lazy-format.ts) takes the same (locale, options) and builds the formatter on first use, so its
// calls are read the same way: the options are checked where they are written. Either one under another name in the
// file (#2477: imported as, kept in a variable, taken out of Intl) is read the same way too (formatterAliases).

import { escapeRegExp } from "./regex-escape.mjs";

const NAME = "[A-Za-z_$][\\w$]*";
const GLOBAL = "(?:(?:globalThis|window|self)\\s*\\.\\s*)?";
const escape = escapeRegExp;

/**
 * The names a file gives Intl.DateTimeFormat and lazyDateFormat other than their own (#2477): `import { lazyDateFormat
 * as df }`, `const df = lazyDateFormat`, `const Fmt = Intl.DateTimeFormat`, `const { DateTimeFormat: Fmt } = Intl`.
 * `exported`: such a name the file hands on (its calls in other files cannot be read here), at its offset.
 */
export function formatterAliases(src) {
  const names = new Set();
  const exported = [];
  for (const m of src.matchAll(/\bimport\s*(?:type\s+)?\{([^}]*)\}/g))
    for (const spec of m[1].split(",")) {
      const alias = new RegExp(`^\\s*lazyDateFormat\\s+as\\s+(${NAME})\\s*$`).exec(spec);
      if (alias) names.add(alias[1]);
    }
  // `const df = lazyDateFormat`, with or without a type (`const Fmt: typeof Intl.DateTimeFormat = Intl.DateTimeFormat`).
  const kept = new RegExp(`(${NAME})\\s*(?::[^=;\\n]+)?=\\s*${GLOBAL}(?:Intl\\s*\\.\\s*DateTimeFormat|lazyDateFormat)\\b(?!\\s*[.(])`, "g");
  for (const m of src.matchAll(kept)) names.add(m[1]);
  const fromIntl = new RegExp(`\\{([^{}]*)\\}\\s*=\\s*${GLOBAL}Intl\\b`, "g");
  for (const m of src.matchAll(fromIntl))
    for (const spec of m[1].split(",")) {
      const alias = new RegExp(`^\\s*DateTimeFormat\\s*:\\s*(${NAME})\\s*$`).exec(spec);
      if (alias) names.add(alias[1]);
    }
  // Handed on: `export { lazyDateFormat as df }`, `export { Fmt }`, `export const Fmt = …`, `export default Fmt`.
  for (const m of src.matchAll(/\bexport\s*(?:type\s+)?\{([^}]*)\}/g))
    for (const spec of m[1].split(",")) {
      const [own, as] = spec.trim().split(/\s+as\s+/);
      if (own === "lazyDateFormat" && as) exported.push({ offset: m.index, name: as });
      else if (names.has(own)) exported.push({ offset: m.index, name: as ?? own });
    }
  for (const name of names) {
    const out = new RegExp(`\\bexport\\s+(?:(?:const|let|var)\\s+${escape(name)}\\s*=|default\\s+${escape(name)}\\s*[;\\n])`, "g");
    for (const m of src.matchAll(out)) exported.push({ offset: m.index, name });
  }
  return { names: [...names], exported };
}

/** A formatter call (Intl.DateTimeFormat, DateTimeFormat taken out of Intl, lazyDateFormat, their names in the file) or a toLocale…String call. */
const callPattern = (names) => {
  const own = names.map((name) => `(?<![\\w$.])${escape(name)}`);
  return new RegExp(
    `(?<fmt>(?:(?:\\bIntl\\s*\\.\\s*)?\\bDateTimeFormat|\\blazyDateFormat${own.map((n) => `|${n}`).join("")})\\s*\\()|(?<locale>\\.toLocale(?:Time)?String\\s*\\()`,
    "g",
  );
};

/** The text of a call from its opening parenthesis to the matching close (strings and nesting skipped). */
function callText(src, open) {
  let depth = 0;
  let quote = null;
  for (let i = open; i < src.length; i++) {
    const c = src[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") quote = c;
    else if (c === "(") depth++;
    else if (c === ")" && --depth === 0) return src.slice(open, i + 1);
  }
  return src.slice(open);
}

/** The call's top-level arguments (commas inside strings, braces, brackets and parentheses do not split). */
function topLevelArgs(call) {
  const inner = call.slice(1, -1);
  const args = [];
  let depth = 0;
  let quote = null;
  let start = 0;
  for (let i = 0; i < inner.length; i++) {
    const c = inner[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") quote = c;
    else if (c === "(" || c === "{" || c === "[") depth++;
    else if (c === ")" || c === "}" || c === "]") depth--;
    else if (c === "," && depth === 0) {
      args.push(inner.slice(start, i).trim());
      start = i + 1;
    }
  }
  const last = inner.slice(start).trim();
  if (last) args.push(last);
  return args;
}

const H23 = (text) => /\bhourCycle\s*:\s*["'`]h23["'`]/.test(text) || /\bhour12\s*:\s*false\b/.test(text);

/**
 * Calls in `src` that may write the day period from the engine's own locale data: [{ offset, text, why }].
 * - an hour (`hour:` or `timeStyle:`, which always has one) without hourCycle "h23" / hour12: false;
 * - toLocaleTimeString, always (it is a clock; the shared kstClockText or an h23 Intl.DateTimeFormat says it plainly);
 * - Intl.DateTimeFormat whose options are not written out (a variable, a call): they cannot be read here.
 * toLocaleString without options (numbers, mostly) is left alone.
 */
export function twelveHourClocks(src) {
  const found = [];
  const aliases = formatterAliases(src);
  // A name handed on to other files: its calls there are not read (#2477).
  for (const { offset, name } of aliases.exported) {
    const text = src.slice(offset).split("\n")[0].replace(/\s+/g, " ").slice(0, 120);
    found.push({ offset, text, why: `formatter handed on as ${name}` });
  }
  const CALL = callPattern(aliases.names);
  let m;
  while ((m = CALL.exec(src))) {
    const call = callText(src, m.index + m[0].length - 1);
    const text = (m[0] + call.slice(1)).replace(/\s+/g, " ").slice(0, 120);
    const push = (why) => found.push({ offset: m.index, text, why });
    if (m.groups.locale?.includes("toLocaleTimeString")) {
      push("toLocaleTimeString");
      continue;
    }
    if (m.groups.fmt) {
      const options = topLevelArgs(call)[1];
      if (options !== undefined && !options.startsWith("{")) {
        push("options not written out");
        continue;
      }
    }
    if (!/\b(hour|timeStyle)\s*:/.test(call)) continue;
    if (H23(call)) continue;
    push("hour on the engine's 12-hour cycle");
  }
  return found;
}

/** The one place allowed to build a 12-hour clock (and it does so from h23 parts). */
export const DAY_PERIOD_HOME = /^lib[\\/]time[\\/]kst-clock\.ts$/;

/** lazyDateFormat itself: it hands its caller's options on (read at every lazyDateFormat call instead). */
export const PASS_THROUGH_HOME = /^lib[\\/]time[\\/]lazy-format\.ts$/;
