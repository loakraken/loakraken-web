// Guard for hydration error #418 (web #2017 CI): a date formatter with an hour but the default 12-hour cycle lets the
// engine's locale data write the day period, and engines disagree ('오전' on the server, 'AM' in one WebKit build), so
// the first client render differs from the server HTML. Every clock either says hourCycle "h23" / hour12: false
// (digits only) or uses lib/time/kst-clock.ts (오전 · 오후 from our own code).

const CALL = /\bIntl\.DateTimeFormat\s*\(|\.toLocale(?:Time)?String\s*\(/g;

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

/** Calls in `src` that format an hour on the engine's own 12-hour cycle: [{ offset, text }]. */
export function twelveHourClocks(src) {
  const found = [];
  CALL.lastIndex = 0;
  let m;
  while ((m = CALL.exec(src))) {
    const text = callText(src, m.index + m[0].length - 1);
    if (!/\bhour\s*:/.test(text)) continue;
    if (/\bhourCycle\s*:\s*["'`]h23["'`]/.test(text) || /\bhour12\s*:\s*false\b/.test(text)) continue;
    found.push({ offset: m.index, text: (m[0] + text.slice(1)).replace(/\s+/g, " ").slice(0, 120) });
  }
  return found;
}

/** The one place allowed to build a 12-hour clock (and it does so from h23 parts). */
export const DAY_PERIOD_HOME = /^lib[\\/]time[\\/]kst-clock\.ts$/;
