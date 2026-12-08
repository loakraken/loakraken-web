import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { siteFontLineMetrics, overrideFor, fallbackFaces } from "../scripts/font-line-metrics.mjs";

// #2545: the matched fallback faces (app/globals.css) must draw the site font's own line box, or text moves 1px when
// the site font arrives late at sizes on a rounding edge (10px, 30px, ...). Their ascent/descent overrides come from
// the font file's own metrics divided by each face's size-adjust (scripts/font-metrics.mjs prints the same). This
// fails when a rerun of the generator, or a hand edit, puts other numbers there.

const woff2 = readFileSync(new URL("../app/fonts/kraken-sans.woff2", import.meta.url));
const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

type Face = {
  family: string;
  src: string;
  weight: string | null;
  sizeAdjust: string | null;
  ascentOverride: string | null;
  descentOverride: string | null;
  lineGapOverride: string | null;
};

test("site font line metrics come from its own file: ascent 1950, descent 494 of 2048, no line gap", () => {
  const m = siteFontLineMetrics(woff2);
  assert.deepEqual({ upm: m.upm, ascender: m.ascender, descender: m.descender, lineGap: m.lineGap }, { upm: 2048, ascender: 1950, descender: 494, lineGap: 0 });
  assert.equal(m.ascent.toFixed(4), "95.2148");
  assert.equal(m.descent.toFixed(4), "24.1211");
  // Every platform reads the same box only while hhea, OS/2 typo and win agree (Windows reads win without
  // USE_TYPO_METRICS); a new font file with different sets needs per-platform overrides.
  const want = { ascender: 1950, descender: 494, lineGap: 0 };
  assert.deepEqual(m.sets, { hhea: want, typo: want, win: want });
});

test("every matched fallback face has the site font's ascent and descent (override = file value / size-adjust)", () => {
  const m = siteFontLineMetrics(woff2);
  const faces: Face[] = fallbackFaces(css);
  assert.equal(faces.length, 8, "Win and Linux, Latin and Hangul, 400 and 700");
  const wrong: string[] = [];
  for (const f of faces) {
    const name = `${f.family} ${f.src} ${f.weight}`;
    assert.ok(f.sizeAdjust, `${name}: size-adjust`);
    const want = { ascent: overrideFor(+f.sizeAdjust, m.ascent), descent: overrideFor(+f.sizeAdjust, m.descent), lineGap: "0" };
    const have = { ascent: f.ascentOverride, descent: f.descentOverride, lineGap: f.lineGapOverride };
    if (JSON.stringify(want) !== JSON.stringify(have)) wrong.push(`${name}: ${JSON.stringify(have)} → ${JSON.stringify(want)}`);
    // What the browser ends with (override x size-adjust) is the site font's value to well under a pixel at any size.
    assert.ok(Math.abs((+(f.ascentOverride ?? 0) * +f.sizeAdjust) / 100 - m.ascent) < 1e-4, `${name}: ascent product`);
    assert.ok(Math.abs((+(f.descentOverride ?? 0) * +f.sizeAdjust) / 100 - m.descent) < 1e-4, `${name}: descent product`);
  }
  assert.deepEqual(wrong, [], "globals.css overrides that differ from the generator's");
});

test("overrideFor keeps four decimals without trailing zeros", () => {
  assert.equal(overrideFor(104.24, 95.21484375), "91.3419");
  assert.equal(overrideFor(104.24, 24.12109375), "23.14");
  assert.equal(overrideFor(100, 95.21484375), "95.2148");
});
