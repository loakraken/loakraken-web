// Guard for hydration error #418 (web #2017 CI): a date formatter with an hour but the default 12-hour cycle lets the
// engine's locale data write the day period, and engines disagree ('오전' on the server, 'AM' in one WebKit build), so
// the first client render differs from the server HTML. Every clock either says hourCycle "h23" / hour12: false
// (digits only) or uses lib/time/kst-clock.ts (오전 · 오후 from our own code).

// lazyDateFormat (lib/time/lazy-format.ts) takes the same (locale, options) and builds the formatter on first use, so its
// calls are read the same way: the options are checked where they are written.
const CALL = /\bIntl\.DateTimeFormat\s*\(|\blazyDateFormat\s*\(|\.toLocale(?:Time)?String\s*\(/g;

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
  CALL.lastIndex = 0;
  let m;
  while ((m = CALL.exec(src))) {
    const call = callText(src, m.index + m[0].length - 1);
    const text = (m[0] + call.slice(1)).replace(/\s+/g, " ").slice(0, 120);
    const push = (why) => found.push({ offset: m.index, text, why });
    if (m[0].includes("toLocaleTimeString")) {
      push("toLocaleTimeString");
      continue;
    }
    if (m[0].includes("DateTimeFormat") || m[0].includes("lazyDateFormat")) {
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
